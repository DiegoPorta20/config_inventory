import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, type Env } from '../../../config/env.js';
import { SuspendExpiredCompanies } from '../application/use-cases/subscription-use-cases.js';

export const SUBSCRIPTION_JOB_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Suspends companies whose subscription and grace period are over: once at startup, then every
 * hour. The profile served to inventory already reports an expired company as SUSPENDED, so this
 * only persists that decision (and its reason) so the admin screens agree. It never runs in tests,
 * and several instances running it at once is harmless because each suspension re-checks under a lock.
 */
@Injectable()
export class SubscriptionExpiryJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SubscriptionExpiryJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly suspendExpired: SuspendExpiredCompanies,
    @Inject(ENV) private readonly env: Pick<Env, 'NODE_ENV'>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test' || this.timer) return;
    void this.runOnce();
    this.timer = setInterval(() => void this.runOnce(), SUBSCRIPTION_JOB_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One pass; skipped while a previous pass is still running. Never throws. */
  async runOnce(): Promise<number[]> {
    if (this.running) return [];
    this.running = true;
    try {
      const suspended = await this.suspendExpired.execute();
      if (suspended.length > 0) {
        this.logger.log(
          `Suspended ${suspended.length} company(ies) with an expired subscription: ${suspended.join(', ')}`,
        );
      }
      return suspended;
    } catch (error) {
      this.logger.error(
        `Expiry check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    } finally {
      this.running = false;
    }
  }
}
