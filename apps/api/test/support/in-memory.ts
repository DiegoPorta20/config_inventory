import { Clock } from '../../src/shared/application/clock.js';
import { UnitOfWork } from '../../src/shared/application/unit-of-work.js';
import type { CalendarDate } from '../../src/shared/domain/calendar-date.js';
import {
  CompanyRepository,
  type CompanyChanges,
  type NewCompany,
} from '../../src/modules/companies/application/ports/company.repository.js';
import { defaultConfig } from '../../src/modules/companies/domain/company-config.js';
import type {
  Company,
  CompanySummary,
  PlanSnapshot,
} from '../../src/modules/companies/domain/company.js';
import {
  PaymentRepository,
  type NewPayment,
} from '../../src/modules/payments/application/ports/payment.repository.js';
import type { Payment } from '../../src/modules/payments/domain/payment.js';
import {
  PlanRepository,
  type NewPlan,
  type PlanChanges,
} from '../../src/modules/plans/application/ports/plan.repository.js';
import type { Plan } from '../../src/modules/plans/domain/plan.js';

export class FakeClock extends Clock {
  constructor(private day: CalendarDate) {
    super();
  }
  today(): CalendarDate {
    return this.day;
  }
  set(day: CalendarDate): void {
    this.day = day;
  }
}

export class PassThroughUnitOfWork extends UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
}

export function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 1,
    slug: 'acme',
    name: 'Acme',
    status: 'ACTIVE',
    suspendedReason: null,
    config: defaultConfig('Acme'),
    plan: null,
    isTrial: false,
    validUntil: null,
    graceDays: 5,
    hasLogo: false,
    hasFavicon: false,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    logoDataUrl: null,
    faviconDataUrl: null,
    ...overrides,
  };
}

export class InMemoryCompanyRepository extends CompanyRepository {
  readonly rows = new Map<number, Company>();
  /** Every update, in order, to assert which companies a use case touched. */
  readonly updates: Array<{ id: number; changes: CompanyChanges }> = [];

  constructor(
    companies: Company[] = [],
    private readonly plans: Map<number, PlanSnapshot> = new Map(),
  ) {
    super();
    for (const company of companies) this.rows.set(company.id, company);
  }

  async findAll(): Promise<CompanySummary[]> {
    return [...this.rows.values()];
  }
  async findById(id: number): Promise<Company | null> {
    return this.rows.get(id) ?? null;
  }
  async lockById(id: number): Promise<Company | null> {
    return this.rows.get(id) ?? null;
  }
  async findBySlug(slug: string): Promise<Company | null> {
    return [...this.rows.values()].find((c) => c.slug === slug) ?? null;
  }
  async findActiveWithExpiry(): Promise<CompanySummary[]> {
    return [...this.rows.values()].filter((c) => c.status === 'ACTIVE' && c.validUntil !== null);
  }
  async create(input: NewCompany): Promise<Company> {
    const id = input.id ?? this.rows.size + 1;
    const company = makeCompany({
      id,
      slug: input.slug,
      name: input.name,
      config: input.config,
      plan: input.planId ? (this.plans.get(input.planId) ?? null) : null,
      isTrial: input.isTrial ?? false,
      validUntil: input.validUntil ?? null,
      graceDays: input.graceDays ?? 5,
    });
    this.rows.set(id, company);
    return company;
  }
  async update(id: number, changes: CompanyChanges): Promise<Company> {
    this.updates.push({ id, changes });
    const current = this.rows.get(id);
    if (!current) throw new Error(`No company ${id}`);
    const { planId, ...rest } = changes;
    const defined = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const next: Company = {
      ...current,
      ...defined,
      ...(planId === undefined
        ? {}
        : { plan: planId === null ? null : (this.plans.get(planId) ?? null) }),
    };
    this.rows.set(id, next);
    return next;
  }
}

export class InMemoryPaymentRepository extends PaymentRepository {
  readonly rows: Payment[] = [];
  async create(payment: NewPayment): Promise<Payment> {
    const saved: Payment = { ...payment, id: this.rows.length + 1, createdAt: new Date() };
    this.rows.push(saved);
    return saved;
  }
  async findByCompany(companyId: number): Promise<Payment[]> {
    return this.rows.filter((p) => p.companyId === companyId).reverse();
  }
}

export class InMemoryPlanRepository extends PlanRepository {
  readonly rows = new Map<number, Plan>();
  add(plan: Partial<Plan> & { id: number; name: string }): Plan {
    const full: Plan = {
      description: null,
      priceMonthlyPen: 0,
      maxUsers: null,
      maxProducts: null,
      isActive: true,
      companyCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...plan,
    };
    this.rows.set(full.id, full);
    return full;
  }
  async findAll(): Promise<Plan[]> {
    return [...this.rows.values()];
  }
  async findById(id: number): Promise<Plan | null> {
    return this.rows.get(id) ?? null;
  }
  async create(plan: NewPlan): Promise<Plan> {
    return this.add({ id: this.rows.size + 1, ...plan });
  }
  async update(id: number, changes: PlanChanges): Promise<Plan> {
    const current = this.rows.get(id);
    if (!current) throw new Error(`No plan ${id}`);
    return this.add({ ...current, ...changes });
  }
  async delete(id: number): Promise<void> {
    this.rows.delete(id);
  }
}
