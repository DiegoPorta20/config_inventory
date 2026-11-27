import { Injectable } from '@nestjs/common';
import { Clock } from '../../../../shared/application/clock.js';
import { UnitOfWork } from '../../../../shared/application/unit-of-work.js';
import { isPastGrace } from '../../domain/subscription.js';
import { CompanyRepository } from '../ports/company.repository.js';

/** Persists the suspension of every ACTIVE company whose grace period is over. */
@Injectable()
export class SuspendExpiredCompanies {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** Returns the ids of the companies suspended by this run. */
  async execute(): Promise<number[]> {
    const today = this.clock.today();
    const candidates = (await this.companies.findActiveWithExpiry()).filter((company) =>
      isPastGrace(company, today),
    );

    const suspended: number[] = [];
    for (const { id } of candidates) {
      // Re-read under a lock: a payment may have been registered since the list was loaded.
      const done = await this.unitOfWork.run(async () => {
        const current = await this.companies.lockById(id);
        if (!current || current.status !== 'ACTIVE' || !isPastGrace(current, today)) return false;
        await this.companies.update(id, {
          status: 'SUSPENDED',
          suspendedReason: 'SUBSCRIPTION_EXPIRED',
        });
        return true;
      });
      if (done) suspended.push(id);
    }
    return suspended;
  }
}
