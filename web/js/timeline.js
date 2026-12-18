// The timeline: tracks, clips, ruler and playhead.
import {
  state, on, emit, commit, findClip, trackOf, isFree, trackLabel, addTrack, removeTrack,
  projectDuration, fmtTime, toast,
} from './state.js';
import { addMedia, select, moveTrack, ridersOf, carryRiders, MIN_DUR } from './actions.js';
import { importFiles } from './media.js';
import { ICONS } from './icons.js';

const scroller = document.getElementById('tl-scroll');
const content = document.getElementById('tl-content');
const rowsEl = document.getElementById('tl-rows');
const ruler = document.getElementById('ruler');
const playhead = document.getElementById('playhead');
const emptyHint = document.getElementById('tl-empty');
const headW = () => document.querySelector('.tl-head.corner').offsetWidth || 132;

const KIND_LABEL = { video: 'Video', image: 'Photo', text: 'Text', draw: 'Drawing', audio: 'Audio' };

function timeAt(clientX) {
  return Math.max(0, (clientX - ruler.getBoundingClientRect().left) / state.zoom);
}

function contentSeconds() {
  const visible = (scroller.clientWidth - headW()) / state.zoom;
  return Math.max(projectDuration() + Math.max(10, visible * 0.5), visible);
}

function clipLabel(c) {
  if (c.kind === 'text') return c.text.split('\n')[0] || 'Text';
  if (c.kind === 'draw') return 'Drawing';
  return c.name || KIND_LABEL[c.kind];
}

function buildRuler(width) {
  ruler.textContent = '';
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  const step = steps.find((s) => s * state.zoom >= 70) || 600;
  const secs = width / state.zoom;
  const frag = document.createDocumentFragment();
  for (let t = 0; t <= secs; t += step) {
    const tick = document.createElement('div');
    tick.className = 'tick';
    tick.style.left = `${t * state.zoom}px`;
    tick.textContent = step < 1 ? fmtTime(t) : fmtTime(t, false);
    frag.appendChild(tick);
    const half = document.createElement('div');
    half.className = 'tick minor';
    half.style.left = `${(t + step / 2) * state.zoom}px`;
    frag.appendChild(half);
  }
  ruler.appendChild(frag);
}

function clipEl(c) {
  const el = document.createElement('div');
  el.className = `clip kind-${c.kind}${c.id === state.selectedId ? ' selected' : ''}`;
  el.dataset.clip = c.id;
  el.style.left = `${c.start * state.zoom}px`;
  el.style.width = `${Math.max(4, c.dur * state.zoom)}px`;
  const m = c.mediaId && state.media.get(c.mediaId);
  if (m && m.thumb) el.style.setProperty('--thumb', `url("${m.thumb}")`);
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = clipLabel(c);
  el.title = `${KIND_LABEL[c.kind]}: ${clipLabel(c)} (${c.dur.toFixed(1)}s)`;
  const l = document.createElement('div');
  l.className = 'trim l';
  const r = document.createElement('div');
  r.className = 'trim r';
  el.append(l, label, r);
  // small wedges show where a transition plays
  const len = Math.min(c.tlen || 0.5, c.dur / 2) * state.zoom;
  if (c.tin && c.tin !== 'none') { const w = document.createElement('i'); w.className = 'tr in'; w.style.width = `${len}px`; el.appendChild(w); }
  if (c.tout && c.tout !== 'none') { const w = document.createElement('i'); w.className = 'tr out'; w.style.width = `${len}px`; el.appendChild(w); }
  if (c.fx && c.fx !== 'none') el.classList.add('has-fx');
  return el;
}

function headEl(t) {
  const head = document.createElement('div');
  head.className = 'tl-head';
  const top = document.createElement('div');
  top.className = 'head-top';
  const name = document.createElement('span');
  name.className = 'tname';
  name.innerHTML = t.type === 'video' ? ICONS.film : ICONS.music;
  name.append(trackLabel(t));
  top.appendChild(name);
  const bottom = document.createElement('div');
  bottom.className = 'head-btns';
  const btn = (where, icon, title, action, active, disabled) => {
    const b = document.createElement('button');
    b.className = `icon-btn small${active ? ' active' : ''}`;
    b.innerHTML = icon;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.dataset.action = action;
    b.dataset.track = t.id;
    b.disabled = !!disabled;
    where.appendChild(b);
  };
  if (t.type === 'video') {
    const vts = state.tracks.filter((x) => x.type === 'video');
    const i = vts.indexOf(t);
    btn(top, ICONS.up, 'Move layer up (shows on top)', 'up', false, i === 0);
    btn(top, ICONS.down, 'Move layer down', 'down', false, i === vts.length - 1);
    btn(bottom, t.hidden ? ICONS.eyeOff : ICONS.eye, t.hidden ? 'Show layer' : 'Hide layer', 'hide', t.hidden);
  }
  btn(bottom, t.muted ? ICONS.mute : ICONS.volume, t.muted ? 'Turn sound on' : 'Turn sound off', 'mute', t.muted);
  btn(bottom, ICONS.trash, 'Delete layer', 'delete-track');
  const info = document.createElement('div');
  info.className = 'head-info';
  info.append(top, bottom);
  head.appendChild(info);
  return head;
}

export function buildTimeline() {
  const secs = contentSeconds();
  const width = secs * state.zoom;
  content.style.width = `${headW() + width}px`;
  buildRuler(width);
  rowsEl.textContent = '';
  let lastType = null;
  for (const t of state.tracks) {
    const row = document.createElement('div');
    row.className = `tl-row ${t.type}${t.hidden ? ' hidden-track' : ''}${lastType === 'video' && t.type === 'audio' ? ' first-audio' : ''}`;
    row.dataset.track = t.id;
    lastType = t.type;
    const lane = document.createElement('div');
    lane.className = 'lane';
    lane.style.width = `${width}px`;
    for (const c of t.clips) lane.appendChild(clipEl(c));
    row.append(headEl(t), lane);
    rowsEl.appendChild(row);
  }
  const empty = !state.tracks.some((t) => t.clips.length);
  emptyHint.hidden = !empty;
  placePlayhead();
}

function placePlayhead() {
  playhead.style.transform = `translateX(${headW() + state.time * state.zoom}px)`;
}

function followPlayhead() {
  const x = state.time * state.zoom;
  const viewW = scroller.clientWidth - headW();
  if (x < scroller.scrollLeft || x > scroller.scrollLeft + viewW - 30) scroller.scrollLeft = Math.max(0, x - 60);
}

// ---- track header buttons ----
rowsEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-action]');
  if (!b) return;
  const t = state.tracks.find((x) => x.id === b.dataset.track);
  if (!t) return;
  if (b.dataset.action === 'up' || b.dataset.action === 'down') {
    moveTrack(t, b.dataset.action === 'up' ? -1 : 1);
    return;
  }
  commit();
  if (b.dataset.action === 'hide') t.hidden = !t.hidden;
  if (b.dataset.action === 'mute') t.muted = !t.muted;
  if (b.dataset.action === 'delete-track') removeTrack(t);
  emit('change');
});

// ---- pointer: seek, select, move, trim ----
let drag = null;

function snapPoints(ignore) {
  const pts = [0, state.time];
  for (const t of state.tracks) for (const c of t.clips) if (c !== ignore) pts.push(c.start, c.start + c.dur);
  return pts;
}
function snap(value, pts) {
  const th = 8 / state.zoom;
  let best = value, bd = th;
  for (const p of pts) if (Math.abs(p - value) < bd) { bd = Math.abs(p - value); best = p; }
  return best;
}

content.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || state.exporting) return;
  if (e.target.closest('.tl-head')) return;
  const clipNode = e.target.closest('.clip');
  content.setPointerCapture(e.pointerId);
  if (clipNode) {
    const c = findClip(clipNode.dataset.clip);
    if (!c) return;
    select(c.id);
    const mode = e.target.classList.contains('l') ? 'trim-l' : e.target.classList.contains('r') ? 'trim-r' : 'move';
    drag = {
      mode, clip: c, el: clipNode, x0: e.clientX, y0: e.clientY, grab: timeAt(e.clientX) - c.start,
      grabEnd: timeAt(e.clientX) - (c.start + c.dur),
      orig: { start: c.start, dur: c.dur, in: c.in }, track: trackOf(c), target: trackOf(c),
      newStart: c.start, valid: true, moved: false, committed: false, pts: snapPoints(c),
      riders: mode === 'trim-r' ? [] : ridersOf(c), // overlays pinned to this clip
    };
    return;
  }
  // empty lane or ruler: move the playhead
  if (!e.target.closest('#ruler')) select(null);
  drag = { mode: 'seek' };
  emit('seek', timeAt(e.clientX));
});

content.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (drag.mode === 'seek') { emit('seek', timeAt(e.clientX)); return; }
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 3) return;
  drag.moved = true;
  const c = drag.clip;
  const t = timeAt(e.clientX);

  if (drag.mode === 'move') {
    drag.el.classList.add('dragging');
    let ns = Math.max(0, t - drag.grab);
    const s1 = snap(ns, drag.pts);
    const s2 = snap(ns + c.dur, drag.pts) - c.dur;
    ns = s1 !== ns ? s1 : s2 !== ns ? Math.max(0, s2) : ns;
    // which track is under the pointer?
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const row = under && under.closest('.tl-row[data-track]');
    if (row) {
      const tr = state.tracks.find((x) => x.id === row.dataset.track);
      const want = c.kind === 'audio' ? 'audio' : 'video';
      if (tr && tr.type === want && tr !== drag.target) {
        drag.target = tr;
        row.querySelector('.lane').appendChild(drag.el);
      }
    }
    drag.newStart = ns;
    drag.valid = isFree(drag.target, ns, ns + c.dur, c.id);
    drag.el.classList.toggle('invalid', !drag.valid);
    drag.el.style.left = `${ns * state.zoom}px`;
    return;
  }

  // trimming changes the clip live so the preview follows
  if (!drag.committed) { commit(); drag.committed = true; }
  const o = drag.orig;
  const others = drag.track.clips.filter((x) => x !== c);
  const m = c.mediaId && state.media.get(c.mediaId);
  const hasSource = c.kind === 'video' || c.kind === 'audio';
  if (drag.mode === 'trim-l') {
    const prevEnd = Math.max(0, ...others.filter((x) => x.start + x.dur <= o.start + 1e-4).map((x) => x.start + x.dur));
    let min = prevEnd;
    if (hasSource) min = Math.max(min, o.start - o.in);
    const max = o.start + o.dur - MIN_DUR;
    const ns = Math.min(max, Math.max(min, snap(t - drag.grab, drag.pts)));
    c.start = ns;
    c.dur = o.start + o.dur - ns;
    if (hasSource) c.in = o.in + (ns - o.start);
  } else {
    const nexts = others.filter((x) => x.start >= o.start + o.dur - 1e-4).map((x) => x.start);
    let max = nexts.length ? Math.min(...nexts) : Infinity;
    if (hasSource && m) max = Math.min(max, o.start + (m.duration - o.in));
    const ne = Math.min(max, Math.max(o.start + MIN_DUR, snap(t - drag.grabEnd, drag.pts)));
    c.dur = ne - o.start;
  }
  drag.el.style.left = `${c.start * state.zoom}px`;
  drag.el.style.width = `${c.dur * state.zoom}px`;
  emit('frame');
});

function endDrag() {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.mode === 'seek') return;
  if (d.mode === 'move') {
    if (!d.moved) return;
    if (!d.valid) {
      toast('Something is already there. Try another spot or layer.');
    } else if (d.newStart !== d.clip.start || d.target !== d.track) {
      commit();
      const c = d.clip;
      d.track.clips = d.track.clips.filter((x) => x !== c);
      c.start = d.newStart;
      d.target.clips.push(c);
      d.target.clips.sort((a, b) => a.start - b.start);
      carryRiders(d.riders, d.orig, c);
    }
    emit('change');
    return;
  }
  if (d.committed) {
    if (d.mode === 'trim-l') carryRiders(d.riders, d.orig, d.clip);
    emit('change');
  }
}
content.addEventListener('pointerup', endDrag);
content.addEventListener('pointercancel', endDrag);

// ---- drag and drop from the library or from your computer ----
function rowAt(e) {
  const row = e.target.closest && e.target.closest('.tl-row[data-track]');
  return row ? state.tracks.find((t) => t.id === row.dataset.track) : null;
}
content.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  content.classList.add('drop');
});
content.addEventListener('dragleave', (e) => {
  if (!content.contains(e.relatedTarget)) content.classList.remove('drop');
});
content.addEventListener('drop', async (e) => {
  e.preventDefault();
  content.classList.remove('drop');
  if (state.exporting) return;
  const t = timeAt(e.clientX);
  const track = rowAt(e);
  const id = e.dataTransfer.getData('application/x-quickcut-media');
  if (id) {
    const m = state.media.get(id);
    if (m) addMedia(m, t, track);
    return;
  }
  if (e.dataTransfer.files.length) {
    const added = await importFiles(e.dataTransfer.files);
    let at = t;
    for (const m of added) {
      addMedia(m, at, track);
      at += m.duration;
    }
  }
});

// ctrl/cmd + wheel zooms
scroller.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  setZoom(state.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
}, { passive: false });

export function setZoom(z) {
  state.zoom = Math.min(400, Math.max(10, z));
  const slider = document.getElementById('zoom');
  if (slider) slider.value = state.zoom;
  buildTimeline();
}

export function addTrackAndRefresh(type) {
  commit();
  addTrack(type);
  emit('change');
}

on('change', buildTimeline);
on('edit', buildTimeline);
on('select', () => {
  for (const el of rowsEl.querySelectorAll('.clip')) el.classList.toggle('selected', el.dataset.clip === state.selectedId);
});
on('time', () => {
  placePlayhead();
  if (state.playing) followPlayhead();
});
window.addEventListener('resize', buildTimeline);
