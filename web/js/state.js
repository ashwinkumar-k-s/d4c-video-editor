// Project state, helpers and undo/redo.
// Everything lives in memory only: nothing is uploaded or stored.

export const ASPECTS = {
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};

let nextId = 1;
export const uid = (p = 'id') => `${p}${nextId++}`;

export const state = {
  aspect: '16:9',
  width: 1280,
  height: 720,
  bg: '#000000',
  media: new Map(), // id -> { id, name, kind, url, duration, w, h, thumb }
  tracks: [], // display order, top to bottom. Video tracks first, then audio tracks.
  time: 0,
  playing: false,
  zoom: 80, // pixels per second on the timeline
  selectedId: null,
  libSel: null, // file picked in "Your files"
  tool: 'select', // select | pen | arrow | rect | ellipse
  draw: { color: '#ff3b30', size: 6 },
  exporting: false,
  safeZone: 'off', // off | reels | shorts | tiktok
};

// ---- tiny event bus ----
const listeners = {};
export function on(evt, fn) {
  (listeners[evt] ||= []).push(fn);
}
export function emit(evt, data) {
  (listeners[evt] || []).forEach((f) => f(data));
}

// ---- lookups ----
export function findClip(id) {
  if (!id) return null;
  for (const t of state.tracks) for (const c of t.clips) if (c.id === id) return c;
  return null;
}
export function trackOf(clip) {
  return state.tracks.find((t) => t.clips.includes(clip)) || null;
}
export function selectedClip() {
  return findClip(state.selectedId);
}
export function videoTracks() {
  return state.tracks.filter((t) => t.type === 'video');
}
export function audioTracks() {
  return state.tracks.filter((t) => t.type === 'audio');
}
export function projectDuration() {
  let d = 0;
  for (const t of state.tracks) for (const c of t.clips) d = Math.max(d, c.start + c.dur);
  return d;
}
export function isActive(c, t) {
  return t >= c.start && t < c.start + c.dur;
}
export function isFree(track, start, end, ignoreId) {
  const eps = 1e-4;
  return track.clips.every(
    (c) => c.id === ignoreId || c.start + c.dur <= start + eps || c.start >= end - eps
  );
}
export function trackFor(kind) {
  return kind === 'audio' ? 'audio' : 'video';
}

// ---- tracks ----
export function addTrack(type) {
  const t = { id: uid('t'), type, hidden: false, muted: false, clips: [] };
  if (type === 'video') state.tracks.unshift(t); // new video tracks go on top
  else state.tracks.push(t);
  return t;
}
export function removeTrack(track) {
  state.tracks = state.tracks.filter((t) => t !== track);
  if (!findClip(state.selectedId)) state.selectedId = null;
}
export function trackLabel(track) {
  const same = state.tracks.filter((t) => t.type === track.type);
  if (track.type === 'video') return same.length > 1 ? `Video ${same.length - same.indexOf(track)}` : 'Video';
  return same.length > 1 ? `Audio ${same.indexOf(track) + 1}` : 'Audio';
}

export function setAspect(a) {
  if (!ASPECTS[a]) return;
  state.aspect = a;
  [state.width, state.height] = ASPECTS[a];
  emit('resize');
}

// ---- undo / redo (snapshots of the timeline, media files stay in memory) ----
const undoStack = [];
const redoStack = [];
function snapshot() {
  return JSON.stringify({ tracks: state.tracks, aspect: state.aspect, bg: state.bg });
}
function restore(s) {
  const o = JSON.parse(s);
  state.tracks = o.tracks;
  state.bg = o.bg;
  if (o.aspect !== state.aspect) setAspect(o.aspect);
  if (!findClip(state.selectedId)) state.selectedId = null;
  emit('change');
}
// Checkpoints reuse the same snapshots as undo.
export function takeSnapshot() {
  return snapshot();
}
export function loadSnapshot(s) {
  commit(); // going back to a checkpoint can itself be undone
  restore(s);
}
export function commit() {
  undoStack.push(snapshot());
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
}
export function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
}
export function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
}

export function fmtTime(s, precise = true) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return precise ? `${m}:${sec.toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(sec)).padStart(2, '0')}`;
}

export function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3000);
}
