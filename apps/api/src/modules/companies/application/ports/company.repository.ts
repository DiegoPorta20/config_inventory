import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { CompanyConfig } from '../../domain/company-config.js';
import type {
  Company,
  CompanyStatus,
  CompanySummary,
  SuspensionReason,
} from '../../domain/company.js';

export interface NewCompany {
  id?: number;
  slug: string;
  name: string;
  config: CompanyConfig;
  planId?: number | null;
  isTrial?: boolean;
  validUntil?: CalendarDate | null;
  graceDays?: number;
}

export interface CompanyChanges {
  name?: string;
  status?: CompanyStatus;
  suspendedReason?: SuspensionReason | null;
  config?: CompanyConfig;
  logoDataUrl?: string | null;
  faviconDataUrl?: string | null;
  planId?: number | null;
  isTrial?: boolean;
  validUntil?: CalendarDate | null;
  graceDays?: number;
}

export abstract class CompanyRepository {
  abstract findAll(): Promise<CompanySummary[]>;
  abstract findById(id: number): Promise<Company | null>;
  /** Locks the row until the surrounding unit of work ends (SELECT ... FOR UPDATE). */
  abstract lockById(id: number): Promise<Company | null>;
  abstract findBySlug(slug: string): Promise<Company | null>;
  /** ACTIVE companies that have an expiry date; the candidates for automatic suspension. */
  abstract findActiveWithExpiry(): Promise<CompanySummary[]>;
  abstract create(company: NewCompany): Promise<Company>;
  abstract update(id: number, changes: CompanyChanges): Promise<Company>;
}
