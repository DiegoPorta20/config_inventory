import { Injectable } from '@nestjs/common';
import { Clock } from '../../../../shared/application/clock.js';
import { UnitOfWork } from '../../../../shared/application/unit-of-work.js';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/domain/errors.js';
import { PlanRepository } from '../../../plans/application/ports/plan.repository.js';
import {
  defaultConfig,
  type CompanyConfig,
  type CompanyLimits,
} from '../../domain/company-config.js';
import type { Company, CompanyProfile, CompanyStatus } from '../../domain/company.js';
import { DEFAULT_GRACE_DAYS, normalizeSlug } from '../../domain/company.js';
import { isPastGrace } from '../../domain/subscription.js';
import { presentCompany, toProfile, type CompanyView } from '../company-view.js';
import { CompanyRepository, type CompanyChanges } from '../ports/company.repository.js';
import { InventoryLink, type ProvisionedAdmin } from '../ports/inventory-link.js';

export async function requireCompany(companies: CompanyRepository, id: number): Promise<Company> {
  const company = await companies.findById(id);
  if (!company) throw new NotFoundError('Company', id);
  return company;
}

@Injectable()
export class ListCompanies {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<CompanyView[]> {
    const today = this.clock.today();
    return (await this.companies.findAll()).map((company) => presentCompany(company, today));
  }
}

@Injectable()
export class GetCompany {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly clock: Clock,
  ) {}

  async execute(id: number): Promise<CompanyView<Company>> {
    return presentCompany(await requireCompany(this.companies, id), this.clock.today());
  }
}

/** A plan can be assigned only if it exists and is active (keeping the one a company already has). */
async function assertAssignablePlan(
  plans: PlanRepository,
  planId: number | null | undefined,
  currentPlanId: number | null,
): Promise<void> {
  if (planId === undefined || planId === null || planId === currentPlanId) return;
  const plan = await plans.findById(planId);
  if (!plan) throw new NotFoundError('Plan', planId);
  if (!plan.isActive) throw new ValidationError('The plan is inactive and cannot be assigned');
}

export interface CreateCompanyInput {
  slug: string;
  name: string;
  planId?: number | null;
  isTrial?: boolean;
  validUntil?: CalendarDate | null;
  graceDays?: number;
}

@Injectable()
export class CreateCompany {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly plans: PlanRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateCompanyInput): Promise<CompanyView<Company>> {
    const slug = normalizeSlug(input.slug);
    if (await this.companies.findBySlug(slug)) {
      throw new ConflictError('A company with this slug already exists');
    }
    await assertAssignablePlan(this.plans, input.planId, null);
    const name = input.name.trim();
    const company = await this.companies.create({
      slug,
      name,
      config: defaultConfig(name),
      planId: input.planId ?? null,
      isTrial: input.isTrial ?? false,
      validUntil: input.validUntil ?? null,
      graceDays: input.graceDays ?? DEFAULT_GRACE_DAYS,
    });
    return presentCompany(company, this.clock.today());
  }
}

export interface UpdateCompanyInput {
  name?: string;
  status?: CompanyStatus;
  planId?: number | null;
  isTrial?: boolean;
  validUntil?: CalendarDate | null;
  graceDays?: number;
  /** Explicit limits (null defers to the plan); only the keys present are changed. */
  limits?: Partial<CompanyLimits>;
}

@Injectable()
export class UpdateCompany {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly plans: PlanRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * Suspending records a MANUAL reason, which only the super administrator lifts. Reactivating is
   * refused while the subscription is past its grace period: it would be suspended again at once,
   * so register a payment or move the expiry date first. Moving the expiry date (or the grace days)
   * so the subscription is valid again lifts a SUBSCRIPTION_EXPIRED suspension, never a manual one.
   */
  async execute(id: number, input: UpdateCompanyInput): Promise<CompanyView<Company>> {
    const today = this.clock.today();
    await assertAssignablePlan(
      this.plans,
      input.planId,
      (await requireCompany(this.companies, id)).plan?.id ?? null,
    );

    return this.unitOfWork.run(async () => {
      const company = await this.companies.lockById(id);
      if (!company) throw new NotFoundError('Company', id);

      const terms = {
        isTrial: input.isTrial ?? company.isTrial,
        validUntil: input.validUntil === undefined ? company.validUntil : input.validUntil,
        graceDays: input.graceDays ?? company.graceDays,
      };
      const expired = isPastGrace(terms, today);
      if (input.status === 'ACTIVE' && expired) {
        throw new BusinessRuleError(
          'SUBSCRIPTION_EXPIRED',
          'The subscription has expired; register a payment or extend the expiry date first',
        );
      }

      const datesChanged = input.validUntil !== undefined || input.graceDays !== undefined;
      const lifted =
        input.status === undefined &&
        datesChanged &&
        !expired &&
        company.status === 'SUSPENDED' &&
        company.suspendedReason === 'SUBSCRIPTION_EXPIRED';

      const updated = await this.companies.update(id, {
        name: input.name?.trim(),
        planId: input.planId,
        isTrial: input.isTrial,
        validUntil: input.validUntil,
        graceDays: input.graceDays,
        ...(input.limits
          ? {
              config: {
                ...company.config,
                limits: {
                  maxUsers:
                    input.limits.maxUsers === undefined
                      ? company.config.limits.maxUsers
                      : input.limits.maxUsers,
                  maxProducts:
                    input.limits.maxProducts === undefined
                      ? company.config.limits.maxProducts
                      : input.limits.maxProducts,
                },
              },
            }
          : {}),
        ...(input.status === 'SUSPENDED' ? { status: 'SUSPENDED', suspendedReason: 'MANUAL' } : {}),
        ...(input.status === 'ACTIVE' || lifted ? { status: 'ACTIVE', suspendedReason: null } : {}),
      } as CompanyChanges);
      return presentCompany(updated, today);
    });
  }
}
@Injectable()
export class UpdateCompanyConfig {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly clock: Clock,
  ) {}

  async execute(id: number, config: CompanyConfig): Promise<CompanyView<Company>> {
    await requireCompany(this.companies, id);
    const updated = await this.companies.update(id, { config });
    return presentCompany(updated, this.clock.today());
  }
}

@Injectable()
export class SetCompanyImage {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    id: number,
    kind: 'logo' | 'favicon',
    dataUrl: string | null,
  ): Promise<CompanyView<Company>> {
    await requireCompany(this.companies, id);
    const updated = await this.companies.update(
      id,
      kind === 'logo' ? { logoDataUrl: dataUrl } : { faviconDataUrl: dataUrl },
    );
    return presentCompany(updated, this.clock.today());
  }
}

@Injectable()
export class ProvisionCompanyAdmin {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly inventory: InventoryLink,
  ) {}

  async execute(
    id: number,
    input: { email: string; name: string; password: string },
  ): Promise<ProvisionedAdmin> {
    await requireCompany(this.companies, id);
    return this.inventory.createAdmin(id, input);
  }
}

@Injectable()
export class GetCompanyProfile {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly clock: Clock,
  ) {}

  async bySlug(slug: string): Promise<CompanyProfile> {
    const company = await this.companies.findBySlug(normalizeSlug(slug));
    if (!company) throw new NotFoundError('Company', slug);
    return toProfile(company, this.clock.today());
  }

  async byId(id: number): Promise<CompanyProfile> {
    return toProfile(await requireCompany(this.companies, id), this.clock.today());
  }
}
