import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { Plan } from '../../core/models';

export interface PlanBody {
  name: string;
  description?: string | null;
  priceMonthlyPen: number;
  maxUsers?: number | null;
  maxProducts?: number | null;
  isActive?: boolean;
}

@Injectable({ providedIn: 'root' })
export class PlansApi {
  private readonly http = inject(HttpClient);

  list(): Observable<Plan[]> {
    return this.http.get<Plan[]>('/api/plans');
  }

  create(body: PlanBody): Observable<Plan> {
    return this.http.post<Plan>('/api/plans', body);
  }

  update(id: number, body: Partial<PlanBody>): Observable<Plan> {
    return this.http.patch<Plan>(`/api/plans/${id}`, body);
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`/api/plans/${id}`);
  }
}
