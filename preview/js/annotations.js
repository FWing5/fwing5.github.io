import { base64UrlToBytes, bytesToBase64Url } from './pack-format.js?v=1d40e61c085c';

// Keep the order stable: saved feedback uses palette and pen indices.
export const INKS = ['#ed304c', '#ff9714', '#00a96f', '#166bff', '#953fea', '#ffffff', '#17212f'];
export const PENS = [0.003, 0.006, 0.012];
export const GRID = 4095;
export const MAX_POINTS = 1536;
export const MAX_STROKES = 120;

// Each point takes 3 bytes (12 bits per axis), independent of display size.
// Only brush strokes travel with the encrypted feedback, never a flattened image.
export function encodeAnnotations(strokes) {
  if (!strokes.length) return undefined;
  return strokes.map(({ ink, pen, points }) => {
    const bytes = new Uint8Array(points.length * 3);
    points.forEach(([x, y], i) => {
      bytes[3 * i] = x >> 4;
      bytes[3 * i + 1] = ((x & 15) << 4) | (y >> 8);
      bytes[3 * i + 2] = y & 255;
    });
    return [ink, pen, bytesToBase64Url(bytes)];
  });
}

export function decodeAnnotations(data) {
  if (!Array.isArray(data) || data.length > MAX_STROKES) return [];
  const strokes = [];
  let remaining = MAX_POINTS;
  for (const row of data) {
    if (!Array.isArray(row) || row.length !== 3) return [];
    const [ink, pen, path] = row;
    if (!Number.isInteger(ink) || !INKS[ink] || !Number.isInteger(pen) || !PENS[pen] ||
        typeof path !== 'string' || path.length % 4 || path.length > remaining * 4 ||
        !/^[A-Za-z0-9_-]+$/.test(path)) return [];
    const bytes = base64UrlToBytes(path);
    const points = [];
    for (let i = 0; i < bytes.length; i += 3) {
      points.push([(bytes[i] << 4) | (bytes[i + 1] >> 4), ((bytes[i + 1] & 15) << 8) | bytes[i + 2]]);
    }
    remaining -= points.length;
    strokes.push({ ink, pen, points });
  }
  return strokes;
}

export function drawAnnotations(canvas, strokes) {
  const ctx = canvas.getContext('2d');
  const sx = canvas.width / GRID, sy = canvas.height / GRID;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { ink, pen, points } of strokes) {
    ctx.strokeStyle = ctx.fillStyle = INKS[ink];
    ctx.lineWidth = Math.max(1, Math.max(canvas.width, canvas.height) * PENS[pen]);
    const [x, y] = points[0];
    ctx.beginPath();
    if (points.length === 1) {
      ctx.arc(x * sx, y * sy, ctx.lineWidth / 2, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.moveTo(x * sx, y * sy);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0] * sx, points[i][1] * sy);
      ctx.stroke();
    }
  }
  ctx.restore();
}
