// Looks for photos/videos: colour effects, transitions, and green screen.

// ---------- effects (canvas filters) ----------
export const EFFECTS = {
  none: 'None',
  bw: 'Black & white',
  noir: 'Noir',
  sepia: 'Sepia',
  vintage: 'Vintage',
  warm: 'Warm',
  cool: 'Cool',
  vivid: 'Vivid',
  faded: 'Faded',
  dramatic: 'Dramatic',
  dreamy: 'Dreamy',
  blur: 'Blur',
  invert: 'Invert',
  custom: 'Custom…',
};

// Custom effect: each value runs from -100 to 100 (hue -180..180, blur and vignette 0..100).
export const CUSTOM_DEFAULT = { bright: 0, contrast: 0, sat: 0, hue: 0, warm: 0, blur: 0, vig: 0 };
export const CUSTOM_SLIDERS = [
  ['bright', 'Brightness', -100, 100],
  ['contrast', 'Contrast', -100, 100],
  ['sat', 'Saturation', -100, 100],
  ['hue', 'Hue', -180, 180],
  ['warm', 'Warmth', -100, 100],
  ['blur', 'Blur', 0, 100],
  ['vig', 'Vignette', 0, 100],
];
// Looks you saved this session: { id, name, values }
export const savedLooks = [];

function customFilter(v, H) {
  const parts = [];
  if (v.bright) parts.push(`brightness(${1 + v.bright / 100})`);
  if (v.contrast) parts.push(`contrast(${1 + v.contrast / 100})`);
  if (v.sat) parts.push(`saturate(${1 + v.sat / 100})`);
  if (v.hue) parts.push(`hue-rotate(${v.hue}deg)`);
  if (v.warm > 0) parts.push(`sepia(${(v.warm / 100) * 0.35}) saturate(${1 + (v.warm / 100) * 0.25}) hue-rotate(${(-v.warm / 100) * 8}deg)`);
  if (v.warm < 0) parts.push(`hue-rotate(${(-v.warm / 100) * 18}deg) saturate(${1 + (v.warm / 100) * 0.15}) brightness(${1 - (v.warm / 100) * 0.03})`);
  if (v.blur) parts.push(`blur(${((v.blur / 100) * 12 * H) / 720}px)`);
  return parts.join(' ');
}

// Does this browser support filters on canvas? (Chrome, Edge, Firefox do.)
export const FILTERS_OK = (() => {
  const x = document.createElement('canvas').getContext('2d');
  if (!('filter' in x)) return false;
  x.filter = 'blur(1px)';
  return x.filter === 'blur(1px)';
})();

// CSS filter string for an effect at strength a (0..1). H scales pixel sizes.
export function effectFilter(name, a, H, custom) {
  if (name === 'custom') return customFilter({ ...CUSTOM_DEFAULT, ...custom }, H);
  const px = H / 720;
  switch (name) {
    case 'bw': return `grayscale(${a})`;
    case 'noir': return `grayscale(1) contrast(${1 + 0.6 * a}) brightness(${1 - 0.1 * a})`;
    case 'sepia': return `sepia(${a})`;
    case 'vintage': return `sepia(${0.5 * a}) contrast(${1 + 0.1 * a}) saturate(${1 - 0.3 * a}) brightness(${1 + 0.05 * a})`;
    case 'warm': return `sepia(${0.3 * a}) saturate(${1 + 0.4 * a}) hue-rotate(${-10 * a}deg)`;
    case 'cool': return `saturate(${1 - 0.2 * a}) hue-rotate(${12 * a}deg) brightness(${1 + 0.04 * a}) contrast(${1 + 0.05 * a})`;
    case 'vivid': return `saturate(${1 + 0.8 * a}) contrast(${1 + 0.15 * a})`;
    case 'faded': return `contrast(${1 - 0.3 * a}) brightness(${1 + 0.1 * a}) saturate(${1 - 0.35 * a})`;
    case 'dramatic': return `contrast(${1 + 0.5 * a}) saturate(${1 - 0.4 * a}) brightness(${1 - 0.1 * a})`;
    case 'dreamy': return `blur(${2.5 * a * px}px) brightness(${1 + 0.15 * a}) saturate(${1 + 0.25 * a})`;
    case 'blur': return `blur(${10 * a * px}px)`;
    case 'invert': return `invert(${a})`;
    default: return '';
  }
}

// ---------- transitions ----------
export const TRANSITIONS = {
  none: 'None',
  fade: 'Fade',
  'slide-left': 'Slide from right',
  'slide-right': 'Slide from left',
  rise: 'Rise up',
  drop: 'Drop down',
  zoom: 'Zoom',
  pop: 'Pop',
  spin: 'Spin',
  wipe: 'Wipe',
  blur: 'Blur',
};

const easeOut = (p) => 1 - (1 - p) ** 3;
const easeBack = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;

// How a clip looks part-way through its transition at time t.
// Returns null when no transition is running.
export function transitionState(c, t, W, H) {
  const len = Math.min(c.tlen || 0.5, c.dur / 2);
  let type = 'none', p = 1, out = false;
  if (c.tin && c.tin !== 'none' && t - c.start < len) { type = c.tin; p = (t - c.start) / len; }
  else if (c.tout && c.tout !== 'none' && c.start + c.dur - t < len) { type = c.tout; p = (c.start + c.dur - t) / len; out = true; }
  if (type === 'none') return null;
  p = Math.max(0, Math.min(1, p));
  const e = easeOut(p);
  const s = { alpha: 1, dx: 0, dy: 0, scale: 1, rot: 0, wipe: 1, blur: 0 };
  switch (type) {
    case 'fade': s.alpha = p; break;
    case 'slide-left': s.dx = (out ? -1 : 1) * (1 - e) * W; break;
    case 'slide-right': s.dx = (out ? 1 : -1) * (1 - e) * W; break;
    case 'rise': s.dy = (out ? -1 : 1) * (1 - e) * H; break;
    case 'drop': s.dy = (out ? 1 : -1) * (1 - e) * H; break;
    case 'zoom': s.scale = 0.3 + 0.7 * e; s.alpha = p; break;
    case 'pop': s.scale = Math.max(0.01, easeBack(p)); break;
    case 'spin': s.rot = (1 - e) * (out ? 180 : -180); s.scale = 0.2 + 0.8 * e; s.alpha = p; break;
    case 'wipe': s.wipe = e; break;
    case 'blur': s.blur = (1 - p) * 24 * (H / 720); s.alpha = p; break;
  }
  return s;
}

// ---------- green screen (WebGL, so it stays smooth) ----------
let gl = null, glCanvas = null, uni = null, glFailed = false;

const VERT = `attribute vec2 p; varying vec2 v;
void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `precision mediump float;
varying vec2 v; uniform sampler2D tex; uniform vec3 key; uniform float sim; uniform float soft;
vec2 cbcr(vec3 c){ return vec2(-0.169*c.r - 0.331*c.g + 0.5*c.b, 0.5*c.r - 0.419*c.g - 0.081*c.b); }
void main(){
  vec4 c = texture2D(tex, v);
  float d = distance(cbcr(c.rgb), cbcr(key));
  float a = smoothstep(sim, sim + soft, d);
  float spill = 1.0 - smoothstep(sim, sim + 0.15, d);
  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(mix(c.rgb, vec3(l), spill * 0.7), c.a * a);
}`;

function initGL() {
  if (gl || glFailed) return !!gl;
  glCanvas = document.createElement('canvas');
  gl = glCanvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) { glFailed = true; return false; }
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; glFailed = true; return false; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) {
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  uni = { key: gl.getUniformLocation(prog, 'key'), sim: gl.getUniformLocation(prog, 'sim'), soft: gl.getUniformLocation(prog, 'soft') };
  return true;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Returns a canvas with the key colour made see-through, or null if WebGL is missing.
export function chromaKey(src, sw, sh, key) {
  if (!initGL()) return null;
  // cap the working size: plenty for a preview and export, and much faster
  const s = Math.min(1, 1280 / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
  if (glCanvas.width !== w || glCanvas.height !== h) { glCanvas.width = w; glCanvas.height = h; }
  gl.viewport(0, 0, w, h);
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  } catch {
    return null;
  }
  gl.uniform3fv(uni.key, hexToRgb(key.color || '#00ff00'));
  gl.uniform1f(uni.sim, key.sim ?? 0.12);
  gl.uniform1f(uni.soft, key.soft ?? 0.08);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return glCanvas;
}
// Green screen needs WebGL; checked only when someone opens the option.
export function greenScreenOk() {
  return initGL();
}
