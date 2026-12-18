// The preview: draws frames, lets you move, resize and tilt things (story-style), and draw on the video.
import { state, emit, on, commit, selectedClip, isActive, trackOf } from './state.js';
import { renderFrame, clipBox, toLocal, fromLocal, drawStroke, visibleClips } from './render.js';
import { drawTarget, select } from './actions.js';
import { zoneRects, hits, SAFE_ZONES } from './safezone.js';

const stage = document.getElementById('stage');
const overlay = document.getElementById('overlay');
const wrap = document.getElementById('stage-wrap');
const sctx = stage.getContext('2d');
const octx = overlay.getContext('2d');

let draft = null; // stroke being drawn
let guides = { x: false, y: false, rot: false };
let drag = null;

export function sizeStage() {
  for (const c of [stage, overlay]) {
    c.width = state.width;
    c.height = state.height;
  }
  const box = wrap.parentElement.getBoundingClientRect();
  const s = Math.min((box.width - 24) / state.width, (box.height - 24) / state.height);
  wrap.style.width = `${Math.max(50, state.width * s)}px`;
  wrap.style.height = `${Math.max(50, state.height * s)}px`;
}

function cssScale() {
  return state.width / overlay.getBoundingClientRect().width;
}
function toCanvas(e) {
  const r = overlay.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * state.width, y: ((e.clientY - r.top) / r.height) * state.height };
}

export function draw(t = state.time) {
  renderFrame(sctx, t);
  drawOverlay();
}

function canTransform(c) {
  return c && (c.kind === 'video' || c.kind === 'image' || c.kind === 'text');
}
function shownNow(c) {
  return c && c.kind !== 'audio' && isActive(c, state.time) && !trackOf(c).hidden;
}

// Handle positions in canvas pixels: 4 corners + the tilt knob above the top edge.
function handles(c) {
  const b = clipBox(c);
  const k = cssScale();
  const hw = b.w / 2, hh = b.h / 2;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => fromLocal(b, x, y));
  const rotKnob = fromLocal(b, 0, -hh - 30 * k);
  const top = fromLocal(b, 0, -hh);
  return { b, corners, rotKnob, top };
}

function drawOverlay() {
  const W = state.width, H = state.height;
  octx.clearRect(0, 0, W, H);
  if (state.exporting) return;
  const k = cssScale();
  if (guides.x || guides.y) {
    octx.strokeStyle = '#ff5c8a';
    octx.lineWidth = k;
    octx.beginPath();
    if (guides.x) { octx.moveTo(W / 2, 0); octx.lineTo(W / 2, H); }
    if (guides.y) { octx.moveTo(0, H / 2); octx.lineTo(W, H / 2); }
    octx.stroke();
  }
  const c = selectedClip();
  if (state.safeZone !== 'off') drawZones(k, shownNow(c) && c.kind !== 'audio' ? clipBox(c) : null);
  if (shownNow(c)) {
    const { b, corners, rotKnob, top } = handles(c);
    octx.save();
    octx.translate(b.cx, b.cy);
    octx.rotate((b.rot * Math.PI) / 180);
    octx.strokeStyle = '#7dffbf';
    octx.lineWidth = 1.5 * k;
    octx.setLineDash(c.kind === 'draw' ? [6 * k, 4 * k] : []);
    octx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    octx.restore();
    octx.setLineDash([]);
    if (canTransform(c)) {
      const hs = 11 * k;
      octx.fillStyle = '#071a14';
      octx.strokeStyle = '#7dffbf';
      octx.lineWidth = 2 * k;
      for (const p of corners) {
        octx.fillRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
        octx.strokeRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
      }
      octx.beginPath();
      octx.moveTo(top.x, top.y);
      octx.lineTo(rotKnob.x, rotKnob.y);
      octx.stroke();
      octx.beginPath();
      octx.arc(rotKnob.x, rotKnob.y, 7 * k, 0, Math.PI * 2);
      octx.fillStyle = guides.rot ? '#ff5c8a' : '#7dffbf';
      octx.fill();
    }
  }
  if (draft) drawStroke(octx, draft, W, H);
}

// Shade the areas the app's own buttons will cover. Zones the selected thing touches get darker.
function drawZones(k, box) {
  const W = state.width, H = state.height;
  const bb = box && { x: box.cx - box.w / 2, y: box.cy - box.h / 2, w: box.w, h: box.h };
  octx.save();
  octx.setLineDash([6 * k, 5 * k]);
  octx.lineWidth = 1.2 * k;
  octx.strokeStyle = 'rgba(255,92,138,.85)';
  for (const r of zoneRects(state.safeZone, W, H)) {
    octx.fillStyle = bb && hits(r, bb) ? 'rgba(255,92,138,.32)' : 'rgba(255,92,138,.12)';
    octx.fillRect(...r);
    octx.strokeRect(...r);
  }
  octx.setLineDash([]);
  octx.fillStyle = 'rgba(255,220,230,.9)';
  octx.font = `${11 * k}px "JetBrains Mono", monospace`;
  octx.fillText(`${SAFE_ZONES[state.safeZone].name.toUpperCase()} BUTTONS`, 8 * k, 16 * k);
  octx.restore();
}

function hitTest(p) {
  const clips = visibleClips(state.time).reverse(); // top first
  for (const c of clips) {
    const b = clipBox(c);
    if (!b) continue;
    const l = toLocal(b, p.x, p.y);
    if (Math.abs(l.x) <= b.w / 2 && Math.abs(l.y) <= b.h / 2) return c;
  }
  return null;
}

// Which handle (if any) is under the pointer?
function handleAt(c, p) {
  if (!shownNow(c) || !canTransform(c)) return null;
  const h = handles(c);
  const r = (matchMedia('(pointer: coarse)').matches ? 26 : 13) * cssScale(); // bigger handles for fingers
  if (Math.hypot(p.x - h.rotKnob.x, p.y - h.rotKnob.y) < r) return 'rotate';
  if (h.corners.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < r)) return 'scale';
  return null;
}

overlay.addEventListener('pointerdown', (e) => {
  if (state.exporting || e.button !== 0) return;
  overlay.setPointerCapture(e.pointerId);
  const p = toCanvas(e);
  const W = state.width, H = state.height;

  if (state.tool !== 'select') {
    const n = [p.x / W, p.y / H];
    draft = { tool: state.tool, color: state.draw.color, size: state.draw.size, pts: state.tool === 'pen' ? [n] : [n, n] };
    drawOverlay();
    return;
  }

  const sel = selectedClip();
  const mode = handleAt(sel, p);
  if (mode) {
    drag = { mode, clip: sel, start: p, orig: JSON.parse(JSON.stringify(sel)), b: clipBox(sel), committed: false };
    return;
  }
  const hit = hitTest(p);
  select(hit ? hit.id : null);
  emit('frame');
  if (hit) drag = { mode: 'move', clip: hit, start: p, orig: JSON.parse(JSON.stringify(hit)), b: clipBox(hit), committed: false };
});

overlay.addEventListener('pointermove', (e) => {
  const p = toCanvas(e);
  const W = state.width, H = state.height;
  if (draft) {
    const n = [p.x / W, p.y / H];
    if (draft.tool === 'pen') {
      const last = draft.pts[draft.pts.length - 1];
      if (Math.hypot((n[0] - last[0]) * W, (n[1] - last[1]) * H) > 2) draft.pts.push(n);
    } else {
      draft.pts[1] = n;
    }
    drawOverlay();
    return;
  }
  if (!drag) {
    if (state.tool === 'select') {
      const m = handleAt(selectedClip(), p);
      overlay.style.cursor = m === 'rotate' ? 'grab' : m === 'scale' ? 'nwse-resize' : hitTest(p) ? 'move' : 'default';
    }
    return;
  }
  const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
  if (!drag.committed) {
    if (Math.hypot(dx, dy) < 3 * cssScale()) return;
    commit();
    drag.committed = true;
  }
  const c = drag.clip, o = drag.orig, b = drag.b;

  if (drag.mode === 'move') {
    // snap the centre to the middle of the frame
    let cx = b.cx + dx, cy = b.cy + dy;
    const snap = 10 * cssScale();
    guides.x = Math.abs(cx - W / 2) < snap;
    guides.y = Math.abs(cy - H / 2) < snap;
    if (guides.x) cx = W / 2;
    if (guides.y) cy = H / 2;
    const mx = (cx - b.cx) / W, my = (cy - b.cy) / H;
    if (c.kind === 'draw') { c.ox = o.ox + mx; c.oy = o.oy + my; }
    else { c.x = o.x + mx; c.y = o.y + my; }
  } else if (drag.mode === 'scale') {
    // pinch-like: scale around the centre by how far the pointer moved from it
    const d0 = Math.hypot(drag.start.x - b.cx, drag.start.y - b.cy);
    const d1 = Math.hypot(p.x - b.cx, p.y - b.cy);
    const s = Math.max(0.05, d1 / Math.max(1, d0));
    if (c.kind === 'text') {
      c.size = Math.min(0.6, Math.max(0.015, o.size * s));
    } else {
      c.w = o.w * s;
      c.h = o.h * s;
      c.x = o.x + o.w / 2 - c.w / 2;
      c.y = o.y + o.h / 2 - c.h / 2;
    }
  } else if (drag.mode === 'rotate') {
    const a0 = Math.atan2(drag.start.y - b.cy, drag.start.x - b.cx);
    const a1 = Math.atan2(p.y - b.cy, p.x - b.cx);
    let deg = (o.rot || 0) + ((a1 - a0) * 180) / Math.PI;
    deg = ((deg % 360) + 540) % 360 - 180; // keep within -180..180
    const near = Math.round(deg / 90) * 90;
    guides.rot = Math.abs(deg - near) < 4;
    if (guides.rot) deg = near;
    c.rot = Math.round(deg);
  }
  emit('frame');
  emit('live'); // let the side panel follow along
});

function endPointer() {
  if (draft) {
    const s = draft;
    draft = null;
    const moved = s.tool === 'pen' ? s.pts.length > 0 : Math.hypot(s.pts[1][0] - s.pts[0][0], s.pts[1][1] - s.pts[0][1]) > 0.005;
    if (moved) {
      commit();
      const target = drawTarget(true);
      s.pts = s.pts.map(([x, y]) => [x - target.ox, y - target.oy]);
      target.strokes.push(s);
      state.selectedId = target.id;
      emit('change');
    } else {
      drawOverlay();
    }
    return;
  }
  if (drag) {
    const changed = drag.committed;
    drag = null;
    guides = { x: false, y: false, rot: false };
    if (changed) emit('change');
    else drawOverlay();
  }
}
overlay.addEventListener('pointerup', endPointer);
overlay.addEventListener('pointercancel', endPointer);

on('resize', () => { sizeStage(); emit('frame'); });
window.addEventListener('resize', () => { sizeStage(); emit('frame'); });
