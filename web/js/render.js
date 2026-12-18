// Drawing a frame of the project onto a canvas, plus geometry for hit-testing.
import { state, isActive } from './state.js';
import { elementFor, images, gifFrame } from './media.js';
import { effectFilter, transitionState, chromaKey, FILTERS_OK } from './fx.js';

export const FONTS = {
  sans: '"Barlow", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
  display: '"JetBrains Mono", ui-monospace, Consolas, monospace',
  serif: 'Georgia, "Times New Roman", serif',
  impact: 'Impact, "Arial Black", "Helvetica Neue", sans-serif',
  hand: '"Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive',
  mono: 'ui-monospace, Consolas, "Courier New", monospace',
};

// Frame shapes for photos and videos placed on top (story-style).
export const SHAPES = {
  rect: 'Plain',
  rounded: 'Rounded',
  circle: 'Circle',
  arch: 'Arch',
  heart: 'Heart',
  star: 'Star',
  flower: 'Flower',
};
const SQUARE_SHAPES = new Set(['circle', 'heart', 'star', 'flower']);

const measureCtx = document.createElement('canvas').getContext('2d');
const RAD = Math.PI / 180;

// Layout of a text clip in canvas pixels (unrotated box around its centre).
export function textLayout(c, W = state.width, H = state.height) {
  const size = Math.max(6, c.size * H);
  const font = `${c.bold ? 700 : 500} ${size}px ${FONTS[c.font] || FONTS.sans}`;
  measureCtx.font = font;
  const lines = String(c.text || ' ').split('\n');
  const lineH = size * 1.2;
  let w = 0;
  for (const l of lines) w = Math.max(w, measureCtx.measureText(l || ' ').width);
  const pad = c.bg ? size * 0.35 : size * 0.1;
  return { font, lines, lineH, size, pad, w: w + pad * 2, h: lines.length * lineH + pad * 2 };
}

// Box of a visual clip: centre, size and tilt, in canvas pixels.
export function clipBox(c, W = state.width, H = state.height) {
  if (c.kind === 'video' || c.kind === 'image') {
    let w = c.w * W, h = c.h * H;
    if (SQUARE_SHAPES.has(c.shape)) w = h = Math.min(w, h);
    return { cx: (c.x + c.w / 2) * W, cy: (c.y + c.h / 2) * H, w, h, rot: c.rot || 0 };
  }
  if (c.kind === 'text') {
    const L = textLayout(c, W, H);
    return { cx: c.x * W, cy: c.y * H, w: L.w, h: L.h, rot: c.rot || 0 };
  }
  if (c.kind === 'draw') {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of c.strokes) {
      const pad = (s.size * H) / 720 + (s.tool === 'arrow' ? 18 : 4);
      for (const [px, py] of s.pts) {
        const x = (px + c.ox) * W, y = (py + c.oy) * H;
        x0 = Math.min(x0, x - pad); y0 = Math.min(y0, y - pad);
        x1 = Math.max(x1, x + pad); y1 = Math.max(y1, y + pad);
      }
    }
    if (!isFinite(x0)) return null;
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, rot: 0 };
  }
  return null;
}

// Point (canvas px) in the clip's own unrotated coordinates, relative to its centre.
export function toLocal(b, x, y) {
  const a = -b.rot * RAD;
  const dx = x - b.cx, dy = y - b.cy;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}
export function fromLocal(b, x, y) {
  const a = b.rot * RAD;
  return { x: b.cx + x * Math.cos(a) - y * Math.sin(a), y: b.cy + x * Math.sin(a) + y * Math.cos(a) };
}

// Outline of a frame shape centred on 0,0.
export function shapePath(ctx, shape, w, h) {
  const hw = w / 2, hh = h / 2;
  ctx.beginPath();
  switch (shape) {
    case 'rounded': {
      const r = Math.min(w, h) * 0.12;
      if (ctx.roundRect) ctx.roundRect(-hw, -hh, w, h, r);
      else ctx.rect(-hw, -hh, w, h);
      break;
    }
    case 'circle':
      ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
      break;
    case 'arch':
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw, -hh + hw);
      ctx.arc(0, -hh + hw, hw, Math.PI, 0);
      ctx.lineTo(hw, hh);
      ctx.closePath();
      break;
    case 'heart': {
      const P = (x, y) => [x * w, y * h];
      ctx.moveTo(...P(0, 0.45));
      ctx.bezierCurveTo(...P(-0.12, 0.36), ...P(-0.5, 0.12), ...P(-0.5, -0.15));
      ctx.bezierCurveTo(...P(-0.5, -0.42), ...P(-0.18, -0.52), ...P(0, -0.28));
      ctx.bezierCurveTo(...P(0.18, -0.52), ...P(0.5, -0.42), ...P(0.5, -0.15));
      ctx.bezierCurveTo(...P(0.5, 0.12), ...P(0.12, 0.36), ...P(0, 0.45));
      ctx.closePath();
      break;
    }
    case 'star':
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.21 : 0.5;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = Math.cos(a) * r * w, y = Math.sin(a) * r * h + h * 0.04;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      break;
    case 'flower':
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        const r = 0.4 + 0.1 * Math.cos(6 * a);
        const x = Math.cos(a) * r * w, y = Math.sin(a) * r * h;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      break;
    default:
      ctx.rect(-hw, -hh, w, h);
  }
}

export function drawStroke(ctx, s, W, H, ox = 0, oy = 0) {
  const lw = Math.max(1, (s.size * H) / 720);
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const P = s.pts.map(([x, y]) => [(x + ox) * W, (y + oy) * H]);
  if (!P.length) return;
  ctx.beginPath();
  if (s.tool === 'pen') {
    if (P.length < 3) {
      ctx.arc(P[0][0], P[0][1], lw / 2, 0, Math.PI * 2);
      if (P.length === 2) { ctx.moveTo(P[0][0], P[0][1]); ctx.lineTo(P[1][0], P[1][1]); ctx.stroke(); }
      else ctx.fill();
      return;
    }
    ctx.moveTo(P[0][0], P[0][1]);
    for (let i = 1; i < P.length - 1; i++) {
      const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2;
      ctx.quadraticCurveTo(P[i][0], P[i][1], mx, my);
    }
    const last = P[P.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
    return;
  }
  const [a, b = a] = P;
  if (s.tool === 'arrow') {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const head = Math.min(len * 0.6, Math.max(16, lw * 3.5));
    const ex = b[0] - Math.cos(ang) * head * 0.6, ey = b[1] - Math.sin(ang) * head * 0.6;
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[0] - Math.cos(ang - 0.45) * head, b[1] - Math.sin(ang - 0.45) * head);
    ctx.lineTo(b[0] - Math.cos(ang + 0.45) * head, b[1] - Math.sin(ang + 0.45) * head);
    ctx.closePath();
    ctx.fill();
  } else if (s.tool === 'rect') {
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  } else if (s.tool === 'ellipse') {
    ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawText(ctx, c, W, H) {
  const L = textLayout(c, W, H);
  ctx.save();
  ctx.translate(c.x * W, c.y * H);
  ctx.rotate((c.rot || 0) * RAD);
  const x0 = -L.w / 2, y0 = -L.h / 2;
  if (c.bg) {
    ctx.fillStyle = c.bgColor || '#000000';
    roundRect(ctx, x0, y0, L.w, L.h, L.size * 0.12);
    ctx.fill();
  }
  ctx.font = L.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c.color;
  if (!c.bg) {
    // soft outline keeps plain text readable on busy video
    ctx.lineWidth = Math.max(2, L.size * 0.08);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineJoin = 'round';
  }
  L.lines.forEach((line, i) => {
    const y = y0 + L.pad + L.lineH * (i + 0.5);
    if (!c.bg) ctx.strokeText(line, 0, y);
    ctx.fillText(line, 0, y);
  });
  ctx.restore();
}

// Photos and videos: drawn inside their frame shape, tilted, with optional border and shadow.
function drawMedia(ctx, c, src, sw, sh, W, H, extraFilter = '') {
  const b = clipBox(c, W, H);
  if (c.key && c.key.on) {
    const keyed = chromaKey(src, sw, sh, c.key);
    if (keyed) { src = keyed; sw = keyed.width; sh = keyed.height; }
  }
  const filter = FILTERS_OK ? [c.fx && c.fx !== 'none' ? effectFilter(c.fx, c.fxAmount ?? 1, H, c.fxc) : '', extraFilter].join(' ').trim() : '';
  const shape = c.shape || 'rect';
  ctx.save();
  ctx.translate(b.cx, b.cy);
  ctx.rotate(b.rot * RAD);
  if (c.shadow && !(c.key && c.key.on)) {
    // Draw only the shadow: the shape itself is drawn far off-canvas and its shadow is shifted back.
    // (Shadow size and offset ignore the current transform, so they are set in canvas pixels.)
    const far = 4 * (W + H);
    const M = ctx.getTransform();
    const sc = Math.hypot(M.a, M.b) || 1;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = H * 0.035 * sc;
    ctx.shadowOffsetX = far;
    ctx.shadowOffsetY = H * 0.01 * sc;
    ctx.setTransform(new DOMMatrix([1, 0, 0, 1, -far, 0]).multiply(M));
    shapePath(ctx, shape, b.w, b.h);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  if (shape !== 'rect') {
    shapePath(ctx, shape, b.w, b.h);
    ctx.clip();
  }
  if (filter) ctx.filter = filter;
  if (SQUARE_SHAPES.has(shape)) {
    const s = Math.min(sw, sh);
    ctx.drawImage(src, (sw - s) / 2, (sh - s) / 2, s, s, -b.w / 2, -b.h / 2, b.w, b.h);
  } else {
    ctx.drawImage(src, -b.w / 2, -b.h / 2, b.w, b.h);
  }
  if (filter) ctx.filter = 'none';
  // custom vignette: darken towards the edges of the picture
  const vig = c.fx === 'custom' && c.fxc ? c.fxc.vig || 0 : 0;
  if (vig > 0) {
    const R = Math.hypot(b.w, b.h) / 2;
    const grad = ctx.createRadialGradient(0, 0, R * 0.35, 0, 0, R);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${(vig / 100) * 0.9})`);
    ctx.fillStyle = grad;
    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
  }
  ctx.restore();
  if (c.border > 0) {
    ctx.lineWidth = c.border * H;
    ctx.strokeStyle = c.borderColor || '#ffffff';
    ctx.lineJoin = 'round';
    shapePath(ctx, shape, b.w, b.h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawClip(ctx, c, t, W, H) {
  const tr = transitionState(c, t, W, H);
  ctx.save();
  ctx.globalAlpha = (c.opacity ?? 1) * (tr ? tr.alpha : 1);
  let blur = '';
  if (tr) {
    const b = clipBox(c, W, H) || { cx: W / 2, cy: H / 2, w: W, h: H };
    if (tr.wipe < 1) {
      const R = Math.hypot(b.w, b.h) / 2;
      ctx.beginPath();
      ctx.rect(b.cx - R, b.cy - R, 2 * R * tr.wipe, 2 * R);
      ctx.clip();
    }
    ctx.translate(b.cx + tr.dx, b.cy + tr.dy);
    ctx.rotate(tr.rot * RAD);
    ctx.scale(tr.scale, tr.scale);
    ctx.translate(-b.cx, -b.cy);
    if (tr.blur > 0.5 && FILTERS_OK) blur = `blur(${tr.blur.toFixed(1)}px)`;
  }
  if (c.kind === 'video') {
    const e = elementFor(c);
    if (e && e.el.readyState >= 2) drawMedia(ctx, c, e.el, e.el.videoWidth, e.el.videoHeight, W, H, blur);
  } else if (c.kind === 'image') {
    const frame = gifFrame(c.mediaId, t - c.start);
    const img = frame || images.get(c.mediaId);
    if (img) drawMedia(ctx, c, img, img.width || img.naturalWidth, img.height || img.naturalHeight, W, H, blur);
  } else {
    if (blur) ctx.filter = blur;
    if (c.kind === 'text') drawText(ctx, c, W, H);
    else if (c.kind === 'draw') for (const s of c.strokes) drawStroke(ctx, s, W, H, c.ox, c.oy);
  }
  ctx.restore();
}

// Visual clips at time t, bottom layer first.
export function visibleClips(t) {
  const out = [];
  const vts = state.tracks.filter((tr) => tr.type === 'video' && !tr.hidden).reverse();
  for (const tr of vts) for (const c of tr.clips) if (isActive(c, t)) out.push(c);
  return out;
}

export function renderFrame(ctx, t) {
  const W = state.width, H = state.height;
  ctx.globalAlpha = 1;
  ctx.fillStyle = state.bg;
  ctx.fillRect(0, 0, W, H);
  for (const c of visibleClips(t)) drawClip(ctx, c, t, W, H);
}
