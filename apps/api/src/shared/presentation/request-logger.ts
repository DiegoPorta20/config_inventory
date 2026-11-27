import type { NextFunction, Request, Response } from 'express';

export interface LogSink {
  log(message: string): void;
  warn(message: string): void;
}

/**
 * Logs one line per request: method, path, status, duration and client IP. Cookies, authorization,
 * x-service-key, the query string and bodies are never read, because they carry session tokens,
 * service keys, passwords and base64 images.
 */
export function requestLogger(sink: LogSink, now: () => number = Date.now) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const startedAt = now();
    response.on('finish', () => {
      const path = (request.originalUrl ?? request.url).split('?')[0];
      const status = response.statusCode;
      const line = `${request.method} ${path} ${status} ${now() - startedAt}ms ip=${request.ip ?? '-'}`;
      if (status >= 500) sink.warn(line);
      else sink.log(line);
    });
    next();
  };
}
