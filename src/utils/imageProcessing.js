/**
 * Client-side image utilities: chroma-key removal, hex conversion,
 * sample studio image generator, and final composite export.
 */

export function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Sample average corner pixel color to auto-detect solid backgrounds.
 */
export function detectCornerColor(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);

  const w = canvas.width;
  const h = canvas.height;
  const coords = [
    [2, 2],
    [Math.max(0, w - 3), 2],
    [2, Math.max(0, h - 3)],
    [Math.max(0, w - 3), Math.max(0, h - 3)],
  ];

  let r = 0;
  let g = 0;
  let b = 0;
  for (const [x, y] of coords) {
    const pixel = ctx.getImageData(x, y, 1, 1).data;
    r += pixel[0];
    g += pixel[1];
    b += pixel[2];
  }

  return rgbToHex(r / coords.length, g / coords.length, b / coords.length);
}

/**
 * Remove pixels matching targetHex within tolerance using smooth feathering.
 * Returns a new HTMLCanvasElement containing the transparent cutout.
 */
export function applyChromaKey(sourceImage, targetHex, tolerance = 32, softness = 18) {
  const canvas = document.createElement('canvas');
  canvas.width = sourceImage.naturalWidth || sourceImage.width;
  canvas.height = sourceImage.naturalHeight || sourceImage.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceImage, 0, 0);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  const target = hexToRgb(targetHex);

  const maxDist = tolerance * 2.55;
  const featherRange = Math.max(1, softness * 2.55);

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - target.r;
    const dg = data[i + 1] - target.g;
    const db = data[i + 2] - target.b;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist <= maxDist) {
      data[i + 3] = 0;
    } else if (dist < maxDist + featherRange) {
      const alphaFactor = (dist - maxDist) / featherRange;
      data[i + 3] = Math.round(data[i + 3] * alphaFactor);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Render the final exported image combining cutout canvas + chosen background.
 */
export function renderCompositeCanvas({
  cutoutCanvas,
  bgType,
  bgColor,
  bgImage,
  outputFormat,
}) {
  const w = cutoutCanvas.width;
  const h = cutoutCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');

  // JPEG does not support alpha transparency; fallback to white if transparent is selected
  if (bgType === 'color') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
  } else if (bgType === 'image' && bgImage) {
    // Cover fit
    const imgRatio = bgImage.width / bgImage.height;
    const canvasRatio = w / h;
    let drawW = w;
    let drawH = h;
    let offsetX = 0;
    let offsetY = 0;

    if (imgRatio > canvasRatio) {
      drawW = h * imgRatio;
      offsetX = -(drawW - w) / 2;
    } else {
      drawH = w / imgRatio;
      offsetY = -(drawH - h) / 2;
    }
    ctx.drawImage(bgImage, offsetX, offsetY, drawW, drawH);
  } else if (outputFormat === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }

  ctx.drawImage(cutoutCanvas, 0, 0);
  return out;
}

/**
 * Load an HTMLImageElement from a Blob/File or URL.
 */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar. Pastikan format file didukung.'));
    img.src = src;
  });
}

/**
 * Generate a clean sample product illustration on a solid studio backdrop
 * so users can test background removal immediately without uploading a file.
 */
export function createSampleImageBlob() {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');

    // Solid light teal-mint studio background for easy demonstration
    ctx.fillStyle = '#dff2ef';
    ctx.fillRect(0, 0, 960, 640);

    // Soft grounded shadow under the bottle
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.ellipse(480, 535, 118, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ceramic tumbler / bottle body
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.roundRect(388, 210, 184, 320, 28);
    ctx.fill();

    // Bottle subtle highlight strip
    ctx.fillStyle = '#149087';
    ctx.beginPath();
    ctx.roundRect(410, 226, 46, 288, 18);
    ctx.fill();

    // Label band
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(388, 305, 184, 112);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CONTOH', 480, 355);

    ctx.fillStyle = '#475569';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText('PRODUK 500 ML', 480, 388);

    // Neck ring
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(422, 184, 116, 28);

    // Cap
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(416, 112, 128, 76, 14);
    ctx.fill();

    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
