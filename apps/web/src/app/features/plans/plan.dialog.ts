import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { errorMessage } from '../../core/http/api-utils';
import type { Plan } from '../../core/models';
import { DialogFrameComponent } from '../../shared/ui/dialog-frame.component';
import { twoDecimals } from '../../shared/util/validators';
import { PlansApi, type PlanBody } from './plans.api';

const integerLimit = (max: number) => [
  Validators.min(1),
  Validators.max(max),
  Validators.pattern(/^\d+$/),
];

@Component({
  selector: 'app-plan-dialog',
  imports: [ReactiveFormsModule, DialogFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-frame
      [title]="plan ? 'Editar plan' : 'Nuevo plan'"
      subtitle="Define el precio mensual y los límites que reciben las empresas con este plan."
    >
      <form id="plan-form" [formGroup]="form" (ngSubmit)="submit()" class="space-y-4" novalidate>
        <div>
          <label class="label" for="planName">Nombre del plan</label>
          <input id="planName" class="input" formControlName="name" maxlength="80" autofocus />
          @if (form.controls.name.touched && form.controls.name.invalid) {
            <p class="field-error">Ingresa el nombre (hasta 80 caracteres).</p>
          }
        </div>
        <div>
          <label class="label" for="planDescription">Descripción (opcional)</label>
          <textarea
            id="planDescription"
            class="input"
            rows="2"
            maxlength="500"
            formControlName="description"
          ></textarea>
        </div>
        <div>
          <label class="label" for="planPrice">Precio mensual (S/)</label>
          <input
            id="planPrice"
            class="input w-44"
            type="number"
            min="0"
            step="0.01"
            inputmode="decimal"
            formControlName="priceMonthlyPen"
          />
          @if (form.controls.priceMonthlyPen.touched && form.controls.priceMonthlyPen.invalid) {
            <p class="field-error">Ingresa un monto de 0 o más, con hasta 2 decimales.</p>
          }
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="planMaxUsers">Máximo de usuarios</label>
            <input
              id="planMaxUsers"
              class="input"
              type="number"
              min="1"
              max="100000"
              placeholder="Ilimitado"
              formControlName="maxUsers"
            />
            @if (form.controls.maxUsers.touched && form.controls.maxUsers.invalid) {
              <p class="field-error">Usa un número entero entre 1 y 100 000.</p>
            }
          </div>
          <div>
            <label class="label" for="planMaxProducts">Máximo de productos</label>
            <input
              id="planMaxProducts"
              class="input"
              type="number"
              min="1"
              max="10000000"
              placeholder="Ilimitado"
              formControlName="maxProducts"
            />
            @if (form.controls.maxProducts.touched && form.controls.maxProducts.invalid) {
              <p class="field-error">Usa un número entero entre 1 y 10 000 000.</p>
            }
          </div>
        </div>
        <p class="-mt-2 text-xs text-slate-500">Deja un límite vacío para que sea ilimitado.</p>
        <label class="flex items-center gap-2 text-sm">
          <input type="checkbox" formControlName="isActive" />
          Plan activo (se puede asignar a empresas)
        </label>
        @if (error()) {
          <p class="field-error" role="alert">{{ error() }}</p>
        }
      </form>
      <ng-container dialog-actions>
        <button type="button" class="btn btn-secondary" (click)="ref.close()">Cancelar</button>
        <button type="submit" form="plan-form" class="btn btn-primary" [disabled]="pending()">
          {{ pending() ? 'Guardando…' : plan ? 'Guardar cambios' : 'Crear plan' }}
        </button>
      </ng-container>
    </ui-dialog-frame>
  `,
})
export class PlanDialog {
  protected readonly ref = inject<DialogRef<Plan>>(DialogRef);
  protected readonly plan = inject<Plan | null>(DIALOG_DATA);
  private readonly api = inject(PlansApi);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group({
    name: [this.plan?.name ?? '', [Validators.required, Validators.maxLength(80)]],
    description: [this.plan?.description ?? '', [Validators.maxLength(500)]],
    priceMonthlyPen: [
      this.plan?.priceMonthlyPen ?? (0 as number | null),
      [Validators.required, Validators.min(0), twoDecimals],
    ],
    maxUsers: [this.plan?.maxUsers ?? (null as number | null), integerLimit(100_000)],
    maxProducts: [this.plan?.maxProducts ?? (null as number | null), integerLimit(10_000_000)],
    isActive: [this.plan?.isActive ?? true],
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.pending()) return;

    const value = this.form.getRawValue();
    const body: PlanBody = {
      name: value.name.trim(),
      description: value.description.trim() || null,
      priceMonthlyPen: value.priceMonthlyPen ?? 0,
      maxUsers: value.maxUsers,
      maxProducts: value.maxProducts,
      isActive: value.isActive,
    };

    this.pending.set(true);
    this.error.set(null);
    const request = this.plan ? this.api.update(this.plan.id, body) : this.api.create(body);
    request.subscribe({
      next: (plan) => this.ref.close(plan),
      error: (error: unknown) => {
        this.pending.set(false);
        this.error.set(errorMessage(error, 'No se pudo guardar el plan.'));
      },
    });
  }
}

export function openPlanDialog(dialog: Dialog, plan: Plan | null): DialogRef<Plan> {
  return dialog.open<Plan, Plan | null>(PlanDialog, {
    data: plan,
    ariaModal: true,
    autoFocus: 'first-tabbable',
  });
}
