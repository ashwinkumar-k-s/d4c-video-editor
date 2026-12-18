// Export: plays the project once and records the preview canvas plus the mixed sound.
// Runs entirely in the browser, so no server is needed.
import { state, projectDuration, toast, fmtTime, emit, trackLabel } from './state.js';
import { clipBox, fromLocal } from './render.js';
import { zoneRects, hits, SAFE_ZONES } from './safezone.js';
import { audioCtx, recordAudioStream, setMonitor, framesReady } from './media.js';
import { seek, play, pause } from './playback.js';
import { draw } from './preview.js';

const $ = (s) => document.querySelector(s);
const modal = $('#export-modal');
const bar = $('#export-bar');
const status = $('#export-status');
const cancelBtn = $('#export-cancel');
const startBtn = $('#export-start');
const doneBox = $('#export-done');
const link = $('#export-link');

const TYPES = [
  ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'mp4'],
  ['video/mp4;codecs=avc1,mp4a', 'mp4'],
  ['video/mp4', 'mp4'],
  ['video/webm;codecs=vp9,opus', 'webm'],
  ['video/webm;codecs=vp8,opus', 'webm'],
  ['video/webm', 'webm'],
];
function pickType() {
  if (!window.MediaRecorder) return null;
  return TYPES.find(([t]) => MediaRecorder.isTypeSupported(t)) || null;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- check before export ----------
const peaks = new Map(); // mediaId -> loudest sample (0..1+), measured once
async function peakOf(m) {
  if (peaks.has(m.id)) return peaks.get(m.id);
  let peak = 0;
  try {
    if (m.size && m.size > 150e6) throw new Error('too big to scan');
    const buf = await (await fetch(m.url)).arrayBuffer();
    const audio = await audioCtx().decodeAudioData(buf);
    for (let ch = 0; ch < audio.numberOfChannels; ch++) {
      const d = audio.getChannelData(ch);
      for (let i = 0; i < d.length; i += 3) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    }
  } catch {
    peak = -1; // unknown (no sound track, or too big to scan)
  }
  peaks.set(m.id, peak);
  return peak;
}
const label = (c) => (c.kind === 'text' ? `"${c.text.split('\n')[0].slice(0, 24)}"` : c.name || { draw: 'A drawing', image: 'A photo', video: 'A video' }[c.kind]);

async function preflight() {
  const out = [];
  const W = state.width, H = state.height, end = projectDuration();
  const visual = state.tracks.filter((t) => t.type === 'video');
  const all = (types) => state.tracks.flatMap((t) => t.clips.filter((c) => types.includes(c.kind)).map((c) => ({ c, t })));

  // things poking out of the frame (a picture that covers the whole frame on purpose is fine)
  for (const { c } of all(['video', 'image', 'text'])) {
    const b = clipBox(c);
    const pts = [[-b.w / 2, -b.h / 2], [b.w / 2, -b.h / 2], [b.w / 2, b.h / 2], [-b.w / 2, b.h / 2]].map(([x, y]) => fromLocal(b, x, y));
    const m = 0.02;
    const out1 = pts.some((p) => p.x < -W * m || p.x > W * (1 + m) || p.y < -H * m || p.y > H * (1 + m));
    const coversFrame = c.kind !== 'text' && b.rot === 0 && b.cx - b.w / 2 <= 1 && b.cy - b.h / 2 <= 1 && b.cx + b.w / 2 >= W - 1 && b.cy + b.h / 2 >= H - 1;
    if (out1 && !coversFrame) out.push(['warn', `${label(c)} goes past the edge of the video and will be cut off.`]);
  }

  // overlays under app buttons
  const zone = state.safeZone !== 'off' ? state.safeZone : state.aspect === '9:16' ? 'reels' : null;
  if (zone) {
    const rects = zoneRects(zone, W, H);
    for (const { c } of all(['text', 'image', 'draw'])) {
      const b = clipBox(c);
      if (!b) continue;
      const bb = { x: b.cx - b.w / 2, y: b.cy - b.h / 2, w: b.w, h: b.h };
      if (rects.some((r) => hits(r, bb))) out.push(['warn', `${label(c)} may be hidden behind ${SAFE_ZONES[zone].name} buttons.`]);
    }
  }

  // black gaps
  const spans = visual.filter((t) => !t.hidden).flatMap((t) => t.clips.map((c) => [c.start, c.start + c.dur])).sort((a, b) => a[0] - b[0]);
  let reach = 0;
  for (const [s0, s1] of spans) {
    if (s0 - reach > 0.15) out.push(['warn', `Black screen from ${fmtTime(reach)} to ${fmtTime(s0)}.`]);
    reach = Math.max(reach, s1);
  }

  // sound that may crackle
  const sounds = [];
  for (const { c, t } of all(['video', 'audio'])) {
    if (t.muted || (c.volume ?? 1) === 0) continue;
    const m = state.media.get(c.mediaId);
    if (!m) continue;
    const p = await peakOf(m);
    if (p <= 0) continue;
    const level = p * (c.volume ?? 1);
    sounds.push({ c, level });
    if (level > 1.02) out.push(['warn', `${label(c)} is turned up too far and may crackle. Try volume ${Math.floor((100 / p) / 5) * 5}% or lower.`]);
  }
  for (let tt = 0; tt < end; tt += 0.25) {
    const sum = sounds.filter(({ c }) => tt >= c.start && tt < c.start + c.dur).reduce((a, x) => a + x.level, 0);
    const alone = sounds.some(({ c, level }) => tt >= c.start && tt < c.start + c.dur && level > 1.02);
    if (sum > 1.3 && !alone) {
      out.push(['warn', `Several sounds play together around ${fmtTime(tt, false)} and may crackle. Lower one of them.`]);
      break;
    }
  }

  // reminders
  for (const t of state.tracks) {
    if (!t.clips.length) continue;
    if (t.hidden) out.push(['info', `${trackLabel(t)} is hidden, so it won't be in the video.`]);
    else if (t.muted) out.push(['info', `${trackLabel(t)} has its sound off.`]);
  }
  if (!out.some(([k]) => k === 'warn')) out.unshift(['ok', 'Everything looks good.']);
  return out;
}

function showPreflight(items) {
  const ul = $('#preflight');
  ul.textContent = '';
  for (const [kind, text] of items) {
    const li = document.createElement('li');
    li.className = kind;
    const b = document.createElement('b');
    b.textContent = kind === 'ok' ? 'OK' : kind === 'warn' ? 'CHECK' : 'NOTE';
    li.append(b, text);
    ul.appendChild(li);
  }
  startBtn.textContent = items.some(([k]) => k === 'warn') ? 'Export anyway' : 'Start';
}
let cancelled = false;
let lastFile = null;

// Save the file. Normal websites use a download link; when the editor runs
// inside a Claude artifact page it must ask the page host to save instead.
// In the D4C phone app the file is handed to Android, which puts it in Movies/D4C.
async function saveToPhone(file) {
  const bridge = window.D4CAndroid;
  const buf = new Uint8Array(await file.blob.arrayBuffer());
  status.textContent = 'Saving to your phone…';
  bridge.beginSave(file.name, file.blob.type || 'video/mp4');
  const CHUNK = 384 * 1024; // multiple of 3, so each piece is clean base64
  for (let i = 0; i < buf.length; i += CHUNK) {
    let bin = '';
    const part = buf.subarray(i, i + CHUNK);
    for (let j = 0; j < part.length; j += 8192) bin += String.fromCharCode.apply(null, part.subarray(j, j + 8192));
    bridge.appendChunk(btoa(bin));
    if (i % (CHUNK * 8) === 0) await wait(0); // let the screen update on long videos
  }
  const where = await new Promise((resolve) => {
    window.D4CSaved = resolve;
    bridge.finishSave();
  });
  if (where) {
    status.textContent = `Saved to ${where}  ·  ${(file.blob.size / 1e6).toFixed(1)} MB`;
    toast(`Saved to ${where}`);
  } else {
    status.textContent = "Couldn't save the video. Try Save again.";
  }
}

let saving = false;
async function saveFile() {
  if (!lastFile || saving) return;
  saving = true;
  try {
    if (window.D4CAndroid) await saveToPhone(lastFile);
    else await saveToBrowser();
  } finally {
    saving = false;
  }
}
async function saveToBrowser() {
  const host = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
  if (host) {
    try {
      await host.save({ filename: lastFile.name, data: lastFile.blob });
    } catch (e) {
      if (e && e.code !== 'declined') toast("Couldn't save here. Try opening the editor in its own tab.");
    }
    return;
  }
  link.click();
}
let running = false;

export function openExport() {
  if (running) { modal.hidden = false; return; }
  if (projectDuration() <= 0) {
    toast('Add something to the timeline first');
    return;
  }
  const type = pickType();
  if (!type || !HTMLCanvasElement.prototype.captureStream) {
    toast("This browser can't export. Try Chrome, Edge or Firefox.");
    return;
  }
  pause();
  $('#export-info').textContent = `${state.width} × ${state.height} · ${fmtTime(projectDuration())} · ${type[1].toUpperCase()}`;
  doneBox.hidden = true;
  startBtn.hidden = false;
  startBtn.textContent = 'Start';
  bar.style.width = '0%';
  status.textContent = `Your video plays once while it saves. Keep ${window.D4CAndroid ? 'the app' : 'this tab'} open until it finishes.`;
  cancelBtn.textContent = 'Close';
  showPreflight([['info', 'Checking your video…']]);
  startBtn.disabled = true;
  modal.hidden = false;
  preflight()
    .then(showPreflight)
    .catch(() => showPreflight([['info', "Couldn't run the check, but you can still export."]]))
    .finally(() => (startBtn.disabled = false));
}

// The preview only draws while the page is on screen, so an export pauses when the
// tab or the phone app is hidden and carries on when it comes back.
let rec = null;
let held = false;
export function holdExport(on) {
  if (!running || !rec || on === held) return;
  held = on;
  if (on) {
    pause();
    if (rec.state === 'recording') rec.pause();
    status.textContent = `Paused at ${fmtTime(state.time)}. Come back to ${window.D4CAndroid ? 'the app' : 'this tab'} to carry on.`;
  } else {
    if (rec.state === 'paused') rec.resume();
    if (state.time < projectDuration() - 0.05) play();
  }
}
document.addEventListener('visibilitychange', () => holdExport(document.hidden));

async function runExport() {
  if (running) return;
  const type = pickType();
  if (!type) return;
  const [mimeType, ext] = type;
  const end = projectDuration();
  running = true;
  held = false;
  cancelled = false;
  startBtn.hidden = true;
  $('#preflight').textContent = '';
  cancelBtn.textContent = 'Cancel';
  status.textContent = 'Getting ready…';
  state.exporting = true;
  emit('frame');
  if (window.D4CAndroid) window.D4CAndroid.keepAwake(true);

  let vstream = null;
  const chunks = [];
  let failed = null;
  try {
    audioCtx();
    setMonitor($('#export-listen').checked);
    seek(0);
    for (let i = 0; i < 60 && !framesReady(0); i++) await wait(50);
    draw();

    vstream = $('#stage').captureStream(30);
    const stream = new MediaStream([...vstream.getVideoTracks(), ...recordAudioStream().getAudioTracks()]);
    rec = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: Math.round(Math.max(4e6, state.width * state.height * 30 * 0.12)),
      audioBitsPerSecond: 192000,
    });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onerror = (e) => { failed = (e && e.error) || new Error('recorder'); };
    const stopped = new Promise((r) => (rec.onstop = r));

    rec.start(500);
    await wait(100);
    if (document.hidden) holdExport(true);
    else play();
    status.textContent = 'Saving…';
    while ((state.playing || held) && !cancelled && !failed) {
      if (!held) {
        bar.style.width = `${Math.min(100, (state.time / end) * 100)}%`;
        status.textContent = `Saving… ${fmtTime(state.time)} of ${fmtTime(end)}`;
      }
      await wait(200);
    }
    pause();
    await wait(150);
    if (rec.state !== 'inactive') rec.stop();
    await Promise.race([stopped, wait(5000)]);
  } catch (e) {
    failed = e;
  } finally {
    if (vstream) vstream.getTracks().forEach((t) => t.stop());
    pause();
    rec = null;
    held = false;
    setMonitor(true);
    state.exporting = false;
    running = false;
    if (window.D4CAndroid) window.D4CAndroid.keepAwake(false);
    emit('frame');
  }

  if (cancelled) {
    modal.hidden = true;
    return;
  }
  if (failed || !chunks.length) {
    console.warn('export failed', failed);
    status.textContent = "Couldn't save the video. Try again, or try a shorter video or a smaller Video shape.";
    startBtn.hidden = false;
    startBtn.textContent = 'Try again';
    cancelBtn.textContent = 'Close';
    return;
  }
  bar.style.width = '100%';
  const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
  if (link.href) URL.revokeObjectURL(link.href);
  link.href = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  link.download = `d4c-${stamp}.${ext}`;
  status.textContent = `Done! ${(blob.size / 1e6).toFixed(1)} MB`;
  doneBox.hidden = false;
  cancelBtn.textContent = 'Close';
  lastFile = { name: link.download, blob };
  saveFile();
}

startBtn.addEventListener('click', runExport);
$('#export-again').addEventListener('click', saveFile);
cancelBtn.addEventListener('click', () => {
  if (running) cancelled = true;
  else modal.hidden = true;
});
