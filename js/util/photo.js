// Gets a picked photo ready to keep: small enough for the browser's storage, and without the
// hidden details (such as where it was taken) that cameras put in the file.
const MAX_SIDE = 1600;
const MAX_PNG = 700 * 1024;
const MAX_GIF = 8 * 1024 * 1024;

const fail = (code) => Object.assign(new Error(code), { code });
const encode = (canvas, type, quality) => new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });

/** File → { kind, width, height, type, data }. Throws BAD_PHOTO if the browser can't show it. */
export async function preparePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch { throw fail('BAD_PHOTO'); }
    const { naturalWidth: w, naturalHeight: h } = img; // already turned the right way up
    if (!w || !h) throw fail('BAD_PHOTO');
    // Redrawing would stop a GIF's animation, so it's kept as it is.
    if (file.type === 'image/gif') {
      if (file.size > MAX_GIF) throw fail('MEDIA_TOO_BIG');
      if (Math.max(w, h) <= 20000) return { kind: 'photo', width: w, height: h, type: 'image/gif', data: await file.arrayBuffer() };
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw fail('BAD_PHOTO');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // Screenshots and drawings stay sharp (and see-through) as PNG while that's small; photos become JPEG.
    let blob = file.type === 'image/jpeg' ? null : await encode(canvas, 'image/png');
    if (!blob || blob.size > MAX_PNG) {
      ctx.globalCompositeOperation = 'destination-over'; // JPEG has no transparency: put white behind
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      blob = await encode(canvas, 'image/jpeg', .84);
    }
    if (!blob) throw fail('BAD_PHOTO');
    return { kind: 'photo', width: canvas.width, height: canvas.height, type: blob.type, data: await blob.arrayBuffer() };
  } finally {
    URL.revokeObjectURL(url);
  }
}
