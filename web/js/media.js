// Importing files, media elements per clip, and the audio graph.
import { state, uid, emit, isActive, toast } from './state.js';
import { isFontFile, addFontFile } from './fonts.js';

// ---- audio graph: every clip's sound -> master -> speakers (+ export recorder) ----
let ctx = null;
let master = null;
let monitor = null;
let recordDest = null;

export function audioCtx() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    monitor = ctx.createGain();
    master.connect(monitor);
    monitor.connect(ctx.destination);
    recordDest = ctx.createMediaStreamDestination();
    master.connect(recordDest);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
export function recordAudioStream() {
  audioCtx();
  return recordDest.stream;
}
export function setMonitor(on) {
  audioCtx();
  monitor.gain.value = on ? 1 : 0;
}

// ---- images (one per media file) ----
export const images = new Map(); // mediaId -> HTMLImageElement
// Animated GIFs are decoded into frames so they move on the canvas and in exports.
export const gifs = new Map(); // mediaId -> { frames: ImageBitmap[], ends: number[], total }

export function gifFrame(mediaId, t) {
  const g = gifs.get(mediaId);
  if (!g) return null;
  const local = ((t % g.total) + g.total) % g.total;
  let lo = 0, hi = g.ends.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (g.ends[mid] > local) hi = mid; else lo = mid + 1;
  }
  return g.frames[lo];
}

async function decodeGif(m, file) {
  if (!('ImageDecoder' in window)) return;
  const dec = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' });
  await dec.tracks.ready;
  const count = Math.min(dec.tracks.selectedTrack.frameCount, 400);
  if (count < 2) { dec.close(); return; }
  // Every frame is kept decoded, so big GIFs are stored smaller to keep memory in check
  // (about 80 million pixels in all, roughly 320 MB at most).
  const scale = Math.min(1, 1280 / Math.max(m.w, m.h), Math.sqrt(80e6 / (count * m.w * m.h)));
  const size = scale < 1 ? { resizeWidth: Math.max(1, Math.round(m.w * scale)), resizeHeight: Math.max(1, Math.round(m.h * scale)), resizeQuality: 'medium' } : undefined;
  const frames = [], ends = [];
  let total = 0;
  try {
    for (let i = 0; i < count; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      total += Math.max(0.02, (image.duration || 100000) / 1e6);
      try { frames.push(await createImageBitmap(image, size)); } finally { image.close(); }
      ends.push(total);
    }
  } catch (e) {
    frames.forEach((f) => f.close());
    throw e;
  } finally {
    dec.close();
  }
  gifs.set(m.id, { frames, ends, total });
  m.animated = true;
}

// ---- media elements (one per clip, so the same video can be used twice) ----
const els = new Map(); // clipId -> { el, gain, mediaId, used }

// Let go of a clip's media element so the browser can free its decoder and memory.
function release(id) {
  const e = els.get(id);
  if (!e) return;
  els.delete(id);
  try { e.el.pause(); } catch {}
  try { e.gain.disconnect(); } catch {}
  e.el.removeAttribute('src');
  try { e.el.load(); } catch {}
}

export function elementFor(clip, create = true) {
  const e = els.get(clip.id);
  if (e && e.mediaId === clip.mediaId) { e.used = performance.now(); return e; }
  if (e) release(clip.id);
  if (!create) return null;
  const m = state.media.get(clip.mediaId);
  if (!m) return null;
  const el = document.createElement(m.kind === 'audio' ? 'audio' : 'video');
  el.preload = 'auto';
  el.playsInline = true;
  el.src = m.url;
  el.addEventListener('seeked', () => emit('frame'));
  el.addEventListener('loadeddata', () => emit('frame'));
  const c = audioCtx();
  const src = c.createMediaElementSource(el);
  const gain = c.createGain();
  src.connect(gain);
  gain.connect(master);
  el.addEventListener('error', () => emit('frame'));
  const entry = { el, gain, mediaId: clip.mediaId, used: performance.now() };
  els.set(clip.id, entry);
  return entry;
}

// Keep every media element in step with the timeline clock.
export function syncMedia(t, playing) {
  const seen = new Set();
  for (const tr of state.tracks) {
    for (const c of tr.clips) {
      if (c.kind !== 'video' && c.kind !== 'audio') continue;
      seen.add(c.id);
      const active = isActive(c, t);
      const soon = !active && playing && t < c.start && c.start - t < 1.5;
      if (!active) {
        const e = elementFor(c, soon);
        if (e) {
          if (!e.el.paused) e.el.pause();
          // warm up the next clip so it starts without a hitch
          if (soon && Math.abs(e.el.currentTime - c.in) > 0.05 && !e.el.seeking) e.el.currentTime = c.in;
        }
        continue;
      }
      const e = elementFor(c);
      if (!e) continue;
      const vol = tr.muted ? 0 : c.volume ?? 1;
      if (e.gain.gain.value !== vol) e.gain.gain.value = vol;
      const local = c.in + (t - c.start);
      const el = e.el;
      if (playing) {
        if (el.paused) {
          if (Math.abs(el.currentTime - local) > 0.05) el.currentTime = local;
          el.play().catch(() => {});
        } else if (Math.abs(el.currentTime - local) > 0.3) {
          el.currentTime = local;
        }
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - local) > 0.02 && !el.seeking) el.currentTime = local;
      }
    }
  }
  // Free elements of deleted clips at once, and of clips not shown for a while
  // (phones only allow a few videos to be open at the same time).
  const now = performance.now();
  for (const [id, e] of els) {
    if (!seen.has(id) || (e.el.paused && now - e.used > 20000)) release(id);
  }
}

// True when every visible video at time t has a frame ready (used before export).
export function framesReady(t) {
  for (const tr of state.tracks) {
    for (const c of tr.clips) {
      if (c.kind !== 'video' || !isActive(c, t)) continue;
      const e = elementFor(c);
      if (!e || e.el.readyState < 2 || e.el.seeking) return false;
    }
  }
  return true;
}

// ---- importing ----
const EXT = {
  video: ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'ogv'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'weba'],
};
function kindOf(file) {
  const t = file.type || '';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('audio/')) return 'audio';
  const ext = file.name.split('.').pop().toLowerCase();
  for (const k in EXT) if (EXT[k].includes(ext)) return k;
  return null;
}

function once(el, evt, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout')), timeout);
    el.addEventListener(evt, () => { clearTimeout(to); resolve(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(to); reject(new Error('error')); }, { once: true });
  });
}

async function mediaDuration(el) {
  if (isFinite(el.duration) && el.duration > 0) return el.duration;
  // Some recorded webm files report Infinity until you seek to the end.
  el.currentTime = 1e9;
  await once(el, 'durationchange', 5000).catch(() => {});
  const d = el.duration;
  el.currentTime = 0;
  return isFinite(d) && d > 0 ? d : 10;
}

async function probe(m, file) {
  if (m.kind === 'image') {
    const img = new Image();
    img.src = m.url;
    await img.decode();
    m.w = img.naturalWidth || 1000;
    m.h = img.naturalHeight || 1000;
    m.duration = 5;
    m.thumb = m.url;
    images.set(m.id, img);
    if (/gif$/i.test(file.type) || /\.gif$/i.test(file.name)) {
      await decodeGif(m, file).catch(() => {});
      if (m.animated) m.duration = Math.max(5, gifs.get(m.id).total);
    }
    return;
  }
  const el = document.createElement(m.kind === 'audio' ? 'audio' : 'video');
  el.preload = 'metadata';
  el.muted = true;
  el.src = m.url;
  await once(el, 'loadedmetadata');
  m.duration = await mediaDuration(el);
  // a video file with only sound in it (e.g. a voice memo saved as .mp4) is used as a song
  if (m.kind === 'video' && !el.videoWidth) m.kind = 'audio';
  if (m.kind === 'video') {
    m.w = el.videoWidth || 1280;
    m.h = el.videoHeight || 720;
    try {
      el.currentTime = Math.min(1, m.duration / 3);
      await once(el, 'seeked', 5000);
      const c = document.createElement('canvas');
      c.height = 72;
      c.width = Math.round((72 * m.w) / m.h);
      c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
      m.thumb = c.toDataURL('image/jpeg', 0.7);
    } catch {
      m.thumb = '';
    }
  }
  el.removeAttribute('src');
  el.load();
}

export async function importFiles(fileList) {
  const added = [];
  for (const f of fileList) {
    if (isFontFile(f)) {
      await addFontFile(f);
      emit('fonts');
      continue;
    }
    const kind = kindOf(f);
    if (!kind) {
      toast(`${f.name} can't be used. Pick a video, photo or song.`);
      continue;
    }
    const m = {
      id: uid('m'), name: f.name, kind, url: URL.createObjectURL(f), duration: 0, w: 0, h: 0, thumb: '',
      size: f.size, format: (f.name.split('.').pop() || '').toUpperCase(),
    };
    try {
      await probe(m, f);
    } catch {
      toast(`${f.name} won't open in this browser.`);
      URL.revokeObjectURL(m.url);
      continue;
    }
    state.media.set(m.id, m);
    added.push(m);
  }
  if (added.length) emit('media');
  return added;
}
