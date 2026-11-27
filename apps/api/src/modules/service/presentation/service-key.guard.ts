import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ENV, type Env } from '../../../config/env.js';
import { UnauthorizedError } from '../../../shared/domain/errors.js';
import { secureCompare } from '../../../shared/infrastructure/secure-compare.js';

/** Authenticates server-to-server calls from the inventory app with a shared secret. */
@Injectable()
export class ServiceKeyGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers['x-service-key'];
    // A repeated header arrives as an array; only a single value can be the key.
    const provided = typeof header === 'string' ? header : '';
    if (!secureCompare(provided, this.env.SERVICE_API_KEY)) {
      throw new UnauthorizedError('Invalid service key');
    }
    return true;
  }
}
