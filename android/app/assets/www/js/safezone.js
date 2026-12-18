// Where Reels, Shorts and TikTok put their own buttons and captions on top of a tall video.
// Rough guides (fractions of the frame), so overlays can be kept clear of them.
export const SAFE_ZONES = {
  reels: { name: 'Reels', top: 0.14, bottom: 0.2, right: 0.14, rightFrom: 0.45 },
  shorts: { name: 'Shorts', top: 0.09, bottom: 0.22, right: 0.16, rightFrom: 0.42 },
  tiktok: { name: 'TikTok', top: 0.09, bottom: 0.2, right: 0.14, rightFrom: 0.38 },
};

// Rectangles [x, y, w, h] in canvas pixels.
export function zoneRects(key, W, H) {
  const z = SAFE_ZONES[key];
  if (!z) return [];
  const bottomY = H * (1 - z.bottom);
  return [
    [0, 0, W, H * z.top],
    [0, bottomY, W, H * z.bottom],
    [W * (1 - z.right), H * z.rightFrom, W * z.right, bottomY - H * z.rightFrom],
  ];
}

// Do two boxes overlap? Box b is { x, y, w, h }.
export function hits(r, b) {
  return b.x < r[0] + r[2] && b.x + b.w > r[0] && b.y < r[1] + r[3] && b.y + b.h > r[1];
}
