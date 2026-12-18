// Phone layout: a tab strip switches the lower area between Timeline, Files and Edit.
// Also the Android back button and saving exports through the app.
import { state, on, emit } from './state.js';
import { ICONS } from './icons.js';
import { pause } from './playback.js';
import { holdExport } from './export.js';

const root = document.documentElement;
const body = document.body;
const PANES = [
  ['timeline', 'Timeline', ICONS.film],
  ['files', 'Files', ICONS.download],
  ['edit', 'Edit', ICONS.pen],
];

const nav = document.createElement('nav');
nav.className = 'phone-tabs';
nav.setAttribute('aria-label', 'Panels');
for (const [id, label, icon] of PANES) {
  const b = document.createElement('button');
  b.className = 'phone-tab';
  b.dataset.pane = id;
  b.innerHTML = `${icon}<span>${label}</span>`;
  b.addEventListener('click', () => showPane(id));
  nav.appendChild(b);
}
document.querySelector('.floor').after(nav);

export function showPane(id) {
  body.dataset.pane = id;
  nav.querySelectorAll('.phone-tab').forEach((b) => b.classList.toggle('active', b.dataset.pane === id));
  markEdit();
}

function markEdit() {
  const b = nav.querySelector('[data-pane="edit"]');
  const want = !!state.selectedId && body.dataset.pane !== 'edit';
  const dot = b.querySelector('.dot');
  if (want && !dot) b.insertAdjacentHTML('beforeend', '<span class="dot"></span>');
  if (!want && dot) dot.remove();
}
on('select', markEdit);
on('change', markEdit);

function layout() {
  const phone = innerWidth <= 760 || innerHeight <= 500;
  const was = root.className;
  root.classList.toggle('phone', phone);
  root.classList.toggle('wide', phone && innerWidth > innerHeight);
  // the preview sizes itself on resize, which can run before these classes change: size again
  if (root.className !== was) requestAnimationFrame(() => { emit('resize'); emit('change'); });
}
addEventListener('resize', layout);
layout();
showPane('timeline');

// After importing on the Files tab, a tap on + puts the file on the timeline: show it there.
let clipCount = 0;
const countClips = () => state.tracks.reduce((n, t) => n + t.clips.length, 0);
on('change', () => {
  const n = countClips();
  if (root.classList.contains('phone') && body.dataset.pane === 'files' && n > clipCount) showPane('timeline');
  clipCount = n;
});

// Android back button: close what is open first. Returns true when it handled the press.
window.D4CBack = () => {
  const modal = document.getElementById('export-modal');
  if (!modal.hidden) {
    if (!state.exporting) document.getElementById('export-cancel').click();
    return true;
  }
  const cp = document.getElementById('cp-panel');
  if (!cp.hidden) { document.getElementById('cp-btn').click(); return true; }
  if (root.classList.contains('phone') && body.dataset.pane !== 'timeline') { showPane('timeline'); return true; }
  return false;
};
window.D4CHasWork = () => state.tracks.some((t) => t.clips.length) || state.media.size > 0;
// The app went to the background: stop playback, and pause an export until it comes back.
window.D4CPause = () => { if (state.exporting) holdExport(true); else if (state.playing) pause(); };
window.D4CResume = () => { if (state.exporting) holdExport(false); };
