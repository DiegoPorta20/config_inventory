/** Largest logo or favicon accepted, measured on the decoded bytes. */
export const MAX_IMAGE_BYTES = 512 * 1024;

/** Longest base64 text that can decode to `MAX_IMAGE_BYTES`; lets the schema reject early. */
export const MAX_IMAGE_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;

export const IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

const DATA_URL = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Each check looks at the first bytes of the decoded file, so a label cannot disguise a payload. */
const SIGNATURES: Record<Exclude<ImageMimeType, 'image/svg+xml'>, (bytes: Buffer) => boolean> = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  'image/jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) =>
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP',
  'image/x-icon': (b) => b.subarray(0, 4).equals(Buffer.from('00000100', 'hex')),
};

/** SVG can carry script; images are shown through <img>, but reject the obvious vectors anyway. */
const UNSAFE_SVG = /<script|<foreignObject|<iframe|<!ENTITY|javascript:|\son[a-z]+\s*=/i;

export type ImageCheck =
  { ok: true; mimeType: ImageMimeType; bytes: number } | { ok: false; reason: string };

/** Checks type, size and content of an image sent as a base64 data URL. */
export function checkImageDataUrl(dataUrl: string): ImageCheck {
  const match = DATA_URL.exec(dataUrl);
  if (!match) return { ok: false, reason: 'Use a PNG, JPEG, WebP, SVG or ICO image.' };
  const mimeType = match[1] as ImageMimeType;
  const base64 = match[2] as string;
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return { ok: false, reason: 'Use a PNG, JPEG, WebP, SVG or ICO image.' };
  }
  if (base64.length % 4 !== 0) return { ok: false, reason: 'The image is not valid base64.' };

  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = (base64.length / 4) * 3 - padding;
  if (bytes > MAX_IMAGE_BYTES) {
    return { ok: false, reason: 'The image is too large (512 KB maximum).' };
  }

  const decoded = Buffer.from(base64, 'base64');
  if (mimeType === 'image/svg+xml') {
    const text = decoded.toString('utf8');
    if (!/<svg[\s>]/i.test(text) || UNSAFE_SVG.test(text)) {
      return { ok: false, reason: 'The SVG is not valid or contains active content.' };
    }
  } else if (!SIGNATURES[mimeType](decoded)) {
    return { ok: false, reason: 'The file content does not match its image type.' };
  }
  return { ok: true, mimeType, bytes };
}
