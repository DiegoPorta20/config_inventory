import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { loadEnv } from '../src/config/env.js';
import { ScryptPasswordHasher } from '../src/modules/auth/infrastructure/scrypt-password-hasher.js';
import { SubscriptionExpiryJob } from '../src/modules/companies/infrastructure/subscription-expiry.job.js';
import { Clock } from '../src/shared/application/clock.js';
import { DatabaseService } from '../src/shared/infrastructure/database/database.service.js';
import { companies, superAdmins } from '../src/shared/infrastructure/database/schema.js';
import { FakeClock } from './support/in-memory.js';

const SERVICE_KEY = 'test-service-api-key-test-service-key';

describe('Plans, subscriptions and payments (e2e, MySQL)', () => {
  let app: NestExpressApplication;
  let api: ReturnType<typeof request.agent>;
  const clock = new FakeClock('2026-06-01');
  let planId: number;
  let companyId: number;

  const profile = (id: number) =>
    request(app.getHttpServer())
      .get(`/api/service/companies/by-id/${id}`)
      .set('x-service-key', SERVICE_KEY);

  beforeAll(async () => {
    const env = loadEnv();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app, env);
    await app.init();

    const { db } = app.get(DatabaseService);
    await db.insert(superAdmins).values({
      email: env.SUPER_ADMIN_EMAIL!,
      name: 'Test admin',
      passwordHash: await new ScryptPasswordHasher().hash(env.SUPER_ADMIN_PASSWORD!),
    });
    api = request.agent(app.getHttpServer());
    await api
      .post('/api/auth/login')
      .send({ email: env.SUPER_ADMIN_EMAIL, password: env.SUPER_ADMIN_PASSWORD })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('protects the admin routes and the service routes', async () => {
    await request(app.getHttpServer()).get('/api/plans').expect(401);
    await request(app.getHttpServer()).get('/api/companies/1/payments').expect(401);
    await request(app.getHttpServer()).get('/api/service/companies/by-id/1').expect(401);
    await request(app.getHttpServer())
      .get('/api/service/companies/by-id/1')
      .set('x-service-key', 'x'.repeat(10))
      .expect(401);
  });

  it('never starts the expiry job under NODE_ENV=test', () => {
    const job = app.get(SubscriptionExpiryJob);
    expect((job as unknown as { timer: unknown }).timer).toBeNull();
  });

  it('creates a plan, rejects duplicates and bad input', async () => {
    const created = await api
      .post('/api/plans')
      .send({ name: 'Pro', priceMonthlyPen: 49.9, maxUsers: 10, maxProducts: 500 })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Pro',
      description: null,
      priceMonthlyPen: 49.9,
      maxUsers: 10,
      maxProducts: 500,
      isActive: true,
      companyCount: 0,
    });
    planId = created.body.id;

    await api.post('/api/plans').send({ name: 'Pro', priceMonthlyPen: 1 }).expect(409);
    await api.post('/api/plans').send({ name: 'Bad', priceMonthlyPen: 1.234 }).expect(400);
    await api.post('/api/plans').send({ name: 'Bad', priceMonthlyPen: -1 }).expect(400);
    const list = await api.get('/api/plans').expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('creates a company with the plan and applies the plan limits', async () => {
    const created = await api
      .post('/api/companies')
      .send({ slug: 'acme', name: 'Acme', planId, validUntil: '2026-06-10', isTrial: true })
      .expect(201);
    companyId = created.body.id;
    expect(created.body).toMatchObject({
      status: 'ACTIVE',
      isTrial: true,
      validUntil: '2026-06-10',
      graceDays: 5,
      plan: { id: planId, name: 'Pro' },
      effectiveLimits: { maxUsers: 10, maxProducts: 500 },
      config: { limits: { maxUsers: null, maxProducts: null } },
      subscription: { state: 'TRIAL', graceUntil: '2026-06-15', daysRemaining: 9 },
    });
    expect(created.body.config.modules).toEqual(expect.arrayContaining(['warehouses', 'audit']));

    await api.post('/api/companies').send({ slug: 'bad', name: 'Bad', planId: 999 }).expect(404);
    const plans = await api.get('/api/plans').expect(200);
    expect(plans.body[0].companyCount).toBe(1);
    await api.delete(`/api/plans/${planId}`).expect(409); // still assigned
  });

  it('serves the by-id and by-slug contract', async () => {
    const byId = await profile(companyId).expect(200);
    expect(byId.body).toEqual({
      id: companyId,
      slug: 'acme',
      name: 'Acme',
      status: 'ACTIVE',
      config: {
        branding: {
          appName: 'Acme',
          tagline: null,
          primaryColor: '#273f85',
          accentColor: '#01abce',
          logoUrl: null,
          faviconUrl: null,
          palette: { primary: expect.any(Object), accent: expect.any(Object) },
        },
        modules: expect.arrayContaining(['dashboard', 'warehouses', 'audit', 'users', 'settings']),
        permissions: { PERSONAL: expect.any(Array) },
        limits: { maxUsers: 10, maxProducts: 500 },
      },
      subscription: {
        planName: 'Pro',
        isTrial: true,
        validUntil: '2026-06-10',
        graceUntil: '2026-06-15',
      },
    });

    const bySlug = await request(app.getHttpServer())
      .get('/api/service/companies/by-slug/ACME')
      .set('x-service-key', SERVICE_KEY)
      .expect(200);
    expect(bySlug.body).toEqual(byId.body);
    await profile(9999).expect(404);
  });

  it('lets an explicit company limit win over the plan', async () => {
    await api
      .patch(`/api/companies/${companyId}`)
      .send({ limits: { maxUsers: 3 } })
      .expect(200);
    let body = (await profile(companyId).expect(200)).body;
    expect(body.config.limits).toEqual({ maxUsers: 3, maxProducts: 500 });

    await api
      .patch(`/api/companies/${companyId}`)
      .send({ limits: { maxUsers: null } })
      .expect(200);
    body = (await profile(companyId).expect(200)).body;
    expect(body.config.limits).toEqual({ maxUsers: 10, maxProducts: 500 });
  });

  it('serves SUSPENDED once the grace is over, persists it with the job, and a payment reactivates', async () => {
    clock.set('2026-06-15'); // graceUntil: still ACTIVE
    expect((await profile(companyId).expect(200)).body.status).toBe('ACTIVE');
    expect(await app.get(SubscriptionExpiryJob).runOnce()).toEqual([]);

    clock.set('2026-06-16'); // one day past graceUntil
    expect((await profile(companyId).expect(200)).body.status).toBe('SUSPENDED');
    // Lazy: not stored yet, the stored row is still ACTIVE.
    const { db } = app.get(DatabaseService);
    const [stored] = await db.select().from(companies);
    expect(stored?.status).toBe('ACTIVE');

    expect(await app.get(SubscriptionExpiryJob).runOnce()).toEqual([companyId]);
    const suspended = await api.get(`/api/companies/${companyId}`).expect(200);
    expect(suspended.body).toMatchObject({
      status: 'SUSPENDED',
      suspendedReason: 'SUBSCRIPTION_EXPIRED',
      subscription: { state: 'EXPIRED' },
    });
    await api.patch(`/api/companies/${companyId}`).send({ status: 'ACTIVE' }).expect(422);

    const paid = await api
      .post(`/api/companies/${companyId}/payments`)
      .send({ amountPen: 49.9, method: 'YAPE', reference: 'OP-1', periodMonths: 1 })
      .expect(201);
    expect(paid.body.payment).toMatchObject({
      companyId,
      amountPen: 49.9,
      method: 'YAPE',
      reference: 'OP-1',
      paidAt: '2026-06-16',
      periodMonths: 1,
      note: null,
    });
    expect(paid.body.company).toMatchObject({
      status: 'ACTIVE',
      suspendedReason: null,
      isTrial: false,
      validUntil: '2026-07-16',
    });

    const after = (await profile(companyId).expect(200)).body;
    expect(after.status).toBe('ACTIVE');
    expect(after.subscription).toEqual({
      planName: 'Pro',
      isTrial: false,
      validUntil: '2026-07-16',
      graceUntil: '2026-07-21',
    });
  });

  it('lists payments newest first and validates payment input', async () => {
    await api
      .post(`/api/companies/${companyId}/payments`)
      .send({ amountPen: 10, method: 'CASH', periodMonths: 2, paidAt: '2026-06-01' })
      .expect(201);
    const list = await api.get(`/api/companies/${companyId}/payments`).expect(200);
    expect(list.body.map((p: { paidAt: string }) => p.paidAt)).toEqual([
      '2026-06-16',
      '2026-06-01',
    ]);

    for (const bad of [
      { amountPen: 0, method: 'YAPE', periodMonths: 1 },
      { amountPen: 10, method: 'BITCOIN', periodMonths: 1 },
      { amountPen: 10, method: 'YAPE', periodMonths: 0 },
      { amountPen: 10, method: 'YAPE', periodMonths: 1, paidAt: '2026-02-31' },
      { amountPen: 10, method: 'YAPE', periodMonths: 1, paidAt: '2099-01-01' },
    ]) {
      await api.post(`/api/companies/${companyId}/payments`).send(bad).expect(400);
    }
    await api
      .post('/api/companies/9999/payments')
      .send({ amountPen: 1, method: 'YAPE', periodMonths: 1 })
      .expect(404);
  });

  it('keeps a manual suspension through a payment', async () => {
    await api.patch(`/api/companies/${companyId}`).send({ status: 'SUSPENDED' }).expect(200);
    const paid = await api
      .post(`/api/companies/${companyId}/payments`)
      .send({ amountPen: 10, method: 'PLIN', periodMonths: 1 })
      .expect(201);
    expect(paid.body.company).toMatchObject({ status: 'SUSPENDED', suspendedReason: 'MANUAL' });
    expect((await profile(companyId).expect(200)).body.status).toBe('SUSPENDED');
    await api.patch(`/api/companies/${companyId}`).send({ status: 'ACTIVE' }).expect(200);
  });

  it('removes a plan only when unused and rejects oversized or fake images', async () => {
    const spare = await api
      .post('/api/plans')
      .send({ name: 'Spare', priceMonthlyPen: 0 })
      .expect(201);
    await api.delete(`/api/plans/${spare.body.id}`).expect(204);
    await api.get(`/api/plans/${spare.body.id}`).expect(404);

    await api
      .put(`/api/companies/${companyId}/logo`)
      .send({ dataUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })
      .expect(400);
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(16)]);
    await api
      .put(`/api/companies/${companyId}/logo`)
      .send({ dataUrl: `data:image/png;base64,${png.toString('base64')}` })
      .expect(200);
    expect((await profile(companyId).expect(200)).body.config.branding.logoUrl).toMatch(
      /^data:image\/png;base64,/,
    );
  });

  it('leaves companies without plan or expiry active and never expiring', async () => {
    const plain = await api
      .post('/api/companies')
      .send({ slug: 'plain-co', name: 'Plain' })
      .expect(201);
    clock.set('2090-01-01');
    const body = (await profile(plain.body.id).expect(200)).body;
    expect(body.status).toBe('ACTIVE');
    expect(body.subscription).toEqual({
      planName: null,
      isTrial: false,
      validUntil: null,
      graceUntil: null,
    });
    expect(body.config.limits).toEqual({ maxUsers: null, maxProducts: null });
  });
});
