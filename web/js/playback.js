// Playback clock and render loop.
import { state, emit, on, projectDuration } from './state.js';
import { syncMedia, audioCtx } from './media.js';
import { draw } from './preview.js';

let dirty = true;
let lastWall = 0;

export function seek(t) {
  state.time = Math.max(0, Math.min(t, Math.max(projectDuration(), 0)));
  syncMedia(state.time, state.playing);
  dirty = true;
  emit('time');
}

export function play() {
  if (state.playing) return;
  const end = projectDuration();
  if (end <= 0) return;
  audioCtx();
  if (state.time >= end - 0.02) state.time = 0;
  state.playing = true;
  lastWall = performance.now();
  emit('playstate');
}

export function pause() {
  if (!state.playing) return;
  state.playing = false;
  syncMedia(state.time, false);
  dirty = true;
  emit('playstate');
}

export function togglePlay() {
  state.playing ? pause() : play();
}

function loop(now) {
  if (state.playing) {
    const end = projectDuration();
    state.time = Math.min(end, state.time + (now - lastWall) / 1000);
    lastWall = now;
    if (state.time >= end) {
      pause();
      emit('ended');
    }
    emit('time');
  }
  if (state.playing || dirty) {
    // at the very end, keep showing the last frame instead of a blank screen
    const end = projectDuration();
    const t = end > 0 && state.time >= end ? Math.max(0, end - 0.02) : state.time;
    syncMedia(t, state.playing);
    draw(t);
    dirty = false;
  }
  requestAnimationFrame(loop);
}

export function startLoop() {
  requestAnimationFrame((t) => {
    lastWall = t;
    loop(t);
  });
}

const markDirty = () => (dirty = true);
on('frame', markDirty);
on('change', markDirty);
on('edit', markDirty);
on('select', markDirty);
on('resize', markDirty);
on('seek', (t) => seek(t));

// A hidden tab stops drawing, so playback would drift. Pause it instead
// (an export handles this itself and carries on when the tab is back).
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.playing && !state.exporting) pause();
});
