/** Same limit as the API: 512 KB measured on the decoded image. */
export const MAX_IMAGE_BYTES = 512 * 1024;

/** Size in bytes of the file a base64 data URL decodes to, or null when it is not a base64 data URL. */
export function dataUrlDecodedBytes(dataUrl: string): number | null {
  const match = /^data:[^;,]+;base64,([A-Za-z0-9+/]*)(={0,2})$/.exec(dataUrl);
  if (!match) return null;
  const base64 = match[1] ?? '';
  const padding = (match[2] ?? '').length;
  if ((base64.length + padding) % 4 !== 0) return null;
  return ((base64.length + padding) / 4) * 3 - padding;
}

/** Spanish error message when the data URL is not a valid image within the size limit; null when fine. */
export function validateImageDataUrl(dataUrl: string): string | null {
  const bytes = dataUrlDecodedBytes(dataUrl);
  if (bytes === null) return 'No se pudo procesar la imagen.';
  if (bytes > MAX_IMAGE_BYTES) return 'La imagen es demasiado pesada (máximo 512 KB).';
  return null;
}

/** Reads an image file, downscales it so its longest side is at most `maxSide`, and returns a PNG data URL. */
export async function imageToDataUrl(file: File, maxSide: number): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error('Usa una imagen PNG, JPG o WebP.');
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/png');
  const problem = validateImageDataUrl(dataUrl);
  if (problem) throw new Error(problem);
  return dataUrl;
}
