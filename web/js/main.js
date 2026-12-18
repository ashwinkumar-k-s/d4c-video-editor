import { state, on, emit, undo, redo, projectDuration, fmtTime, addTrack, toast } from './state.js';
import { sizeStage } from './preview.js';
import { buildTimeline, setZoom, addTrackAndRefresh } from './timeline.js';
import { growAll } from './flora.js';
import './checkpoints.js';
import { SAFE_ZONES } from './safezone.js';
import { buildLibrary, buildSide, buildMeta, setTool } from './panels.js';
import { splitAtPlayhead, deleteSelected, duplicateSelected, select } from './actions.js';
import { seek, togglePlay, startLoop } from './playback.js';
import { openExport } from './export.js';
import { ICONS } from './icons.js';

const $ = (s) => document.querySelector(s);

// fill in icons declared in the HTML as data-icon="name"
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.insertAdjacentHTML('afterbegin', ICONS[el.dataset.icon] || '');
});

const playBtn = $('#play');
const timeEl = $('#time');
function updateTime() {
  timeEl.textContent = `${fmtTime(state.time)} / ${fmtTime(projectDuration())}`;
}
function updatePlayBtn() {
  playBtn.innerHTML = state.playing ? ICONS.pause : ICONS.play;
  playBtn.title = state.playing ? 'Pause (Space)' : 'Play (Space)';
  playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
}
function updateEmpty() {
  $('#empty-stage').hidden = state.tracks.some((t) => t.clips.length);
}

playBtn.addEventListener('click', togglePlay);
$('#to-start').addEventListener('click', () => seek(0));
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#split').addEventListener('click', splitAtPlayhead);
$('#duplicate').addEventListener('click', duplicateSelected);
$('#delete').addEventListener('click', deleteSelected);
$('#zoom').addEventListener('input', (e) => setZoom(+e.target.value));
$('#export-btn').addEventListener('click', openExport);
$('#safe-zone').addEventListener('change', (e) => {
  state.safeZone = e.target.value;
  if (state.safeZone !== 'off' && state.aspect !== '9:16') toast(`${SAFE_ZONES[state.safeZone].name} is made for tall videos. Pick 9:16 under Video shape.`);
  emit('frame');
});
$('#add-video-track').addEventListener('click', () => addTrackAndRefresh('video'));
$('#add-audio-track').addEventListener('click', () => addTrackAndRefresh('audio'));

on('time', updateTime);
on('edit', updateTime);
on('change', () => { updateTime(); updateEmpty(); });
on('playstate', updatePlayBtn);

// ---- keyboard shortcuts ----
window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
  if (state.exporting) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); return; }
  if (mod) return;
  const frame = 1 / 30;
  switch (e.key) {
    case ' ': e.preventDefault(); togglePlay(); break;
    case 'Delete': case 'Backspace': e.preventDefault(); deleteSelected(); break;
    case 's': case 'S': splitAtPlayhead(); break;
    case 'ArrowLeft': e.preventDefault(); seek(state.time - (e.shiftKey ? 1 : frame)); break;
    case 'ArrowRight': e.preventDefault(); seek(state.time + (e.shiftKey ? 1 : frame)); break;
    case 'Home': seek(0); break;
    case 'End': seek(projectDuration()); break;
    case 'Escape': setTool('select'); select(null); break;
    case 'v': case 'V': setTool('select'); break;
    case 'p': case 'P': setTool('pen'); break;
    case 'a': case 'A': setTool('arrow'); break;
    case 't': case 'T': document.getElementById('add-text').click(); break;
  }
});

window.addEventListener('beforeunload', (e) => {
  if (state.tracks.some((t) => t.clips.length)) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// ---- a fresh tagline every visit (click it for another) ----
const TAGLINES = [
  'Dirty cuts, done dirt cheap',
  'Trim the thorns, keep the rose',
  'Small videos, big roses',
  'Every frame a little bloom',
  'Cut it, flip it, ship it',
  'Your story, one cut away',
  'Roses on the timeline',
  'Quick cuts for slow afternoons',
  'Press play, make it pretty',
  'No uploads, no waiting, just cuts',
  'Made in a tab, gone in a flash',
  'Stitch it together, petal by petal',
  'Another day, another cut',
  'Frames in bloom',
];
const tagEl = $('#tagline');
let tagIdx = Math.floor(Math.random() * TAGLINES.length);
tagEl.textContent = TAGLINES[tagIdx];
tagEl.addEventListener('click', () => {
  tagIdx = (tagIdx + 1 + Math.floor(Math.random() * (TAGLINES.length - 1))) % TAGLINES.length;
  tagEl.textContent = TAGLINES[tagIdx];
});

// ---- start ----
addTrack('video');
addTrack('audio');
sizeStage();
buildLibrary();
buildTimeline();
buildSide();
buildMeta();
updateTime();
updatePlayBtn();
updateEmpty();
setTool('select');
startLoop();
emit('frame');
requestAnimationFrame(() => growAll());
document.fonts && document.fonts.ready.then(() => growAll());
