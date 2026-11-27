import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { Env } from '../../src/config/env.js';
import {
  checkImageDataUrl,
  MAX_IMAGE_BYTES,
} from '../../src/modules/companies/domain/image-data-url.js';
import { setImageSchema } from '../../src/modules/companies/presentation/companies.schemas.js';
import { ServiceKeyGuard } from '../../src/modules/service/presentation/service-key.guard.js';
import { secureCompare } from '../../src/shared/infrastructure/secure-compare.js';
import { requestLogger } from '../../src/shared/presentation/request-logger.js';

describe('secureCompare', () => {
  it('matches equal strings only', () => {
    expect(secureCompare('abc', 'abc')).toBe(true);
    expect(secureCompare('abc', 'abd')).toBe(false);
    expect(secureCompare('abc', 'abcd')).toBe(false); // different length: no throw
    expect(secureCompare('', 'abc')).toBe(false);
    expect(secureCompare('ñandú', 'ñandú')).toBe(true);
  });
});

describe('ServiceKeyGuard', () => {
  const KEY = 'k'.repeat(40);
  const guard = new ServiceKeyGuard({ SERVICE_API_KEY: KEY } as Env);
  const contextWith = (header: string | string[] | undefined) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ headers: { 'x-service-key': header } }) }),
    }) as unknown as ExecutionContext;

  it('accepts the right key', () => {
    expect(guard.canActivate(contextWith(KEY))).toBe(true);
  });

  it.each([undefined, '', 'wrong', KEY + 'x', KEY.slice(1), [KEY, KEY]])('rejects %j', (header) => {
    expect(() => guard.canActivate(contextWith(header))).toThrowError(/Invalid service key/);
  });
});

const b64 = (bytes: Buffer) => bytes.toString('base64');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
const dataUrl = (mime: string, bytes: Buffer) => `data:${mime};base64,${b64(bytes)}`;

describe('checkImageDataUrl', () => {
  it('accepts each allowed type with matching content', () => {
    const jpeg = Buffer.from('ffd8ffe000104a464946', 'hex');
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
    const ico = Buffer.from('000001000100', 'hex');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>');
    expect(checkImageDataUrl(dataUrl('image/png', PNG)).ok).toBe(true);
    expect(checkImageDataUrl(dataUrl('image/jpeg', jpeg)).ok).toBe(true);
    expect(checkImageDataUrl(dataUrl('image/webp', webp)).ok).toBe(true);
    expect(checkImageDataUrl(dataUrl('image/x-icon', ico)).ok).toBe(true);
    expect(checkImageDataUrl(dataUrl('image/svg+xml', svg)).ok).toBe(true);
  });

  it('rejects other mime types and malformed urls', () => {
    expect(checkImageDataUrl(dataUrl('image/gif', PNG)).ok).toBe(false);
    expect(checkImageDataUrl(dataUrl('text/html', Buffer.from('<html>'))).ok).toBe(false);
    expect(checkImageDataUrl('https://example.com/a.png').ok).toBe(false);
    expect(checkImageDataUrl('data:image/png;base64,').ok).toBe(false);
    expect(checkImageDataUrl('data:image/png;utf8,abc').ok).toBe(false);
    expect(checkImageDataUrl('data:image/png;base64,abc').ok).toBe(false); // bad padding
  });

  it('rejects content that does not match its declared type', () => {
    expect(checkImageDataUrl(dataUrl('image/jpeg', PNG)).ok).toBe(false);
    expect(checkImageDataUrl(dataUrl('image/png', Buffer.from('<svg></svg>'))).ok).toBe(false);
  });

  it('rejects SVG with active content', () => {
    for (const bad of [
      '<svg><script>alert(1)</script></svg>',
      '<svg onload="x()"></svg>',
      '<svg><foreignObject/></svg>',
      '<svg><a href="javascript:x()"/></svg>',
      '<html></html>',
    ]) {
      expect(checkImageDataUrl(dataUrl('image/svg+xml', Buffer.from(bad))).ok).toBe(false);
    }
  });

  it('enforces 512 KB on the decoded size', () => {
    const exactly = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES - PNG.length)]);
    const over = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES - PNG.length + 1)]);
    expect(checkImageDataUrl(dataUrl('image/png', exactly))).toMatchObject({
      ok: true,
      bytes: MAX_IMAGE_BYTES,
    });
    expect(checkImageDataUrl(dataUrl('image/png', over)).ok).toBe(false);
  });

  it('is applied by the request schema, null clears the image', () => {
    expect(setImageSchema.safeParse({ dataUrl: dataUrl('image/png', PNG) }).success).toBe(true);
    expect(setImageSchema.safeParse({ dataUrl: null }).success).toBe(true);
    expect(setImageSchema.safeParse({ dataUrl: dataUrl('image/gif', PNG) }).success).toBe(false);
    const huge = dataUrl('image/png', Buffer.alloc(MAX_IMAGE_BYTES * 2));
    expect(setImageSchema.safeParse({ dataUrl: huge }).success).toBe(false);
  });
});

describe('requestLogger', () => {
  it('logs method, path, status and duration without secrets', () => {
    const lines: string[] = [];
    let finish: () => void = () => {};
    let clock = 1000;
    const middleware = requestLogger(
      { log: (m) => lines.push(m), warn: (m) => lines.push(`WARN ${m}`) },
      () => clock,
    );
    const request = {
      method: 'POST',
      originalUrl: '/api/companies/1/payments?token=SECRETQUERY',
      ip: '10.0.0.1',
      headers: {
        cookie: 'config_access=SECRETCOOKIE',
        authorization: 'Bearer SECRETBEARER',
        'x-service-key': 'SECRETKEY',
      },
      body: { password: 'SECRETBODY' },
    };
    const response = {
      statusCode: 201,
      on: (_event: string, handler: () => void) => {
        finish = handler;
      },
    };
    let nexted = false;
    middleware(request as never, response as never, () => (nexted = true));
    clock = 1042;
    finish();

    expect(nexted).toBe(true);
    expect(lines).toEqual(['POST /api/companies/1/payments 201 42ms ip=10.0.0.1']);
    expect(lines.join('\n')).not.toMatch(/SECRET/);
  });
});
