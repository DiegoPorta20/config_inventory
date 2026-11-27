import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/http/api-utils';
import type { CompanySummary } from '../../core/models';
import {
  SUBSCRIPTION_FILTERS,
  daysRemainingText,
  limitText,
  matchesSubscriptionFilter,
  subscriptionBadge,
  type SubscriptionFilter,
} from '../../core/subscription';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/layout.components';
import {
  EmptyStateComponent,
  ErrorStateComponent,
  TableSkeletonComponent,
} from '../../shared/ui/states.components';
import { CompaniesApi } from './companies.api';
import { openNewCompanyDialog } from './new-company.dialog';

@Component({
  selector: 'app-companies-list-page',
  imports: [
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    TableSkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header
      title="Empresas"
      subtitle="Cada empresa tiene su marca, módulos, permisos, plan y suscripción."
    >
      <button type="button" class="btn btn-primary" (click)="create()">
        <ui-icon name="plus" [size]="4" />
        Nueva empresa
      </button>
    </ui-page-header>

    <section class="card overflow-hidden">
      @if (loading()) {
        <ui-table-skeleton [rows]="5" [cols]="6" />
      } @else if (error()) {
        <ui-error-state [message]="error()!">
          <button type="button" class="btn btn-secondary" (click)="load()">Reintentar</button>
        </ui-error-state>
      } @else if (companies().length === 0) {
        <ui-empty-state
          icon="building"
          title="Aún no hay empresas"
          description="Crea la primera para empezar a configurarla."
        >
          <button type="button" class="btn btn-primary" (click)="create()">Nueva empresa</button>
        </ui-empty-state>
      } @else {
        <div class="flex flex-wrap items-center gap-3 px-4 pt-4">
          <label class="label mb-0" for="subscriptionFilter">Suscripción</label>
          <select
            id="subscriptionFilter"
            class="input w-56"
            [value]="filter()"
            (change)="setFilter($event)"
          >
            @for (option of filters; track option.value) {
              <option [value]="option.value" [selected]="option.value === filter()">
                {{ option.label }}
              </option>
            }
          </select>
          <span class="text-xs text-slate-500" aria-live="polite">
            {{ visible().length }} de {{ companies().length }}
          </span>
        </div>

        @if (visible().length === 0) {
          <ui-empty-state
            icon="filter"
            title="Ninguna empresa coincide"
            description="Prueba con otro filtro de suscripción."
          >
            <button type="button" class="btn btn-secondary" (click)="filter.set('all')">
              Ver todas
            </button>
          </ui-empty-state>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th>Dirección de ingreso</th>
                  <th>Plan</th>
                  <th>Suscripción</th>
                  <th class="num">Módulos</th>
                  <th class="num">Usuarios máx.</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (company of visible(); track company.id) {
                  <tr class="row-link" (click)="open(company.id)">
                    <td>
                      <a
                        class="font-semibold text-slate-900 hover:underline"
                        [routerLink]="['/companies', company.id]"
                        (click)="$event.stopPropagation()"
                        >{{ company.name }}</a
                      >
                    </td>
                    <td class="text-slate-500">/{{ company.slug }}</td>
                    <td>{{ company.plan?.name ?? 'Sin plan' }}</td>
                    <td>
                      @let badge = badgeOf(company);
                      <span class="badge" [class]="'badge-' + badge.tone">{{ badge.label }}</span>
                      @if (company.subscription.daysRemaining !== null) {
                        <span class="mt-0.5 block text-xs text-slate-500">{{
                          daysText(company.subscription.daysRemaining)
                        }}</span>
                      }
                    </td>
                    <td class="num">{{ company.config.modules.length }}</td>
                    <td class="num">{{ limit(company.effectiveLimits.maxUsers) }}</td>
                    <td class="text-right text-slate-400">
                      <ui-icon name="chevron-right" [size]="4" />
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    </section>
  `,
})
export class CompaniesListPage {
  private readonly api = inject(CompaniesApi);
  private readonly router = inject(Router);
  private readonly dialog = inject(Dialog);

  protected readonly filters = SUBSCRIPTION_FILTERS;
  protected readonly companies = signal<CompanySummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly filter = signal<SubscriptionFilter>('all');

  /** With "Por vencer o vencidas" the closest due dates come first. */
  protected readonly visible = computed(() => {
    const filter = this.filter();
    const list = this.companies().filter((company) =>
      matchesSubscriptionFilter(company.subscription.state, filter),
    );
    if (filter !== 'attention') return list;
    return [...list].sort(
      (a, b) =>
        (a.subscription.daysRemaining ?? Number.MAX_SAFE_INTEGER) -
        (b.subscription.daysRemaining ?? Number.MAX_SAFE_INTEGER),
    );
  });

  protected readonly daysText = daysRemainingText;
  protected readonly limit = limitText;

  constructor() {
    this.load();
  }

  protected badgeOf(company: CompanySummary) {
    return subscriptionBadge(company.subscription.state, company.suspendedReason);
  }

  protected setFilter(event: Event): void {
    this.filter.set((event.target as HTMLSelectElement).value as SubscriptionFilter);
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list().subscribe({
      next: (companies) => {
        this.companies.set(companies);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.error.set(errorMessage(error, 'No se pudieron cargar las empresas.'));
        this.loading.set(false);
      },
    });
  }

  protected open(id: number): void {
    void this.router.navigate(['/companies', id]);
  }

  protected async create(): Promise<void> {
    const company = await firstValueFrom(openNewCompanyDialog(this.dialog).closed, {
      defaultValue: undefined,
    });
    if (company) void this.router.navigate(['/companies', company.id]);
  }
}
