// Hand-drawn style rose vines, grown in code so every spot looks a little different.
// Any element with data-flora="<preset>" gets a vine sized to fit it. Pure SVG line art: no images to download.

const NS = 'http://www.w3.org/2000/svg';

// Seeded random numbers, so a vine keeps its shape between redraws.
function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Point and direction along a cubic curve.
function bez(P, t) {
  const u = 1 - t;
  const x = u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0];
  const y = u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1];
  const dx = 3 * u * u * (P[1][0] - P[0][0]) + 6 * u * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]);
  const dy = 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1]);
  return { x, y, a: (Math.atan2(dy, dx) * 180) / Math.PI };
}

const f = (n) => Math.round(n * 10) / 10;
const NSS = 'vector-effect="non-scaling-stroke"';

// A rose head centred on 0,0 (about 50 units across at scale 1).
const ROSE = `<g transform="translate(-77 -44)">
<path class="petal fillpetal" ${NSS} d="M56 50 C50 36 58 22 72 22 C80 14 96 18 98 30 C108 36 106 52 96 58 C92 70 74 72 66 64 C56 64 52 56 56 50 Z"/>
<path class="petal" ${NSS} d="M66 54 C60 44 66 34 76 34 C86 32 92 40 88 48 C86 56 76 60 70 56"/>
<path class="petal" ${NSS} d="M72 48 C70 42 76 38 80 41 C84 44 82 50 77 50"/>
<path class="petal" ${NSS} d="M62 30 C68 26 74 28 76 34 M92 30 C96 36 96 42 92 46 M60 60 C66 64 74 64 80 60"/></g>`;
// An open bloom seen from the side, for variety.
const CUP = `<path class="petal fillpetal" ${NSS} d="M-14 -2 C-16 -14 -6 -18 0 -10 C6 -18 16 -14 14 -2 C10 8 -10 8 -14 -2 Z"/>
<path class="petal" ${NSS} d="M-7 -4 C-5 -10 5 -10 7 -4 M-10 2 C-4 6 4 6 10 2"/>
<path class="leaf" ${NSS} d="M-8 6 C-6 10 -2 12 0 14 C2 12 6 10 8 6"/>`;
const BUD = `<path class="petal fillpetal" ${NSS} d="M0 0 C-5 -6 -4 -14 0 -18 C4 -14 5 -6 0 0 Z"/>
<path class="leaf" ${NSS} d="M0 0 C-4 -3 -7 -6 -8 -11 M0 0 C4 -3 7 -6 8 -11"/>`;
const LEAF = `<path class="leaf fillleaf" ${NSS} d="M0 0 C5 -6 15 -7 22 0 C15 7 5 6 0 0 Z"/><path class="leaf" ${NSS} d="M2 0 L19 0"/>`;
const CURL = `<path class="leaf" ${NSS} d="M0 0 C4 -7 13 -8 15 -2 C16 3 10 6 8 2"/>`;
const DOT = `<circle class="petal fillpetal" ${NSS} r="2.2"/>`;

const g = (x, y, a, s, body) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s * 100) / 100})">${body}</g>`;

// Grow a vine along a curve. o: { P, seed, roses, size, leafEvery, buds }
function vine(o) {
  const r = rng(o.seed);
  const P = o.P;
  let out = `<path class="leaf stem" ${NSS} d="M${f(P[0][0])} ${f(P[0][1])} C${f(P[1][0])} ${f(P[1][1])} ${f(P[2][0])} ${f(P[2][1])} ${f(P[3][0])} ${f(P[3][1])}"/>`;
  const size = o.size || 1;
  // leaves and curls, alternating sides, a little uneven
  const steps = Math.max(4, Math.round(o.length / (o.leafEvery || 26)));
  let side = 1;
  for (let i = 1; i < steps; i++) {
    const t = (i + (r() - 0.5) * 0.6) / steps;
    const p = bez(P, Math.min(0.98, Math.max(0.02, t)));
    side = -side;
    const roll = r();
    if (roll < 0.72) out += g(p.x, p.y, p.a + side * (35 + r() * 35), size * (0.55 + r() * 0.5), LEAF);
    else if (roll < 0.86) out += g(p.x, p.y, p.a + side * (60 + r() * 40), size * (0.6 + r() * 0.5), CURL);
    else out += g(p.x + side * 6, p.y - 4, 0, size * (0.6 + r() * 0.6), DOT);
  }
  // roses of different sizes and angles on short stalks
  const n = o.roses || 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5 + (r() - 0.5) * 0.7) / n;
    const p = bez(P, Math.min(0.95, Math.max(0.05, t)));
    const s = size * ((o.minRose ?? 0.35) + r() * (o.roseVar ?? 0.45));
    const sideN = r() < 0.5 ? -1 : 1;
    const na = ((p.a + sideN * 90) * Math.PI) / 180;
    const stalk = 6 + r() * 10;
    const hx = p.x + Math.cos(na) * stalk * size, hy = p.y + Math.sin(na) * stalk * size;
    out += `<path class="leaf" ${NSS} d="M${f(p.x)} ${f(p.y)} Q${f((p.x + hx) / 2 + 3)} ${f((p.y + hy) / 2)} ${f(hx)} ${f(hy)}"/>`;
    out += g(hx, hy, r() * 360, s, r() < 0.78 ? ROSE : CUP);
  }
  // optional flower at the very end of the stem
  if (o.tip) {
    const p = bez(P, 1);
    out += g(p.x, p.y, r() * 360, size * (0.45 + r() * 0.3), o.tip === 'cup' ? CUP : ROSE);
  }
  // a few buds
  const buds = o.buds ?? 2;
  for (let i = 0; i < buds; i++) {
    const p = bez(P, 0.1 + r() * 0.8);
    out += g(p.x, p.y, p.a + (r() < 0.5 ? -1 : 1) * (50 + r() * 50) + 90, size * (0.7 + r() * 0.5), BUD);
  }
  return out;
}

// Presets: each returns SVG content for an area w x h.
const PRESETS = {
  // long garland that fills the top bar
  garland(w, h) {
    const mid = h / 2;
    const a = vine({ P: [[0, mid + 6], [w * 0.25, mid - 26], [w * 0.45, mid + 30], [w * 0.62, mid - 2]], seed: 11, length: w * 0.65, roses: Math.max(2, Math.round(w / 260)), size: 0.78, leafEvery: 24, buds: 3, roseVar: 0.45 });
    const b = vine({ P: [[w * 0.55, mid + 4], [w * 0.72, mid + 28], [w * 0.86, mid - 30], [w, mid - 4]], seed: 29, length: w * 0.5, roses: Math.max(1, Math.round(w / 340)), size: 0.7, leafEvery: 26, buds: 2, roseVar: 0.4 });
    const c = vine({ P: [[w * 0.18, mid + 14], [w * 0.3, mid + 28], [w * 0.4, mid + 10], [w * 0.48, mid + 20]], seed: 47, length: w * 0.32, roses: 1, size: 0.45, leafEvery: 20, buds: 1 });
    return a + b + c;
  },
  // climbs up the left side of the preview from the bottom
  climb(w, h) {
    return vine({ P: [[8, h], [w * 0.9, h * 0.7], [-w * 0.2, h * 0.35], [w * 0.55, h * 0.05]], seed: 5, length: h, roses: 3, size: 0.8, leafEvery: 24, buds: 2, roseVar: 0.55 });
  },
  // a short drooping sprig, hanging from the top
  droop(w, h) {
    return vine({ P: [[w, 0], [w * 0.7, h * 0.2], [w * 0.5, h * 0.5], [w * 0.15, h * 0.7]], seed: 71, length: w, roses: 1, size: 0.6, leafEvery: 18, buds: 1, roseVar: 0.2 });
  },
  // trails down a side panel
  trail(w, h) {
    return vine({ P: [[w, 0], [w * 0.2, h * 0.3], [w * 1.1, h * 0.6], [w * 0.4, h]], seed: 17, length: h, roses: 2, size: 0.7, leafEvery: 26, buds: 2 });
  },
  // a little horizontal sprig (under the import button)
  sprig(w, h) {
    return vine({ P: [[4, h * 0.6], [w * 0.3, h * 0.1], [w * 0.6, h * 0.95], [w - 4, h * 0.35]], seed: 23, length: w, roses: 2, size: 0.42, leafEvery: 18, buds: 1, roseVar: 0.2 });
  },
  // a tied bouquet: stems gathered at the bottom, flowers fanning out at the top
  bouquet(w, h) {
    const cx = w / 2, base = h - 6, tie = h * 0.72;
    let s = '';
    const stems = [[-0.42, 0.42, 61, 'rose'], [-0.2, 0.2, 7, 'cup'], [0, 0.1, 13, 'rose'], [0.22, 0.24, 93, 'rose'], [0.44, 0.48, 31, 'cup']];
    for (const [lean, low, seed, tip] of stems) {
      const top = h * (0.1 + low * 0.35);
      s += vine({ P: [[cx + lean * 6, base], [cx + lean * 10, tie], [cx + lean * w * 0.35, h * 0.45], [cx + lean * w * 0.55, top]], seed, length: h * 0.6, roses: 0, size: 0.75, leafEvery: 22, buds: seed % 2, tip });
    }
    // ribbon where the stems are tied
    s += `<path class="petal" ${NSS} d="M${f(cx - 9)} ${f(tie + 4)} Q${f(cx)} ${f(tie)} ${f(cx + 9)} ${f(tie + 4)} M${f(cx)} ${f(tie + 2)} C${f(cx - 6)} ${f(tie + 12)} ${f(cx - 12)} ${f(tie + 14)} ${f(cx - 16)} ${f(tie + 22)} M${f(cx)} ${f(tie + 2)} C${f(cx + 6)} ${f(tie + 12)} ${f(cx + 10)} ${f(tie + 16)} ${f(cx + 13)} ${f(tie + 24)}"/>`;
    return s;
  },
  // a low running vine for long empty strips
  runner(w, h) {
    const n = Math.max(1, Math.round(w / 700));
    let s = '';
    for (let i = 0; i < n; i++) {
      const x0 = (w / n) * i, x1 = (w / n) * (i + 1);
      s += vine({ P: [[x0, h * 0.7], [x0 + (x1 - x0) * 0.3, h * 0.15], [x0 + (x1 - x0) * 0.65, h * 1.05], [x1, h * 0.45]], seed: 101 + i * 17, length: x1 - x0, roses: Math.max(1, Math.round((x1 - x0) / 280)), size: 0.7, leafEvery: 26, buds: 2, roseVar: 0.4 });
    }
    return s;
  },
};

function grow(el) {
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  const key = `${w}x${h}`;
  if (el.dataset.grown === key) return;
  el.dataset.grown = key;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.1">${(PRESETS[el.dataset.flora] || (() => ''))(w, h)}</g>`;
  el.replaceChildren(svg);
}

export function growAll(root = document) {
  root.querySelectorAll('[data-flora]').forEach(grow);
}

let timer = 0;
window.addEventListener('resize', () => {
  clearTimeout(timer);
  timer = setTimeout(() => growAll(), 150);
});
