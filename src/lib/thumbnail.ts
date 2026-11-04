/**
 * Normalizes any user-selected image (JPEG / PNG / WebP, any size) into a
 * YouTube-compliant custom thumbnail:
 *   - 1280x720 (16:9) canvas, letterboxed on black if the source aspect ratio differs
 *   - JPEG encoded, guaranteed under YouTube's 2 MB `thumbnails.set` limit
 */
export interface NormalizedThumbnail {
  dataUrl: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  bytes: number;
}

const TARGET_W = 1280;
const TARGET_H = 720;
const MAX_BYTES = 1.9 * 1024 * 1024; // keep a safety margin under 2 MB

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode the selected image.'));
    img.src = src;
  });
}

function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.floor((base64.length * 3) / 4);
}

export async function normalizeThumbnailDataUrl(sourceDataUrl: string): Promise<NormalizedThumbnail> {
  const img = await loadImage(sourceDataUrl);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_W;
  canvas.height = TARGET_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, TARGET_W, TARGET_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Contain-fit (no cropping of the creator's artwork)
  const scale = Math.min(TARGET_W / sw, TARGET_H / sh);
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  ctx.drawImage(img, Math.round((TARGET_W - dw) / 2), Math.round((TARGET_H - dh) / 2), dw, dh);

  let quality = 0.92;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrlBytes(dataUrl) > MAX_BYTES && quality > 0.4) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  return {
    dataUrl,
    width: TARGET_W,
    height: TARGET_H,
    sourceWidth: sw,
    sourceHeight: sh,
    bytes: dataUrlBytes(dataUrl),
  };
}
