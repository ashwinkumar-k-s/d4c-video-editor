// Your own fonts: load a .ttf / .otf / .woff / .woff2 file and use it for text.
// Kept for this session only (nothing is stored).
import { toast } from './state.js';
import { FONTS } from './render.js';

export const FONT_LABELS = { sans: 'Clean', display: 'Tech', serif: 'Classic', impact: 'Poster', hand: 'Handwritten', mono: 'Typewriter' };
export const FONT_EXT = ['ttf', 'otf', 'woff', 'woff2'];

export function isFontFile(file) {
  return FONT_EXT.includes(file.name.split('.').pop().toLowerCase()) || /font/.test(file.type || '');
}

// Returns the new font's key, or null if the file isn't a usable font.
export async function addFontFile(file) {
  const label = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 40) || 'My font';
  const key = `user-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  if (FONTS[key]) return key;
  try {
    const face = new FontFace(`D4C ${label}`, await file.arrayBuffer());
    await face.load();
    document.fonts.add(face);
  } catch {
    toast(`${file.name} isn't a font this browser can read.`);
    return null;
  }
  FONTS[key] = `"D4C ${label}", sans-serif`;
  FONT_LABELS[key] = label;
  toast(`Font "${label}" added`);
  return key;
}

// Pick font files with the system file picker.
export function pickFonts() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.ttf,.otf,.woff,.woff2,font/*';
    input.addEventListener('change', async () => {
      const keys = [];
      for (const f of input.files) { const k = await addFontFile(f); if (k) keys.push(k); }
      resolve(keys);
    });
    input.click();
  });
}
