// Left column (import, files, file info), right column (settings), and the drawing tools.
import { state, on, emit, commit, selectedClip, fmtTime, ASPECTS, toast, uid } from './state.js';
import { addMedia, addText, changeAspect, zoomOf, setZoom, TEXT_PRESETS } from './actions.js';
import { importFiles } from './media.js';
import { FONTS, SHAPES, shapePath } from './render.js';
import { ICONS } from './icons.js';
import { EFFECTS, TRANSITIONS, FILTERS_OK, greenScreenOk, CUSTOM_DEFAULT, CUSTOM_SLIDERS, savedLooks } from './fx.js';
import { FONT_LABELS, pickFonts } from './fonts.js';
import { growAll } from './flora.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// ---------------- your files ----------------
const lib = $('#library');
const fileInput = $('#file-input');
const KIND = { video: 'Video', image: 'Photo', audio: 'Audio' };

export function buildLibrary() {
  lib.textContent = '';
  if (!state.media.size) {
    lib.appendChild(el('p', 'muted small', 'Nothing here yet.'));
    return;
  }
  for (const m of state.media.values()) {
    const item = el('div', `media-item kind-${m.kind}${state.libSel === m.id ? ' active' : ''}`);
    item.draggable = true;
    item.title = 'Drag onto the timeline, or press +';
    const th = el('div', 'thumb');
    if (m.thumb) th.style.backgroundImage = `url("${m.thumb}")`;
    else th.innerHTML = m.kind === 'audio' ? ICONS.music : ICONS.film;
    const info = el('div', 'info');
    info.append(
      el('div', 'name', m.name),
      el('div', 'meta', m.kind === 'image' ? (m.animated ? 'GIF' : 'Photo') : `${KIND[m.kind]} · ${fmtTime(m.duration, false)}`)
    );
    const add = el('button', 'icon-btn add');
    add.title = 'Add to timeline';
    add.setAttribute('aria-label', `Add ${m.name} to timeline`);
    add.innerHTML = ICONS.plus;
    add.addEventListener('click', (e) => { e.stopPropagation(); addMedia(m); });
    item.append(th, info, add);
    item.addEventListener('click', () => {
      state.libSel = m.id;
      lib.querySelectorAll('.media-item').forEach((x) => x.classList.toggle('active', x === item));
      buildMeta();
    });
    item.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-quickcut-media', m.id);
      e.dataTransfer.effectAllowed = 'copy';
    });
    lib.appendChild(item);
  }
}

// ---------------- file info ----------------
const meta = $('#meta');
function fmtBytes(n) {
  if (!n) return '–';
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
}
export function buildMeta() {
  meta.textContent = '';
  const c = selectedClip();
  const m = (c && c.mediaId && state.media.get(c.mediaId)) || (!c && state.media.get(state.libSel));
  const rows = [];
  if (m) {
    rows.push(['Name', m.name], ['Type', m.kind === 'image' ? (m.animated ? 'GIF' : 'Photo') : KIND[m.kind]]);
    if (m.kind !== 'image' || m.animated) rows.push(['Length', fmtTime(m.duration)]);
    if (m.w) rows.push(['Size', `${m.w} × ${m.h}`]);
    rows.push(['File', `${m.format || '–'} · ${fmtBytes(m.size)}`]);
  } else if (c) {
    rows.push(['Type', { text: 'Text', draw: 'Drawing' }[c.kind] || c.kind]);
  }
  if (c) rows.push(['Shows', `${fmtTime(c.start)} – ${fmtTime(c.start + c.dur)}`]);
  if (!rows.length) {
    meta.appendChild(el('p', 'muted small', 'Pick a file to see its details.'));
    return;
  }
  for (const [k, v] of rows) meta.append(el('dt', '', k), el('dd', '', v));
}

// ---------------- importing ----------------
async function importAndAdd(files) {
  const hadClips = state.tracks.some((t) => t.clips.length);
  const added = await importFiles(files);
  if (added.length) state.libSel = added[added.length - 1].id;
  // first import into an empty project: put things straight on the timeline
  if (!hadClips && added.length) {
    let at = 0;
    for (const m of added) {
      addMedia(m, m.kind === 'video' ? at : 0);
      if (m.kind === 'video') at += m.duration;
    }
  }
  buildMeta();
}
$('#import-btn').addEventListener('click', () => fileInput.click());
$('#empty-import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  await importAndAdd([...fileInput.files]);
  fileInput.value = '';
});
// drop files anywhere outside the timeline
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  if (e.target.closest && e.target.closest('#tl-content')) return;
  e.preventDefault();
  if (state.exporting) return;
  if (e.dataTransfer.files.length) importAndAdd([...e.dataTransfer.files]);
});
$('#add-text').addEventListener('click', () => addText('title'));

// ---------------- drawing tools ----------------
const COLORS = ['#ff3b30', '#ff5c8a', '#ffd60a', '#34c759', '#ffffff', '#000000'];
const toolBtns = document.querySelectorAll('[data-tool]');
export function setTool(tool) {
  state.tool = tool;
  toolBtns.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  $('#overlay').style.cursor = tool === 'select' ? 'default' : 'crosshair';
  $('#draw-opts').hidden = tool === 'select';
}
toolBtns.forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
const swatches = $('#swatches');
for (const c of COLORS) {
  const s = el('button', 'swatch');
  s.style.background = c;
  s.title = c;
  s.setAttribute('aria-label', `Colour ${c}`);
  s.addEventListener('click', () => {
    state.draw.color = c;
    $('#draw-color').value = c;
    swatches.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('active', x === s));
  });
  if (c === state.draw.color) s.classList.add('active');
  swatches.appendChild(s);
}
$('#draw-color').addEventListener('input', (e) => {
  state.draw.color = e.target.value;
  swatches.querySelectorAll('.swatch').forEach((x) => x.classList.remove('active'));
});
$('#draw-size').addEventListener('input', (e) => (state.draw.size = +e.target.value));

// ---------------- right column ----------------
const side = $('#side');
let pending = false; // take one undo snapshot per field edit
let shapesOpen = false;

function bind(input, apply, evt = 'input') {
  input.addEventListener('focus', () => (pending = true));
  input.addEventListener('pointerdown', () => (pending = true));
  input.addEventListener(evt, () => {
    if (pending) { commit(); pending = false; }
    apply(input.type === 'checkbox' ? input.checked : input.value);
    emit('edit');
  });
  return input;
}
function cell(title, cls = '') {
  const s = el('section', `cell side-cell ${cls}`);
  const h = el('h2', 'cell-h');
  h.innerHTML = '<svg class="bloom"><use href="#bloom"/></svg>';
  h.append(title);
  h.insertAdjacentHTML('beforeend', '<svg class="flourish" preserveAspectRatio="xMaxYMid meet"><use href="#flourish"/></svg>');
  s.appendChild(h);
  side.appendChild(s);
  return s;
}
function range(min, max, step, value) {
  const r = el('input');
  Object.assign(r, { type: 'range', min, max, step });
  r.value = value;
  return r;
}
function tile(parent, label, value, fmt, min, max, step, apply, disabled) {
  const t = el('div', `tile${disabled ? ' off' : ''}`);
  const out = el('output', '', disabled ? '–' : fmt(value));
  const r = range(min, max, step, disabled ? min : value);
  r.disabled = disabled;
  r.setAttribute('aria-label', label);
  if (!disabled) bind(r, (v) => { apply(+v); out.textContent = fmt(+v); });
  t.append(el('span', 'tile-label', label), out, r);
  parent.appendChild(t);
  return t;
}
function chipRow(parent, items, current, onPick) {
  const row = el('div', 'chips');
  for (const [value, label] of items) {
    const b = el('button', `chip${value === current ? ' active' : ''}`, label);
    b.addEventListener('click', () => onPick(value));
    row.appendChild(b);
  }
  parent.appendChild(row);
  return row;
}
function labeled(parent, label, input) {
  const l = el('label', 'row');
  l.append(el('span', '', label), input);
  parent.appendChild(l);
  return input;
}
function colorInput(value) {
  const i = el('input');
  i.type = 'color';
  i.value = value;
  return i;
}
function checkbox(value) {
  const i = el('input');
  i.type = 'checkbox';
  i.checked = !!value;
  return i;
}
function selectOf(options, value, disabled) {
  const sel = el('select', 'select');
  for (const [k, label] of Object.entries(options)) {
    const o = el('option', '', label);
    o.value = k;
    sel.appendChild(o);
  }
  sel.value = value;
  sel.disabled = !!disabled;
  return sel;
}
function rangeRow(parent, label, value, min, max, step, fmt, apply, disabled) {
  const l = el('label', 'row range-row');
  const out = el('output', '', fmt(value));
  const r = range(min, max, step, value);
  r.disabled = !!disabled;
  if (!disabled) bind(r, (v) => { apply(+v); out.textContent = fmt(+v); });
  l.append(el('span', '', label), r, out);
  parent.appendChild(l);
  return r;
}
const pct = (v) => `${Math.round(v * 100)}%`;

function shapeIcon(shape) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.translate(32, 32);
  const sq = ['circle', 'heart', 'star', 'flower'].includes(shape);
  shapePath(x, shape, sq ? 44 : 50, sq ? 44 : 36);
  x.fillStyle = '#ff5c8a';
  x.fill();
  return cv;
}

const ASPECT_NAMES = { '16:9': 'Wide · YouTube', '9:16': 'Tall · Reels, Stories', '1:1': 'Square', '4:5': 'Portrait post' };

export function buildSide() {
  const scroll = side.scrollTop;
  side.textContent = '';
  const c = selectedClip();
  const isMedia = c && (c.kind === 'video' || c.kind === 'image');
  const canTransform = isMedia || (c && c.kind === 'text');

  // 1. Video shape (aspect ratio)
  const a = cell('Video shape');
  const sel = el('select', 'select');
  sel.setAttribute('aria-label', 'Video shape');
  for (const k of Object.keys(ASPECTS)) {
    const o = el('option', '', `${k}  ${ASPECT_NAMES[k]}`);
    o.value = k;
    sel.appendChild(o);
  }
  sel.value = state.aspect;
  sel.addEventListener('change', () => { commit(); changeAspect(sel.value); emit('change'); });
  a.appendChild(sel);
  labeled(a, 'Background', bind(colorInput(state.bg), (v) => (state.bg = v)));

  // 2. Add shapes (frame for photos/videos on top)
  const s = cell('Add shapes', isMedia ? '' : 'off');
  const drop = el('button', 'select drop-btn', isMedia ? SHAPES[c.shape || 'rect'] : 'Pick a photo or video');
  drop.disabled = !isMedia;
  drop.setAttribute('aria-expanded', String(shapesOpen && isMedia));
  drop.addEventListener('click', () => { shapesOpen = !shapesOpen; buildSide(); });
  s.appendChild(drop);
  if (isMedia && shapesOpen) {
    const grid = el('div', 'shape-grid');
    for (const [k, label] of Object.entries(SHAPES)) {
      const b = el('button', `shape${(c.shape || 'rect') === k ? ' active' : ''}`);
      b.title = label;
      b.append(shapeIcon(k), el('span', '', label));
      b.addEventListener('click', () => { commit(); c.shape = k; emit('change'); });
      grid.appendChild(b);
    }
    s.appendChild(grid);
    chipRow(s, [[0, 'No border'], [0.006, 'Thin'], [0.015, 'Thick']], c.border || 0, (v) => {
      commit(); c.border = v; emit('change');
    });
    const row = el('div', 'pair');
    labeled(row, 'Border colour', bind(colorInput(c.borderColor || '#ffffff'), (v) => (c.borderColor = v)));
    labeled(row, 'Shadow', bind(checkbox(c.shadow), (v) => (c.shadow = v), 'change'));
    s.appendChild(row);
  }

  // 3. Zoom / Tilt / Opacity tiles
  const t = el('div', 'tiles');
  side.appendChild(t);
  const off = !canTransform;
  tile(t, 'Zoom', off ? 1 : zoomOf(c), (v) => `${Math.round(v * 100)}%`, 0.1, 3, 0.01, (v) => setZoom(c, v), off);
  tile(t, 'Tilt', off ? 0 : c.rot || 0, (v) => `${Math.round(v)}°`, -180, 180, 1, (v) => (c.rot = v), off);
  const noLook = !c || c.kind === 'audio';
  tile(t, 'Opacity', noLook ? 1 : c.opacity ?? 1, (v) => `${Math.round(v * 100)}%`, 0, 1, 0.01, (v) => (c.opacity = v), noLook);
  const hasSound = c && (c.kind === 'video' || c.kind === 'audio');
  tile(t, 'Volume', hasSound ? c.volume ?? 1 : 1, (v) => `${Math.round(v * 100)}%`, 0, 2, 0.01, (v) => (c.volume = v), !hasSound);

  // 4. Effects (photos and videos)
  const fxCell = cell('Effects', isMedia ? '' : 'off');
  const fxOff = !isMedia || !FILTERS_OK;
  const fxSel = selectOf(EFFECTS, isMedia ? c.fx || 'none' : 'none', fxOff);
  for (const look of savedLooks) {
    const o = el('option', '', `★ ${look.name}`);
    o.value = `look:${look.id}`;
    fxSel.appendChild(o);
  }
  fxSel.setAttribute('aria-label', 'Effect');
  if (!fxOff) {
    fxSel.addEventListener('change', () => {
      commit();
      const v = fxSel.value;
      if (v.startsWith('look:')) {
        const look = savedLooks.find((l) => `look:${l.id}` === v);
        c.fx = 'custom';
        c.fxc = { ...look.values };
      } else {
        c.fx = v;
        if (v === 'custom' && !c.fxc) c.fxc = { ...CUSTOM_DEFAULT };
      }
      emit('change');
    });
  }
  fxCell.appendChild(fxSel);
  if (isMedia && c.fx === 'custom') {
    const v = (c.fxc ||= { ...CUSTOM_DEFAULT });
    for (const [k, name, min, max] of CUSTOM_SLIDERS) {
      rangeRow(fxCell, name, v[k] ?? 0, min, max, 1, (x) => `${x > 0 && min < 0 ? '+' : ''}${Math.round(x)}`, (x) => (v[k] = x), fxOff);
    }
    const saveRow = el('form', 'cp-form');
    const nm = el('input');
    nm.type = 'text';
    nm.placeholder = 'Name this look';
    nm.maxLength = 30;
    nm.setAttribute('aria-label', 'Look name');
    const sb = el('button', 'btn', 'Save look');
    sb.type = 'submit';
    saveRow.append(nm, sb);
    saveRow.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nm.value.trim() || `Look ${savedLooks.length + 1}`;
      savedLooks.push({ id: uid('look'), name, values: { ...v } });
      toast(`Saved "${name}". Pick it from the list on any photo or video.`);
      buildSide();
    });
    fxCell.appendChild(saveRow);
    const reset = el('button', 'btn small-btn', 'Reset');
    reset.addEventListener('click', () => { commit(); c.fxc = { ...CUSTOM_DEFAULT }; emit('change'); });
    const resetRow = el('div', 'pair');
    resetRow.appendChild(reset);
    fxCell.appendChild(resetRow);
  } else {
    rangeRow(fxCell, 'Strength', isMedia ? c.fxAmount ?? 1 : 1, 0, 1, 0.01, pct, (v) => (c.fxAmount = v), fxOff);
  }
  if (isMedia && !FILTERS_OK) fxCell.appendChild(el('p', 'note', 'Effects need Chrome, Edge or Firefox.'));

  // 5. Transitions (anything you can see)
  const visual = c && c.kind !== 'audio';
  const trCell = cell('Transitions', visual ? '' : 'off');
  const tin = selectOf(TRANSITIONS, visual ? c.tin || 'none' : 'none', !visual);
  const tout = selectOf(TRANSITIONS, visual ? c.tout || 'none' : 'none', !visual);
  if (visual) {
    bind(tin, (v) => (c.tin = v), 'change');
    bind(tout, (v) => (c.tout = v), 'change');
  }
  labeled(trCell, 'In', tin);
  labeled(trCell, 'Out', tout);
  rangeRow(trCell, 'Length', visual ? c.tlen ?? 0.5 : 0.5, 0.2, 2, 0.1, (v) => `${(+v).toFixed(1)}s`, (v) => (c.tlen = v), !visual);

  // 6. Green screen (photos and videos)
  const gs = cell('Green screen', isMedia ? '' : 'off');
  const glOk = isMedia && greenScreenOk();
  const key = () => (c.key ||= { on: false, color: '#00ff00', sim: 0.12, soft: 0.08 });
  const k = isMedia && c.key ? c.key : { on: false, color: '#00ff00', sim: 0.12, soft: 0.08 };
  const onBox = checkbox(k.on);
  onBox.disabled = !glOk;
  if (glOk) bind(onBox, (v) => { key().on = v; }, 'change');
  labeled(gs, 'Remove background colour', onBox);
  if (glOk) {
    const row = el('div', 'pair');
    const ci = colorInput(k.color);
    bind(ci, (v) => { key().color = v; key().on = true; onBox.checked = true; });
    labeled(row, 'Colour', ci);
    const chips = el('div', 'chips tight');
    for (const [name, hex] of [['Green', '#00ff00'], ['Blue', '#0047ff']]) {
      const b = el('button', 'chip', name);
      b.addEventListener('click', () => { commit(); Object.assign(key(), { color: hex, on: true }); emit('change'); });
      chips.appendChild(b);
    }
    row.appendChild(chips);
    gs.appendChild(row);
    rangeRow(gs, 'Strength', k.sim, 0.02, 0.4, 0.005, (v) => `${Math.round((v / 0.4) * 100)}%`, (v) => { key().sim = v; });
    rangeRow(gs, 'Edges', k.soft, 0, 0.25, 0.005, (v) => `${Math.round((v / 0.25) * 100)}%`, (v) => { key().soft = v; });
  } else if (isMedia) {
    gs.appendChild(el('p', 'note', "This browser can't do green screen."));
  }

  // 7. Pin: what an overlay does when the clip under it moves or gets trimmed
  if (visual) {
    const vts = state.tracks.filter((t) => t.type === 'video');
    const tr = vts.find((t) => t.clips.includes(c));
    if (tr && tr !== vts[vts.length - 1]) {
      const pc = cell('Pin');
      chipRow(pc, [['clip', 'Stick to clip'], ['time', 'Stick to time']], c.pin ?? 'clip', (v) => {
        commit(); c.pin = v; emit('change');
      });
      pc.appendChild(el('p', 'note', (c.pin ?? 'clip') === 'clip'
        ? 'Moves along when you move or trim the start of the clip below it.'
        : 'Stays at the same time, whatever happens below it.'));
    }
  }

  // 8. Things only some clips have
  if (c && c.kind === 'text') {
    const x = cell('Text');
    const ta = el('textarea');
    ta.rows = 2;
    ta.value = c.text;
    ta.setAttribute('aria-label', 'Text');
    x.appendChild(bind(ta, (v) => (c.text = v)));
    chipRow(x, [['title', 'Title'], ['subtitle', 'Caption'], ['label', 'Callout']], null, (k) => {
      commit();
      const { text, y, ...look } = TEXT_PRESETS[k];
      Object.assign(c, look);
      emit('change');
    });
    const font = el('select', 'select');
    for (const [k, label] of Object.entries(FONT_LABELS)) {
      const o = el('option', '', label);
      o.value = k;
      o.style.fontFamily = FONTS[k];
      font.appendChild(o);
    }
    font.value = c.font;
    labeled(x, 'Font', bind(font, (v) => (c.font = v), 'change'));
    const addFont = el('button', 'btn add-font', '+ Add your own font');
    addFont.title = 'Use a .ttf, .otf or .woff file from your computer';
    addFont.addEventListener('click', async () => {
      const keys = await pickFonts();
      if (keys.length) { commit(); c.font = keys[0]; emit('change'); }
    });
    x.appendChild(addFont);
    const row = el('div', 'pair');
    labeled(row, 'Colour', bind(colorInput(c.color), (v) => (c.color = v)));
    labeled(row, 'Bold', bind(checkbox(c.bold), (v) => (c.bold = v), 'change'));
    labeled(row, 'Box', bind(checkbox(c.bg), (v) => (c.bg = v), 'change'));
    labeled(row, 'Box colour', bind(colorInput(c.bgColor || '#000000'), (v) => (c.bgColor = v)));
    x.appendChild(row);
  }
  if (c && c.kind === 'draw') {
    const x = cell('Drawing');
    x.appendChild(el('p', 'muted small', `${c.strokes.length} mark${c.strokes.length === 1 ? '' : 's'}. New marks join this drawing while it's picked.`));
    const row = el('div', 'pair');
    const undoMark = el('button', 'btn', 'Remove last');
    undoMark.addEventListener('click', () => { if (!c.strokes.length) return; commit(); c.strokes.pop(); emit('change'); });
    const clear = el('button', 'btn', 'Clear');
    clear.addEventListener('click', () => { commit(); c.strokes = []; emit('change'); });
    row.append(undoMark, clear);
    x.appendChild(row);
  }
  if (!c) {
    const hint = el('div', 'side-hint');
    hint.appendChild(el('p', '', 'Pick something on the timeline or the video to change it.'));
    side.appendChild(hint);
  }
  // fills whatever room is left at the bottom of the column
  const garden = el('div', 'cell side-garden');
  garden.innerHTML = '<div class="flora bouquet" data-flora="bouquet"></div>';
  side.appendChild(garden);
  requestAnimationFrame(() => growAll(side));
  side.scrollTop = scroll;
}

on('media', buildLibrary);
on('change', () => { buildSide(); buildMeta(); });
on('select', () => { buildSide(); buildMeta(); });
on('resize', buildSide);
on('live', buildSide);
on('fonts', buildSide);
