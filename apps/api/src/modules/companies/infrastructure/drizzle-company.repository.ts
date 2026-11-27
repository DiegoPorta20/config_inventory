import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors.js';
import { DatabaseService } from '../../../shared/infrastructure/database/database.service.js';
import { isDuplicateEntry } from '../../../shared/infrastructure/database/mysql-errors.js';
import { companies, plans } from '../../../shared/infrastructure/database/schema.js';
import {
  CompanyRepository,
  type CompanyChanges,
  type NewCompany,
} from '../application/ports/company.repository.js';
import { normalizeConfig } from '../domain/company-config.js';
import type {
  Company,
  CompanyStatus,
  CompanySummary,
  SuspensionReason,
} from '../domain/company.js';

interface SummaryRow {
  id: number;
  slug: string;
  name: string;
  status: string;
  suspendedReason: SuspensionReason | null;
  config: unknown;
  isTrial: boolean;
  validUntil: string | null;
  graceDays: number;
  hasLogo: number;
  hasFavicon: number;
  createdAt: Date;
  updatedAt: Date;
  planId: number | null;
  planName: string | null;
  planMaxUsers: number | null;
  planMaxProducts: number | null;
}

const toSummary = (row: SummaryRow): CompanySummary => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  status: row.status as CompanyStatus,
  suspendedReason: row.suspendedReason,
  config: normalizeConfig(row.config, row.name),
  plan:
    row.planId === null || row.planName === null
      ? null
      : {
          id: row.planId,
          name: row.planName,
          maxUsers: row.planMaxUsers,
          maxProducts: row.planMaxProducts,
        },
  isTrial: row.isTrial,
  validUntil: row.validUntil,
  graceDays: row.graceDays,
  hasLogo: row.hasLogo === 1,
  hasFavicon: row.hasFavicon === 1,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});
/** Everything except the (large) inline images. */
const summaryColumns = {
  id: companies.id,
  slug: companies.slug,
  name: companies.name,
  status: companies.status,
  suspendedReason: companies.suspendedReason,
  config: companies.config,
  isTrial: companies.isTrial,
  validUntil: companies.validUntil,
  graceDays: companies.graceDays,
  hasLogo: sql<number>`${companies.logoDataUrl} IS NOT NULL`.mapWith(Number),
  hasFavicon: sql<number>`${companies.faviconDataUrl} IS NOT NULL`.mapWith(Number),
  createdAt: companies.createdAt,
  updatedAt: companies.updatedAt,
};

const planColumns = {
  planId: plans.id,
  planName: plans.name,
  planMaxUsers: plans.maxUsers,
  planMaxProducts: plans.maxProducts,
};

@Injectable()
export class DrizzleCompanyRepository extends CompanyRepository {
  constructor(private readonly database: DatabaseService) {
    super();
  }

  private selectSummaries(where?: SQL) {
    return this.database.db
      .select({ ...summaryColumns, ...planColumns })
      .from(companies)
      .leftJoin(plans, eq(companies.planId, plans.id))
      .where(where);
  }

  async findAll(): Promise<CompanySummary[]> {
    const rows = await this.selectSummaries().orderBy(companies.name);
    return rows.map(toSummary);
  }

  async findActiveWithExpiry(): Promise<CompanySummary[]> {
    const rows = await this.selectSummaries(
      and(eq(companies.status, 'ACTIVE'), isNotNull(companies.validUntil)),
    );
    return rows.map(toSummary);
  }

  findById(id: number): Promise<Company | null> {
    return this.findOne(eq(companies.id, id));
  }

  findBySlug(slug: string): Promise<Company | null> {
    return this.findOne(eq(companies.slug, slug));
  }

  async lockById(id: number): Promise<Company | null> {
    await this.database.db
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.id, id))
      .for('update');
    return this.findById(id);
  }

  async create(company: NewCompany): Promise<Company> {
    try {
      const [result] = await this.database.db.insert(companies).values(company);
      return this.requireById(company.id ?? result.insertId);
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new ConflictError('A company with this slug already exists');
      }
      throw error;
    }
  }

  async update(id: number, changes: CompanyChanges): Promise<Company> {
    const values = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    if (Object.keys(values).length > 0) {
      await this.database.db.update(companies).set(values).where(eq(companies.id, id));
    }
    return this.requireById(id);
  }

  private async findOne(where: SQL): Promise<Company | null> {
    const [row] = await this.database.db
      .select({
        ...summaryColumns,
        ...planColumns,
        logoDataUrl: companies.logoDataUrl,
        faviconDataUrl: companies.faviconDataUrl,
      })
      .from(companies)
      .leftJoin(plans, eq(companies.planId, plans.id))
      .where(where)
      .limit(1);
    if (!row) return null;
    return {
      ...toSummary(row),
      logoDataUrl: row.logoDataUrl,
      faviconDataUrl: row.faviconDataUrl,
    };
  }

  private async requireById(id: number): Promise<Company> {
    const company = await this.findById(id);
    if (!company) throw new NotFoundError('Company', id);
    return company;
  }
}
