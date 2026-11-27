import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  CatalogModule,
  Company,
  CompanyConfig,
  CompanyLimits,
  CompanyStatus,
  CompanySummary,
  Payment,
  PaymentMethod,
  ProvisionedAdmin,
} from '../../core/models';

export interface CreateCompanyBody {
  slug: string;
  name: string;
  planId?: number | null;
  isTrial?: boolean;
  validUntil?: string | null;
  graceDays?: number;
}

export interface UpdateCompanyBody {
  name?: string;
  status?: CompanyStatus;
  planId?: number | null;
  isTrial?: boolean;
  validUntil?: string | null;
  graceDays?: number;
  /** null = use the plan's limit; only the keys sent change. */
  limits?: Partial<CompanyLimits>;
}

export interface RegisterPaymentBody {
  amountPen: number;
  method: PaymentMethod;
  reference?: string | null;
  paidAt?: string | null;
  periodMonths: number;
  note?: string | null;
}

@Injectable({ providedIn: 'root' })
export class CompaniesApi {
  private readonly http = inject(HttpClient);

  list(): Observable<CompanySummary[]> {
    return this.http.get<CompanySummary[]>('/api/companies');
  }

  get(id: number): Observable<Company> {
    return this.http.get<Company>(`/api/companies/${id}`);
  }

  create(body: CreateCompanyBody): Observable<Company> {
    return this.http.post<Company>('/api/companies', body);
  }

  update(id: number, body: UpdateCompanyBody): Observable<Company> {
    return this.http.patch<Company>(`/api/companies/${id}`, body);
  }

  saveConfig(id: number, config: CompanyConfig): Observable<Company> {
    return this.http.put<Company>(`/api/companies/${id}/config`, config);
  }

  setLogo(id: number, dataUrl: string | null): Observable<Company> {
    return this.http.put<Company>(`/api/companies/${id}/logo`, { dataUrl });
  }

  setFavicon(id: number, dataUrl: string | null): Observable<Company> {
    return this.http.put<Company>(`/api/companies/${id}/favicon`, { dataUrl });
  }

  createAdmin(
    id: number,
    body: { email: string; name: string; password: string },
  ): Observable<ProvisionedAdmin> {
    return this.http.post<ProvisionedAdmin>(`/api/companies/${id}/admins`, body);
  }

  payments(id: number): Observable<Payment[]> {
    return this.http.get<Payment[]>(`/api/companies/${id}/payments`);
  }

  registerPayment(
    id: number,
    body: RegisterPaymentBody,
  ): Observable<{ payment: Payment; company: Company }> {
    return this.http.post<{ payment: Payment; company: Company }>(
      `/api/companies/${id}/payments`,
      body,
    );
  }

  catalog(): Observable<{ modules: CatalogModule[] }> {
    return this.http.get<{ modules: CatalogModule[] }>('/api/catalog');
  }
}
