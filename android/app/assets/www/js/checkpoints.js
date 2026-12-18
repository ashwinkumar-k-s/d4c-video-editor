// Checkpoints: named versions of the edit you can jump back to. Kept only while the tab is open.
import { state, takeSnapshot, loadSnapshot, toast } from './state.js';

const $ = (s) => document.querySelector(s);
const btn = $('#cp-btn');
const panel = $('#cp-panel');
const list = $('#cp-list');
const form = $('#cp-form');
const nameIn = $('#cp-name');
const points = []; // { name, at: Date, snap }

function render() {
  list.textContent = '';
  if (!points.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No checkpoints yet. Save one before you try something new.';
    list.appendChild(li);
    return;
  }
  points.forEach((p, i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'cp-name';
    name.textContent = p.name;
    const time = document.createElement('span');
    time.className = 'cp-time';
    time.textContent = p.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const back = document.createElement('button');
    back.className = 'btn';
    back.textContent = 'Go back';
    back.title = 'Return to this version (you can undo this)';
    back.addEventListener('click', () => {
      loadSnapshot(p.snap);
      toast(`Back to "${p.name}". Press Ctrl+Z to undo.`);
    });
    const del = document.createElement('button');
    del.className = 'icon-btn small';
    del.textContent = '×';
    del.title = 'Remove checkpoint';
    del.setAttribute('aria-label', `Remove ${p.name}`);
    del.addEventListener('click', () => { points.splice(i, 1); render(); });
    li.append(name, time, back, del);
    list.appendChild(li);
  });
}

function toggle(open = panel.hidden) {
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  btn.classList.toggle('active', open);
  if (open) {
    render();
    nameIn.focus();
  }
}

btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
panel.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => { if (!panel.hidden) toggle(false); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!state.tracks.some((t) => t.clips.length)) {
    toast('Add something to the timeline first');
    return;
  }
  const name = nameIn.value.trim() || `Version ${points.length + 1}`;
  points.unshift({ name, at: new Date(), snap: takeSnapshot() });
  nameIn.value = '';
  render();
  toast(`Saved "${name}"`);
});
