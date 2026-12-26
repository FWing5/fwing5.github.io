import { loadedPreview } from './loader.js?v=67d6716494e6';

// The loader releases these keys with the pack. Keep only small, encoded thumbnails.
const thumbnails = new WeakMap();

function croppedThumbnail(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 256 / Math.max(width, height));
  const w = canvas.width = Math.max(1, Math.round(width * scale));
  const h = canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return image.src;

  // Measure alpha on a small copy, then sample the original to keep small details sharp.
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  let left = w, top = h, right = 0, bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] < 4) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left) return image.src;

  const sw = (right - left) * width / w;
  const sh = (bottom - top) * height / h;
  const ratio = 176 / Math.max(sw, sh);
  canvas.width = Math.ceil(sw * ratio) + 16;
  canvas.height = Math.ceil(sh * ratio) + 16;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, left * width / w, top * height / h, sw, sh, 8, 8, sw * ratio, sh * ratio);
  return canvas.toDataURL();
}

export function createViewerThumbnail(src) {
  const image = new Image();
  image.className = 'opt-thumb';
  image.alt = '';
  image.loading = 'lazy';
  image.decoding = 'async';
  const preview = loadedPreview(src);
  const cached = thumbnails.get(preview);
  if (!cached) {
    image.onload = () => {
      image.onload = null;
      if (!image.isConnected) return;
      let thumbnail;
      try {
        thumbnail = thumbnails.get(preview) || croppedThumbnail(image);
      } catch {
        // Canvas readback may be unavailable. Keep the original, uncropped preview.
        thumbnail = src;
      }
      if (preview) thumbnails.set(preview, thumbnail);
      if (thumbnail !== src) image.src = thumbnail;
    };
  }
  image.src = cached || src;
  return image;
}
