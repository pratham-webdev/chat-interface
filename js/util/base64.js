// Binary data in a JSON backup.

/** ArrayBuffer → base64. */
export function toBase64(buffer) {
  return new Promise((resolve, reject) => {
    const r = new FileReader(); // much faster than building the string by hand
    r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(new Blob([buffer]));
  });
}

/** base64 → ArrayBuffer, or null if it isn't valid. */
export function fromBase64(text) {
  let bin;
  try { bin = typeof text === 'string' ? atob(text) : null; } catch { return null; }
  if (bin === null) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
