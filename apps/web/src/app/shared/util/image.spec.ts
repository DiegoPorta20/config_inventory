import { MAX_IMAGE_BYTES, dataUrlDecodedBytes, validateImageDataUrl } from './image';

/** A base64 data URL whose decoded payload is exactly `bytes` long. */
function dataUrlOf(bytes: number, mime = 'image/png'): string {
  return `data:${mime};base64,${btoa('\x01'.repeat(bytes))}`;
}

describe('dataUrlDecodedBytes', () => {
  it('counts decoded bytes, with and without padding', () => {
    expect(dataUrlDecodedBytes(dataUrlOf(3))).toBe(3);
    expect(dataUrlDecodedBytes(dataUrlOf(4))).toBe(4);
    expect(dataUrlDecodedBytes(dataUrlOf(5))).toBe(5);
    expect(dataUrlDecodedBytes(dataUrlOf(0))).toBe(0);
  });

  it('returns null when it is not a base64 data URL', () => {
    expect(dataUrlDecodedBytes('hola')).toBeNull();
    expect(dataUrlDecodedBytes('data:image/png,abc')).toBeNull();
    expect(dataUrlDecodedBytes('data:image/png;base64,abc')).toBeNull();
  });
});

describe('validateImageDataUrl', () => {
  it('accepts an image at the 512 KB limit', () => {
    expect(validateImageDataUrl(dataUrlOf(MAX_IMAGE_BYTES))).toBeNull();
  });

  it('rejects an image one byte over the limit with a clear message', () => {
    expect(validateImageDataUrl(dataUrlOf(MAX_IMAGE_BYTES + 1))).toBe(
      'La imagen es demasiado pesada (máximo 512 KB).',
    );
  });

  it('rejects malformed data', () => {
    expect(validateImageDataUrl('nope')).toBe('No se pudo procesar la imagen.');
  });
});
