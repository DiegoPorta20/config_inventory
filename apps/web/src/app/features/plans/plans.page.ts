import { Dialog } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/http/api-utils';
import type { Plan } from '../../core/models';
import { formatMoney, limitText } from '../../core/subscription';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/layout.components';
import {
  EmptyStateComponent,
  ErrorStateComponent,
  TableSkeletonComponent,
} from '../../shared/ui/states.components';
import { ToastService } from '../../shared/ui/toast.service';
import { openPlanDialog } from './plan.dialog';
import { PlansApi } from './plans.api';

@Component({
  selector: 'app-plans-page',
  imports: [
    IconComponent,
    PageHeaderComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    TableSkeletonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header
      title="Planes"
      subtitle="Precio mensual y límites de usuarios y productos que reciben las empresas."
    >
      <button type="button" class="btn btn-primary" (click)="edit(null)">
        <ui-icon name="plus" [size]="4" />
        Nuevo plan
      </button>
    </ui-page-header>

    <section class="card overflow-hidden">
      @if (loading()) {
        <ui-table-skeleton [rows]="4" [cols]="6" />
      } @else if (error()) {
        <ui-error-state [message]="error()!">
          <button type="button" class="btn btn-secondary" (click)="load()">Reintentar</button>
        </ui-error-state>
      } @else if (plans().length === 0) {
        <ui-empty-state
          icon="tag"
          title="Aún no hay planes"
          description="Crea el primero para asignarlo a las empresas."
        >
          <button type="button" class="btn btn-primary" (click)="edit(null)">Nuevo plan</button>
        </ui-empty-state>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Plan</th>
                <th class="num">Precio mensual</th>
                <th class="num">Usuarios máx.</th>
                <th class="num">Productos máx.</th>
                <th class="num">Empresas</th>
                <th>Estado</th>
                <th><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              @for (plan of plans(); track plan.id) {
                <tr>
                  <td>
                    <span class="font-semibold text-slate-900">{{ plan.name }}</span>
                    @if (plan.description) {
                      <span class="block max-w-xs truncate text-xs text-slate-500">{{
                        plan.description
                      }}</span>
                    }
                  </td>
                  <td class="num">{{ money(plan.priceMonthlyPen) }}</td>
                  <td class="num">{{ limit(plan.maxUsers) }}</td>
                  <td class="num">{{ limit(plan.maxProducts) }}</td>
                  <td class="num">{{ plan.companyCount }}</td>
                  <td>
                    <span class="badge" [class]="plan.isActive ? 'badge-success' : 'badge-neutral'">
                      {{ plan.isActive ? 'Activo' : 'Inactivo' }}
                    </span>
                  </td>
                  <td>
                    <span class="flex justify-end gap-1">
                      <button
                        type="button"
                        class="btn btn-ghost btn-icon"
                        [attr.aria-label]="'Editar plan ' + plan.name"
                        (click)="edit(plan)"
                      >
                        <ui-icon name="edit" [size]="4" />
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm"
                        [disabled]="busyId() === plan.id"
                        (click)="toggleActive(plan)"
                      >
                        {{ plan.isActive ? 'Desactivar' : 'Activar' }}
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-icon text-rose-600"
                        [attr.aria-label]="'Eliminar plan ' + plan.name"
                        [disabled]="busyId() === plan.id"
                        (click)="remove(plan)"
                      >
                        <ui-icon name="trash" [size]="4" />
                      </button>
                    </span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
})
export class PlansPage {
  private readonly api = inject(PlansApi);
  private readonly dialog = inject(Dialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly plans = signal<Plan[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busyId = signal<number | null>(null);

  protected readonly money = formatMoney;
  protected readonly limit = limitText;

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list().subscribe({
      next: (plans) => {
        this.plans.set(plans);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.error.set(errorMessage(error, 'No se pudieron cargar los planes.'));
        this.loading.set(false);
      },
    });
  }

  protected async edit(plan: Plan | null): Promise<void> {
    const saved = await firstValueFrom(openPlanDialog(this.dialog, plan).closed, {
      defaultValue: undefined,
    });
    if (!saved) return;
    this.toast.success(plan ? 'Plan actualizado.' : 'Plan creado.');
    this.load();
  }

  protected async toggleActive(plan: Plan): Promise<void> {
    if (plan.isActive) {
      const ok = await this.confirm.confirm({
        title: 'Desactivar plan',
        message: `«${plan.name}» ya no se podrá asignar a otras empresas. Las ${plan.companyCount} empresas que lo usan lo conservan.`,
        confirmLabel: 'Desactivar',
        danger: true,
      });
      if (!ok) return;
    }
    await this.setActive(plan, !plan.isActive);
  }

  protected async remove(plan: Plan): Promise<void> {
    if (plan.companyCount > 0) {
      await this.offerDeactivate(plan);
      return;
    }
    const ok = await this.confirm.confirm({
      title: 'Eliminar plan',
      message: `Se eliminará «${plan.name}». Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;

    this.busyId.set(plan.id);
    try {
      await firstValueFrom(this.api.remove(plan.id), { defaultValue: undefined });
      this.toast.success('Plan eliminado.');
      this.load();
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.busyId.set(null);
        await this.offerDeactivate(plan);
        return;
      }
      this.toast.error(errorMessage(error, 'No se pudo eliminar el plan.'));
    } finally {
      this.busyId.set(null);
    }
  }

  /** A plan in use cannot be deleted; deactivating it keeps those companies and blocks new ones. */
  private async offerDeactivate(plan: Plan): Promise<void> {
    if (!plan.isActive) {
      this.toast.error('No se puede eliminar: hay empresas con este plan. Ya está desactivado.');
      return;
    }
    const ok = await this.confirm.confirm({
      title: 'No se puede eliminar',
      message: `«${plan.name}» está asignado a empresas. ¿Prefieres desactivarlo? Dejará de poder asignarse, pero las empresas actuales lo conservan.`,
      confirmLabel: 'Desactivar',
    });
    if (ok) await this.setActive(plan, false);
  }

  private async setActive(plan: Plan, isActive: boolean): Promise<void> {
    this.busyId.set(plan.id);
    try {
      await firstValueFrom(this.api.update(plan.id, { isActive }));
      this.toast.success(isActive ? 'Plan activado.' : 'Plan desactivado.');
      this.load();
    } catch (error) {
      this.toast.error(errorMessage(error, 'No se pudo actualizar el plan.'));
    } finally {
      this.busyId.set(null);
    }
  }
}
