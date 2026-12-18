// Editing actions: adding clips, splitting, deleting.
import {
  state, uid, emit, commit, addTrack, videoTracks, audioTracks, isFree, isActive,
  findClip, trackOf, selectedClip, toast, setAspect,
} from './state.js';

const MIN_DUR = 0.1;

// Fit a w x h picture inside the frame (contain), as normalized x/y/w/h.
function fitRect(mw, mh, scale = 1) {
  const W = state.width, H = state.height;
  const s = Math.min(W / mw, H / mh) * scale;
  const w = (mw * s) / W, h = (mh * s) / H;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
export function fitClip(c) {
  const m = state.media.get(c.mediaId);
  if (m) Object.assign(c, fitRect(m.w, m.h));
}

// Does anything show below `track` during [start, end)?
function somethingBelow(track, start, end) {
  const vts = videoTracks();
  const idx = vts.indexOf(track);
  return vts.slice(idx + 1).some((t) => t.clips.some((c) => c.start < end && c.start + c.dur > start));
}

// Main videos go on the lowest free track.
function placeBase(start, dur) {
  const vts = videoTracks().reverse(); // bottom first
  return vts.find((t) => isFree(t, start, start + dur)) || addTrack('video');
}
// Photos, text and drawings go on a free track above whatever is already showing.
function placeOverlay(start, dur) {
  const vts = videoTracks().reverse(); // bottom first
  let top = -1;
  vts.forEach((t, i) => {
    if (t.clips.some((c) => c.start < start + dur && c.start + c.dur > start)) top = i;
  });
  for (let i = top + 1; i < vts.length; i++) if (isFree(vts[i], start, start + dur)) return vts[i];
  return addTrack('video');
}
function placeAudio(start, dur) {
  return audioTracks().find((t) => isFree(t, start, start + dur)) || addTrack('audio');
}

function insert(track, clip) {
  track.clips.push(clip);
  track.clips.sort((a, b) => a.start - b.start);
  state.selectedId = clip.id;
}

// Add a library item to the timeline. `track` is optional (from drag and drop).
export function addMedia(m, start = state.time, track = null, doCommit = true) {
  if (doCommit) commit();
  const dur = m.duration;
  const want = m.kind === 'audio' ? 'audio' : 'video';
  if (track && (track.type !== want || !isFree(track, start, start + dur))) track = null;
  if (!track) track = m.kind === 'audio' ? placeAudio(start, dur) : m.kind === 'video' ? placeBase(start, dur) : placeOverlay(start, dur);
  const clip = { id: uid('c'), kind: m.kind, mediaId: m.id, name: m.name, start, dur, in: 0 };
  if (m.kind === 'audio') clip.volume = 1;
  if (m.kind === 'video' || m.kind === 'image') {
    // On top of something else it becomes a story-style card: smaller, rounded, with a soft shadow.
    const overlay = somethingBelow(track, start, start + dur);
    Object.assign(clip, fitRect(m.w, m.h, overlay ? 0.5 : 1), {
      opacity: 1, rot: 0, shape: overlay ? 'rounded' : 'rect', shadow: overlay, border: 0, borderColor: '#ffffff',
    });
    if (m.kind === 'video') clip.volume = 1;
  }
  insert(track, clip);
  emit('change');
  return clip;
}

export const TEXT_PRESETS = {
  title: { text: 'YOUR TITLE', size: 0.1, bold: false, font: 'display', color: '#ffffff', bg: false, y: 0.5 },
  subtitle: { text: 'Add a caption', size: 0.055, bold: false, font: 'sans', color: '#ffffff', bg: true, bgColor: '#000000', y: 0.85 },
  label: { text: 'Look here!', size: 0.07, bold: true, font: 'impact', color: '#ffd60a', bg: false, y: 0.2 },
};

export function addText(preset = 'title') {
  commit();
  const p = TEXT_PRESETS[preset] || TEXT_PRESETS.title;
  const start = state.time, dur = 4;
  const track = placeOverlay(start, dur);
  const clip = { id: uid('c'), kind: 'text', start, dur, x: 0.5, opacity: 1, rot: 0, bgColor: '#000000', ...p };
  insert(track, clip);
  emit('change');
  return clip;
}

// A drawing clip that new strokes go into: the selected one if it is showing, else a new one.
export function drawTarget(create) {
  const sel = selectedClip();
  if (sel && sel.kind === 'draw' && isActive(sel, state.time) && !trackOf(sel).hidden) return sel;
  if (!create) return null;
  const start = state.time, dur = 3;
  const track = placeOverlay(start, dur);
  const clip = { id: uid('c'), kind: 'draw', start, dur, ox: 0, oy: 0, opacity: 1, strokes: [] };
  insert(track, clip);
  return clip;
}

export function deleteSelected() {
  const c = selectedClip();
  if (!c) return;
  commit();
  const t = trackOf(c);
  t.clips = t.clips.filter((x) => x !== c);
  state.selectedId = null;
  emit('change');
}

function splitClip(c, t) {
  if (t <= c.start + MIN_DUR / 2 || t >= c.start + c.dur - MIN_DUR / 2) return null;
  const track = trackOf(c);
  const b = JSON.parse(JSON.stringify(c));
  b.id = uid('c');
  const cut = t - c.start;
  c.dur = cut;
  b.start = t;
  b.dur -= cut;
  if (b.in !== undefined) b.in += cut;
  // the first part keeps the "in" transition, the second keeps the "out" one
  c.tout = 'none';
  b.tin = 'none';
  track.clips.push(b);
  track.clips.sort((x, y) => x.start - y.start);
  return b;
}

// Split the selected clip at the playhead, or every clip under the playhead if none is selected.
export function splitAtPlayhead() {
  const t = state.time;
  const sel = selectedClip();
  const targets = sel && isActive(sel, t) ? [sel] : state.tracks.flatMap((tr) => tr.clips.filter((c) => isActive(c, t)));
  if (!targets.some((c) => t > c.start + MIN_DUR / 2 && t < c.start + c.dur - MIN_DUR / 2)) {
    toast('Move the white line over a clip to cut it');
    return;
  }
  commit();
  let last = null;
  for (const c of targets) last = splitClip(c, t) || last;
  if (sel && last) state.selectedId = last.id;
  emit('change');
}

export function duplicateSelected() {
  const c = selectedClip();
  if (!c) return;
  commit();
  const b = JSON.parse(JSON.stringify(c));
  b.id = uid('c');
  b.start = c.start + c.dur;
  let track = trackOf(c);
  if (!isFree(track, b.start, b.start + b.dur)) {
    track = c.kind === 'audio' ? placeAudio(b.start, b.dur) : placeOverlay(b.start, b.dur);
  }
  insert(track, b);
  emit('change');
}

// Size compared with "fits the frame" (1 = fits).
export function zoomOf(c) {
  if (c.kind === 'text') return c.size / 0.08;
  const m = state.media.get(c.mediaId);
  return m ? c.w / fitRect(m.w, m.h).w : 1;
}
export function setZoom(c, z) {
  if (c.kind === 'text') { c.size = 0.08 * z; return; }
  const m = state.media.get(c.mediaId);
  if (!m) return;
  const f = fitRect(m.w, m.h, z);
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  Object.assign(c, { w: f.w, h: f.h, x: cx - f.w / 2, y: cy - f.h / 2 });
}

// Move a track up (-1) or down (+1) among tracks of its own kind.
export function moveTrack(track, dir) {
  const same = state.tracks.filter((t) => t.type === track.type);
  const i = same.indexOf(track), j = i + dir;
  if (j < 0 || j >= same.length) return;
  commit();
  const a = state.tracks.indexOf(track), b = state.tracks.indexOf(same[j]);
  [state.tracks[a], state.tracks[b]] = [state.tracks[b], state.tracks[a]];
  emit('change');
}

// Change the video shape, keeping photos and videos the same relative size and place.
export function changeAspect(a) {
  const keep = [];
  for (const t of state.tracks) for (const c of t.clips) {
    const m = (c.kind === 'video' || c.kind === 'image') && state.media.get(c.mediaId);
    if (!m) continue;
    const fit = fitRect(m.w, m.h);
    keep.push({ c, m, scale: c.w / fit.w, cx: c.x + c.w / 2, cy: c.y + c.h / 2 });
  }
  setAspect(a);
  for (const { c, m, scale, cx, cy } of keep) {
    const r = fitRect(m.w, m.h, scale);
    Object.assign(c, { w: r.w, h: r.h, x: cx - r.w / 2, y: cy - r.h / 2 });
  }
}

// Overlays above `anchor` that are pinned to it ("Stick to clip", the default).
export function ridersOf(anchor) {
  const tr = trackOf(anchor);
  if (!tr || tr.type !== 'video') return [];
  const vts = videoTracks();
  const out = [];
  for (const t of vts.slice(0, vts.indexOf(tr))) {
    for (const c of t.clips) {
      if ((c.pin ?? 'clip') === 'clip' && c.start >= anchor.start - 1e-4 && c.start < anchor.start + anchor.dur - 1e-4) out.push({ clip: c, track: t });
    }
  }
  return out;
}
// After the anchor moved or had its start trimmed, keep pinned overlays on the same moment of it.
export function carryRiders(riders, before, anchor) {
  const shift = anchor.start - before.start - ((anchor.in ?? 0) - (before.in ?? 0));
  if (Math.abs(shift) < 1e-6) return;
  for (const { clip, track } of riders) {
    const ns = Math.max(0, clip.start + shift);
    if (isFree(track, ns, ns + clip.dur, clip.id)) clip.start = ns;
    track.clips.sort((a, b) => a.start - b.start);
  }
}

export function select(id) {
  if (state.selectedId === id) return;
  state.selectedId = id;
  emit('select');
}

export { findClip, MIN_DUR };
