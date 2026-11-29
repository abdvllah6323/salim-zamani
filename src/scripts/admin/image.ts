// Shrinks a phone photo (often 5–10 MB) to a sharp ~150–400 KB image on the
// phone itself before upload. The furniture is never edited: only resized.
const MAX_IN = 40 * 1024 * 1024;
const TARGET = 900 * 1024; // bucket limit is 1 MB

export async function compress(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new Error(`"${file.name.slice(0, 40)}" is not a photo.`);
  }
  if (file.size > MAX_IN) throw new Error('That photo is too large (over 40 MB).');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error("This phone can't read that photo format. Try taking it again, or pick a JPG.");
  }
  let max = 1800;
  let q = 0.84;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false })!;
  for (let i = 0; i < 6; i++) {
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', q));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q)); // older iPhones
    if (blob && blob.size <= TARGET) { bmp.close(); return blob; }
    max = Math.round(max * 0.85);
    q = Math.max(0.6, q - 0.06);
  }
  bmp.close();
  throw new Error("That photo couldn't be made small enough. Try another photo.");
}
