import { describe, expect, it } from 'vitest';
import { toProfile } from '../../src/modules/companies/application/company-view.js';
import {
  CreateCompany,
  GetCompanyProfile,
  UpdateCompany,
} from '../../src/modules/companies/application/use-cases/company-use-cases.js';
import { SuspendExpiredCompanies } from '../../src/modules/companies/application/use-cases/subscription-use-cases.js';
import { SubscriptionExpiryJob } from '../../src/modules/companies/infrastructure/subscription-expiry.job.js';
import { RegisterPayment } from '../../src/modules/payments/application/use-cases/payment-use-cases.js';
import {
  FakeClock,
  InMemoryCompanyRepository,
  InMemoryPaymentRepository,
  InMemoryPlanRepository,
  PassThroughUnitOfWork,
  makeCompany,
} from '../support/in-memory.js';

const PAYMENT = {
  amountPen: 100,
  method: 'YAPE' as const,
  reference: null,
  paidAt: null,
  periodMonths: 1,
  note: null,
};

function setup(today: string, companies = [makeCompany()]) {
  const clock = new FakeClock(today);
  const plans = new InMemoryPlanRepository();
  const repo = new InMemoryCompanyRepository(companies);
  const payments = new InMemoryPaymentRepository();
  const uow = new PassThroughUnitOfWork();
  return {
    clock,
    plans,
    repo,
    payments,
    uow,
    register: new RegisterPayment(repo, payments, uow, clock),
    suspend: new SuspendExpiredCompanies(repo, uow, clock),
    update: new UpdateCompany(repo, plans, uow, clock),
  };
}

describe('SuspendExpiredCompanies (expiry job logic)', () => {
  const expired = makeCompany({ id: 1, slug: 'expired', validUntil: '2026-06-10' });
  const inGrace = makeCompany({ id: 2, slug: 'grace', validUntil: '2026-06-12' });
  const noExpiry = makeCompany({ id: 3, slug: 'forever', validUntil: null });
  const manual = makeCompany({
    id: 4,
    slug: 'manual',
    status: 'SUSPENDED',
    suspendedReason: 'MANUAL',
    validUntil: '2026-01-01',
  });
  const legacy = makeCompany({
    id: 5,
    slug: 'legacy',
    status: 'SUSPENDED',
    suspendedReason: null,
    validUntil: '2026-01-01',
  });

  it('suspends only ACTIVE companies past their grace and leaves manual ones untouched', async () => {
    const ctx = setup('2026-06-16', [expired, inGrace, noExpiry, manual, legacy]);
    const done = await ctx.suspend.execute();

    expect(done).toEqual([1]);
    expect(ctx.repo.rows.get(1)).toMatchObject({
      status: 'SUSPENDED',
      suspendedReason: 'SUBSCRIPTION_EXPIRED',
    });
    expect(ctx.repo.rows.get(2)?.status).toBe('ACTIVE');
    expect(ctx.repo.rows.get(3)?.status).toBe('ACTIVE');
    // Manual and legacy suspensions are never rewritten (no update call at all).
    expect(ctx.repo.updates.map((u) => u.id)).toEqual([1]);
    expect(ctx.repo.rows.get(4)?.suspendedReason).toBe('MANUAL');
    expect(ctx.repo.rows.get(5)?.suspendedReason).toBeNull();
  });

  it('does nothing on the last day of grace, acts the day after', async () => {
    const ctx = setup('2026-06-15', [expired]);
    expect(await ctx.suspend.execute()).toEqual([]);
    ctx.clock.set('2026-06-16');
    expect(await ctx.suspend.execute()).toEqual([1]);
  });

  it('skips a company that was paid between listing and locking', async () => {
    const ctx = setup('2026-06-16', [expired]);
    const original = ctx.repo.lockById.bind(ctx.repo);
    ctx.repo.lockById = async (id: number) => {
      // Simulates a payment landing right after the candidate list was read.
      ctx.repo.rows.set(id, { ...ctx.repo.rows.get(id)!, validUntil: '2026-07-10' });
      return original(id);
    };
    expect(await ctx.suspend.execute()).toEqual([]);
    expect(ctx.repo.rows.get(1)?.status).toBe('ACTIVE');
  });
});

describe('SubscriptionExpiryJob', () => {
  it('never schedules or runs when NODE_ENV=test', () => {
    let runs = 0;
    const job = new SubscriptionExpiryJob(
      { execute: async () => (runs++, []) } as unknown as SuspendExpiredCompanies,
      { NODE_ENV: 'test' },
    );
    job.onApplicationBootstrap();
    expect(runs).toBe(0);
    expect((job as unknown as { timer: unknown }).timer).toBeNull();
  });

  it('runs once at startup and schedules the hourly run outside tests', async () => {
    let runs = 0;
    const job = new SubscriptionExpiryJob(
      { execute: async () => (runs++, []) } as unknown as SuspendExpiredCompanies,
      { NODE_ENV: 'production' },
    );
    job.onApplicationBootstrap();
    await Promise.resolve();
    expect(runs).toBe(1);
    expect((job as unknown as { timer: unknown }).timer).not.toBeNull();
    job.onApplicationShutdown();
    expect((job as unknown as { timer: unknown }).timer).toBeNull();
  });

  it('swallows failures so the interval keeps going', async () => {
    const job = new SubscriptionExpiryJob(
      {
        execute: async () => {
          throw new Error('db down');
        },
      } as unknown as SuspendExpiredCompanies,
      { NODE_ENV: 'production' },
    );
    await expect(job.runOnce()).resolves.toEqual([]);
  });
});

describe('RegisterPayment', () => {
  it('extends from today when validUntil is in the past, clears trial', async () => {
    const ctx = setup('2026-06-01', [makeCompany({ validUntil: '2026-01-10', isTrial: true })]);
    const { company, payment } = await ctx.register.execute(1, { ...PAYMENT, periodMonths: 2 }, 7);
    expect(company.validUntil).toBe('2026-08-01');
    expect(company.isTrial).toBe(false);
    expect(payment).toMatchObject({ companyId: 1, createdBy: 7, paidAt: '2026-06-01' });
  });

  it('extends from the current validUntil when it is in the future', async () => {
    const ctx = setup('2026-06-01', [makeCompany({ validUntil: '2026-06-20' })]);
    const { company } = await ctx.register.execute(1, PAYMENT, 7);
    expect(company.validUntil).toBe('2026-07-20');
  });

  it('extends from today when validUntil is null', async () => {
    const ctx = setup('2026-06-01');
    const { company } = await ctx.register.execute(1, { ...PAYMENT, periodMonths: 12 }, 7);
    expect(company.validUntil).toBe('2027-06-01');
  });

  it('reactivates a company suspended by expiry', async () => {
    const ctx = setup('2026-06-20', [
      makeCompany({
        status: 'SUSPENDED',
        suspendedReason: 'SUBSCRIPTION_EXPIRED',
        validUntil: '2026-06-01',
      }),
    ]);
    const { company } = await ctx.register.execute(1, PAYMENT, 7);
    expect(company.status).toBe('ACTIVE');
    expect(company.suspendedReason).toBeNull();
    expect(company.validUntil).toBe('2026-07-20');
  });

  it('never reactivates a manual suspension (but still extends)', async () => {
    const ctx = setup('2026-06-20', [
      makeCompany({ status: 'SUSPENDED', suspendedReason: 'MANUAL', validUntil: '2026-06-01' }),
    ]);
    const { company } = await ctx.register.execute(1, PAYMENT, 7);
    expect(company.status).toBe('SUSPENDED');
    expect(company.suspendedReason).toBe('MANUAL');
    expect(company.validUntil).toBe('2026-07-20');
  });

  it('serves a company lazily suspended (job not run yet) as ACTIVE after paying', async () => {
    const ctx = setup('2026-06-20', [makeCompany({ validUntil: '2026-06-01' })]);
    const { company } = await ctx.register.execute(1, PAYMENT, 7);
    expect(company.status).toBe('ACTIVE');
  });

  it('rejects future payment dates and unknown companies', async () => {
    const ctx = setup('2026-06-01');
    await expect(
      ctx.register.execute(1, { ...PAYMENT, paidAt: '2026-06-02' }, 7),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(ctx.register.execute(99, PAYMENT, 7)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(ctx.payments.rows).toHaveLength(0);
  });
});

describe('UpdateCompany', () => {
  it('assigns an active plan, whose limits then apply until the company sets its own', async () => {
    const ctx = setup('2026-06-01');
    ctx.plans.add({ id: 5, name: 'Pro', maxUsers: 10, maxProducts: 500 });
    const repo = new InMemoryCompanyRepository(
      [makeCompany()],
      new Map([[5, { id: 5, name: 'Pro', maxUsers: 10, maxProducts: 500 }]]),
    );
    const update = new UpdateCompany(repo, ctx.plans, ctx.uow, ctx.clock);

    const withPlan = await update.execute(1, { planId: 5 });
    expect(withPlan.effectiveLimits).toEqual({ maxUsers: 10, maxProducts: 500 });
    expect(withPlan.config.limits).toEqual({ maxUsers: null, maxProducts: null });

    const explicit = await update.execute(1, { limits: { maxUsers: 2 } });
    expect(explicit.effectiveLimits).toEqual({ maxUsers: 2, maxProducts: 500 });

    const reset = await update.execute(1, { limits: { maxUsers: null } });
    expect(reset.effectiveLimits).toEqual({ maxUsers: 10, maxProducts: 500 });

    const unplanned = await update.execute(1, { planId: null });
    expect(unplanned.effectiveLimits).toEqual({ maxUsers: null, maxProducts: null });
  });

  it('rejects unknown and inactive plans', async () => {
    const ctx = setup('2026-06-01');
    ctx.plans.add({ id: 6, name: 'Old', isActive: false });
    await expect(ctx.update.execute(1, { planId: 99 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(ctx.update.execute(1, { planId: 6 })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('suspends manually and refuses to reactivate an expired subscription', async () => {
    const ctx = setup('2026-06-20', [makeCompany({ validUntil: '2026-06-01' })]);
    await expect(ctx.update.execute(1, { status: 'ACTIVE' })).rejects.toMatchObject({
      code: 'SUBSCRIPTION_EXPIRED',
    });
    const suspended = await ctx.update.execute(1, { status: 'SUSPENDED' });
    expect(suspended.suspendedReason).toBe('MANUAL');
    // Moving the date forward together with the status works.
    const fixed = await ctx.update.execute(1, { status: 'ACTIVE', validUntil: '2026-07-30' });
    expect(fixed.status).toBe('ACTIVE');
  });

  it('lifts an expiry suspension when the date moves forward, but not a manual one', async () => {
    const expiry = setup('2026-06-20', [
      makeCompany({
        status: 'SUSPENDED',
        suspendedReason: 'SUBSCRIPTION_EXPIRED',
        validUntil: '2026-06-01',
      }),
    ]);
    expect((await expiry.update.execute(1, { validUntil: '2026-07-30' })).status).toBe('ACTIVE');

    const manual = setup('2026-06-20', [
      makeCompany({ status: 'SUSPENDED', suspendedReason: 'MANUAL', validUntil: '2026-06-01' }),
    ]);
    expect((await manual.update.execute(1, { validUntil: '2026-07-30' })).status).toBe('SUSPENDED');
  });
});

describe('CreateCompany', () => {
  it('defaults to an active, never-expiring company with all modules', async () => {
    const ctx = setup('2026-06-01', []);
    const create = new CreateCompany(ctx.repo, ctx.plans, ctx.clock);
    const company = await create.execute({ slug: 'New-Co', name: ' New Co ' });
    expect(company).toMatchObject({
      slug: 'new-co',
      name: 'New Co',
      validUntil: null,
      graceDays: 5,
    });
    expect(company.config.modules).toEqual(expect.arrayContaining(['warehouses', 'audit']));
    await expect(create.execute({ slug: 'new-co', name: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });
});

describe('company profile served to inventory', () => {
  it('has the contract shape, with a lazily expired company as SUSPENDED', async () => {
    const company = makeCompany({
      plan: { id: 1, name: 'Pro', maxUsers: 10, maxProducts: 500 },
      validUntil: '2026-06-10',
      isTrial: true,
    });
    const profile = toProfile(company, '2026-06-16');
    expect(profile.status).toBe('SUSPENDED');
    expect(profile.config.limits).toEqual({ maxUsers: 10, maxProducts: 500 });
    expect(profile.subscription).toEqual({
      planName: 'Pro',
      isTrial: true,
      validUntil: '2026-06-10',
      graceUntil: '2026-06-15',
    });
    expect(toProfile(company, '2026-06-15').status).toBe('ACTIVE');
  });

  it('reports nulls for a company without plan or expiry', () => {
    const profile = toProfile(makeCompany(), '2026-06-16');
    expect(profile.subscription).toEqual({
      planName: null,
      isTrial: false,
      validUntil: null,
      graceUntil: null,
    });
    expect(profile.config.limits).toEqual({ maxUsers: null, maxProducts: null });
  });

  it('looks companies up by slug and id', async () => {
    const ctx = setup('2026-06-01');
    const profiles = new GetCompanyProfile(ctx.repo, ctx.clock);
    expect((await profiles.bySlug(' ACME ')).id).toBe(1);
    expect((await profiles.byId(1)).slug).toBe('acme');
    await expect(profiles.bySlug('nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
