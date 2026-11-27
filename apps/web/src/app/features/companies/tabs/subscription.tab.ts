import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { PAYMENT_METHOD_LABELS } from '../../../core/labels';
import { errorMessage } from '../../../core/http/api-utils';
import type { Company, Payment, PaymentMethod, Plan } from '../../../core/models';
import {
  daysRemainingText,
  defaultPaymentAmount,
  effectiveLimit,
  formatDate,
  formatMoney,
  limitText,
  subscriptionBadge,
  todayInLima,
} from '../../../core/subscription';
import {
  EmptyStateComponent,
  ErrorStateComponent,
  TableSkeletonComponent,
} from '../../../shared/ui/states.components';
import { ToastService } from '../../../shared/ui/toast.service';
import { notAfter, twoDecimals } from '../../../shared/util/validators';
import { PlansApi } from '../../plans/plans.api';
import { CompaniesApi, type UpdateCompanyBody } from '../companies.api';

const METHODS = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({
  value: value as PaymentMethod,
  label,
}));

const integer = Validators.pattern(/^\d+$/);

@Component({
  selector: 'app-subscription-tab',
  imports: [ReactiveFormsModule, EmptyStateComponent, ErrorStateComponent, TableSkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card max-w-3xl p-6">
      <h2 class="section-title">Suscripción</h2>
      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span class="badge" [class]="'badge-' + badge().tone">{{ badge().label }}</span>
        <span class="text-slate-600">{{ daysText() }}</span>
        @if (company().validUntil) {
          <span class="text-slate-500">
            Vigente hasta {{ date(company().validUntil) }}
            @if (company().subscription.graceUntil && company().graceDays > 0) {
              · uso permitido hasta {{ date(company().subscription.graceUntil) }}
            }
          </span>
        }
      </div>
      @if (company().suspendedReason === 'SUBSCRIPTION_EXPIRED') {
        <p class="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
          La empresa está suspendida por suscripción vencida. Registra un pago o extiende la fecha
          de vencimiento y luego reactívala en la pestaña «General».
        </p>
      } @else if (company().suspendedReason === 'MANUAL') {
        <p class="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
          La empresa fue suspendida manualmente. Un pago no la reactiva; hazlo en la pestaña
          «General».
        </p>
      }

      <form [formGroup]="terms" (ngSubmit)="saveTerms()" class="mt-5 space-y-5" novalidate>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="subPlan">Plan</label>
            <select id="subPlan" class="input" formControlName="planId">
              <option [ngValue]="null">Sin plan</option>
              @for (plan of planOptions(); track plan.id) {
                <option [ngValue]="plan.id">
                  {{ plan.name }}{{ plan.isActive ? '' : ' (inactivo)' }}
                </option>
              }
            </select>
            @if (plansError()) {
              <p class="mt-1 text-xs text-amber-700">{{ plansError() }}</p>
            }
          </div>
          <div class="flex items-end pb-2.5">
            <label class="flex items-center gap-2 text-sm">
              <input type="checkbox" formControlName="isTrial" />
              Período de prueba
            </label>
          </div>
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="subValidUntil">Vigente hasta</label>
            <input id="subValidUntil" class="input" type="date" formControlName="validUntil" />
            <p class="mt-1 text-xs text-slate-500">Vacío = no vence nunca.</p>
          </div>
          <div>
            <label class="label" for="subGrace">Días de gracia</label>
            <input
              id="subGrace"
              class="input"
              type="number"
              min="0"
              max="365"
              formControlName="graceDays"
            />
            @if (terms.controls.graceDays.touched && terms.controls.graceDays.invalid) {
              <p class="field-error">Usa un número entero de 0 a 365.</p>
            } @else {
              <p class="mt-1 text-xs text-slate-500">
                Días de uso después del vencimiento, antes de suspender.
              </p>
            }
          </div>
        </div>

        <div class="border-t border-slate-200 pt-4">
          <h3 class="text-sm font-bold text-slate-900">Límites de esta empresa</h3>
          <p class="mt-1 mb-3 text-xs text-slate-500">
            Déjalos vacíos para usar el límite del plan. Un valor aquí tiene prioridad sobre el
            plan.
          </p>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="label" for="subMaxUsers">Máximo de usuarios</label>
              <input
                id="subMaxUsers"
                class="input"
                type="number"
                min="1"
                max="100000"
                placeholder="Usar el del plan"
                formControlName="maxUsers"
              />
              @if (terms.controls.maxUsers.touched && terms.controls.maxUsers.invalid) {
                <p class="field-error">Usa un número entero entre 1 y 100 000.</p>
              } @else {
                <p class="mt-1 text-xs text-slate-500">
                  Límite efectivo: <strong>{{ limit(effectiveUsers()) }}</strong>
                </p>
              }
            </div>
            <div>
              <label class="label" for="subMaxProducts">Máximo de productos</label>
              <input
                id="subMaxProducts"
                class="input"
                type="number"
                min="1"
                max="10000000"
                placeholder="Usar el del plan"
                formControlName="maxProducts"
              />
              @if (terms.controls.maxProducts.touched && terms.controls.maxProducts.invalid) {
                <p class="field-error">Usa un número entero entre 1 y 10 000 000.</p>
              } @else {
                <p class="mt-1 text-xs text-slate-500">
                  Límite efectivo: <strong>{{ limit(effectiveProducts()) }}</strong>
                </p>
              }
            </div>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <button
            type="submit"
            class="btn btn-primary"
            [disabled]="savingTerms() || terms.pristine"
          >
            {{ savingTerms() ? 'Guardando…' : 'Guardar suscripción' }}
          </button>
        </div>
      </form>
    </section>

    <section class="card mt-5 max-w-3xl p-6">
      <h2 class="section-title">Registrar pago</h2>
      <p class="mt-1 mb-4 text-sm text-slate-500">
        El período se suma a partir de hoy o de la fecha de vencimiento, la que sea posterior.
      </p>
      <form [formGroup]="payment" (ngSubmit)="submitPayment()" class="space-y-4" novalidate>
        <div class="grid gap-4 sm:grid-cols-3">
          <div>
            <label class="label" for="payMonths">Meses pagados</label>
            <input
              id="payMonths"
              class="input"
              type="number"
              min="1"
              max="36"
              formControlName="periodMonths"
            />
            @if (payment.controls.periodMonths.touched && payment.controls.periodMonths.invalid) {
              <p class="field-error">Usa un número entero de 1 a 36.</p>
            }
          </div>
          <div>
            <label class="label" for="payAmount">Monto (S/)</label>
            <input
              id="payAmount"
              class="input"
              type="number"
              min="0.01"
              step="0.01"
              inputmode="decimal"
              formControlName="amountPen"
              (input)="amountEdited = true"
            />
            @if (payment.controls.amountPen.touched && payment.controls.amountPen.invalid) {
              <p class="field-error">Ingresa un monto mayor a 0, con hasta 2 decimales.</p>
            } @else if (suggestedAmount() !== null) {
              <p class="mt-1 text-xs text-slate-500">
                Plan × meses: {{ money(suggestedAmount()!) }}
              </p>
            }
          </div>
          <div>
            <label class="label" for="payMethod">Medio de pago</label>
            <select id="payMethod" class="input" formControlName="method">
              @for (method of methods; track method.value) {
                <option [ngValue]="method.value">{{ method.label }}</option>
              }
            </select>
          </div>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="payPaidAt">Fecha de pago</label>
            <input
              id="payPaidAt"
              class="input"
              type="date"
              [max]="today"
              formControlName="paidAt"
            />
            @if (payment.controls.paidAt.touched && payment.controls.paidAt.invalid) {
              <p class="field-error">Ingresa una fecha válida que no sea futura.</p>
            }
          </div>
          <div>
            <label class="label" for="payReference">Referencia (opcional)</label>
            <input
              id="payReference"
              class="input"
              maxlength="120"
              placeholder="N.º de operación"
              formControlName="reference"
            />
          </div>
        </div>
        <div>
          <label class="label" for="payNote">Nota (opcional)</label>
          <textarea
            id="payNote"
            class="input"
            rows="2"
            maxlength="500"
            formControlName="note"
          ></textarea>
        </div>
        <button type="submit" class="btn btn-primary" [disabled]="paying()">
          {{ paying() ? 'Registrando…' : 'Registrar pago' }}
        </button>
      </form>

      @if (lastPayment(); as last) {
        <div
          class="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm"
          role="status"
        >
          <p class="font-semibold text-emerald-800">Pago registrado</p>
          <p class="mt-1 text-emerald-900">
            {{ money(last.amountPen) }} por {{ last.periodMonths }}
            {{ last.periodMonths === 1 ? 'mes' : 'meses' }}. Nueva vigencia hasta
            <strong>{{ date(last.validUntil) }}</strong
            >.
          </p>
        </div>
      }
    </section>

    <section class="card mt-5 overflow-hidden">
      <div class="px-6 pt-5 pb-2">
        <h2 class="section-title">Historial de pagos</h2>
      </div>
      @if (paymentsLoading()) {
        <ui-table-skeleton [rows]="3" [cols]="5" />
      } @else if (paymentsError()) {
        <ui-error-state [message]="paymentsError()!">
          <button type="button" class="btn btn-secondary" (click)="loadPayments()">
            Reintentar
          </button>
        </ui-error-state>
      } @else if (payments().length === 0) {
        <ui-empty-state
          icon="tag"
          title="Aún no hay pagos"
          description="Los pagos que registres aparecerán aquí."
        />
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Fecha de pago</th>
                <th class="num">Monto</th>
                <th>Medio</th>
                <th>Referencia</th>
                <th class="num">Meses</th>
                <th>Nota</th>
              </tr>
            </thead>
            <tbody>
              @for (item of payments(); track item.id) {
                <tr>
                  <td>{{ date(item.paidAt) }}</td>
                  <td class="num">{{ money(item.amountPen) }}</td>
                  <td>{{ methodLabel(item.method) }}</td>
                  <td class="text-slate-500">{{ item.reference ?? '—' }}</td>
                  <td class="num">{{ item.periodMonths }}</td>
                  <td class="max-w-xs truncate text-slate-500" [title]="item.note ?? ''">
                    {{ item.note ?? '—' }}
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
export class SubscriptionTab {
  readonly company = input.required<Company>();
  readonly saved = output<Company>();

  private readonly api = inject(CompaniesApi);
  private readonly plansApi = inject(PlansApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly methods = METHODS;
  protected readonly today = todayInLima();
  protected readonly date = formatDate;
  protected readonly money = formatMoney;
  protected readonly limit = limitText;

  protected readonly plans = signal<Plan[]>([]);
  protected readonly plansError = signal<string | null>(null);
  protected readonly savingTerms = signal(false);
  protected readonly paying = signal(false);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly paymentsLoading = signal(true);
  protected readonly paymentsError = signal<string | null>(null);
  protected readonly lastPayment = signal<{
    amountPen: number;
    periodMonths: number;
    validUntil: string | null;
  } | null>(null);
  /** Once the admin types an amount, changing the months or plan no longer overwrites it. */
  protected amountEdited = false;

  protected readonly terms = this.fb.group({
    planId: [null as number | null],
    isTrial: [false],
    validUntil: [''],
    graceDays: [
      5 as number | null,
      [Validators.required, Validators.min(0), Validators.max(365), integer],
    ],
    maxUsers: [null as number | null, [Validators.min(1), Validators.max(100_000), integer]],
    maxProducts: [null as number | null, [Validators.min(1), Validators.max(10_000_000), integer]],
  });

  protected readonly payment = this.fb.group({
    periodMonths: [
      1 as number | null,
      [Validators.required, Validators.min(1), Validators.max(36), integer],
    ],
    amountPen: [null as number | null, [Validators.required, Validators.min(0.01), twoDecimals]],
    method: ['YAPE' as PaymentMethod],
    paidAt: [this.today, [Validators.required, notAfter(() => todayInLima())]],
    reference: ['', [Validators.maxLength(120)]],
    note: ['', [Validators.maxLength(500)]],
  });

  private readonly termsValue = toSignal(this.terms.valueChanges.pipe(startWith(null)), {
    initialValue: null,
  });
  private readonly months = toSignal(
    this.payment.controls.periodMonths.valueChanges.pipe(
      startWith(this.payment.controls.periodMonths.value),
    ),
    { initialValue: 1 as number | null },
  );

  protected readonly badge = computed(() =>
    subscriptionBadge(this.company().subscription.state, this.company().suspendedReason),
  );
  protected readonly daysText = computed(() =>
    daysRemainingText(this.company().subscription.daysRemaining),
  );

  /** Active plans, plus the company's current plan even when it was deactivated since. */
  protected readonly planOptions = computed(() => {
    const current = this.company().plan;
    const list = this.plans().filter((plan) => plan.isActive || plan.id === current?.id);
    if (current && !list.some((plan) => plan.id === current.id)) {
      return [...list, { id: current.id, name: current.name, isActive: true }];
    }
    return list;
  });

  private readonly selectedPlan = computed(() => {
    this.termsValue();
    const id = this.terms.controls.planId.value;
    const company = this.company();
    return (
      this.plans().find((plan) => plan.id === id) ??
      (company.plan && company.plan.id === id ? company.plan : null)
    );
  });

  protected readonly effectiveUsers = computed(() => {
    this.termsValue();
    return effectiveLimit(
      this.terms.controls.maxUsers.value,
      this.selectedPlan()?.maxUsers ?? null,
    );
  });
  protected readonly effectiveProducts = computed(() => {
    this.termsValue();
    return effectiveLimit(
      this.terms.controls.maxProducts.value,
      this.selectedPlan()?.maxProducts ?? null,
    );
  });

  /** Price of the plan the company has now, times the months being paid. */
  protected readonly suggestedAmount = computed(() => {
    const planId = this.company().plan?.id;
    const price = this.plans().find((plan) => plan.id === planId)?.priceMonthlyPen;
    return defaultPaymentAmount(price, this.months() ?? 0);
  });

  constructor() {
    effect(() => {
      const company = this.company();
      untracked(() =>
        this.terms.reset({
          planId: company.plan?.id ?? null,
          isTrial: company.isTrial,
          validUntil: company.validUntil ?? '',
          graceDays: company.graceDays,
          maxUsers: company.config.limits.maxUsers,
          maxProducts: company.config.limits.maxProducts,
        }),
      );
    });

    effect(() => {
      const suggested = this.suggestedAmount();
      untracked(() => {
        if (!this.amountEdited) this.payment.controls.amountPen.setValue(suggested);
      });
    });

    this.plansApi.list().subscribe({
      next: (plans) => this.plans.set(plans),
      error: () =>
        this.plansError.set('No se pudo cargar la lista de planes. Se muestra solo el actual.'),
    });
    this.loadPayments();
  }

  protected methodLabel(method: PaymentMethod): string {
    return PAYMENT_METHOD_LABELS[method] ?? method;
  }

  protected loadPayments(): void {
    this.paymentsLoading.set(true);
    this.paymentsError.set(null);
    this.api.payments(this.company().id).subscribe({
      next: (payments) => {
        this.payments.set(payments);
        this.paymentsLoading.set(false);
      },
      error: (error: unknown) => {
        this.paymentsError.set(errorMessage(error, 'No se pudo cargar el historial de pagos.'));
        this.paymentsLoading.set(false);
      },
    });
  }

  protected saveTerms(): void {
    this.terms.markAllAsTouched();
    if (this.terms.invalid || this.savingTerms()) return;

    const company = this.company();
    const value = this.terms.getRawValue();
    const body: UpdateCompanyBody = {};
    if (value.planId !== (company.plan?.id ?? null)) body.planId = value.planId;
    if (value.isTrial !== company.isTrial) body.isTrial = value.isTrial;
    if ((value.validUntil || null) !== company.validUntil)
      body.validUntil = value.validUntil || null;
    if (value.graceDays !== null && value.graceDays !== company.graceDays) {
      body.graceDays = value.graceDays;
    }
    const limits: NonNullable<UpdateCompanyBody['limits']> = {};
    if (value.maxUsers !== company.config.limits.maxUsers) limits.maxUsers = value.maxUsers;
    if (value.maxProducts !== company.config.limits.maxProducts) {
      limits.maxProducts = value.maxProducts;
    }
    if (Object.keys(limits).length > 0) body.limits = limits;

    if (Object.keys(body).length === 0) {
      this.toast.info('No hay cambios para guardar.');
      return;
    }

    this.savingTerms.set(true);
    this.api.update(company.id, body).subscribe({
      next: (updated) => {
        this.savingTerms.set(false);
        this.toast.success('Suscripción actualizada.');
        this.saved.emit(updated);
      },
      error: (error: unknown) => {
        this.savingTerms.set(false);
        this.toast.error(errorMessage(error, 'No se pudo guardar la suscripción.'));
      },
    });
  }

  protected submitPayment(): void {
    this.payment.markAllAsTouched();
    if (this.payment.invalid || this.paying()) return;

    const value = this.payment.getRawValue();
    const periodMonths = value.periodMonths ?? 1;
    const amountPen = value.amountPen ?? 0;

    this.paying.set(true);
    this.api
      .registerPayment(this.company().id, {
        amountPen,
        method: value.method,
        reference: value.reference.trim() || null,
        paidAt: value.paidAt || null,
        periodMonths,
        note: value.note.trim() || null,
      })
      .subscribe({
        next: ({ payment, company }) => {
          this.paying.set(false);
          this.payments.update((list) => [payment, ...list]);
          this.lastPayment.set({ amountPen, periodMonths, validUntil: company.validUntil });
          this.amountEdited = false;
          this.payment.reset({
            periodMonths: 1,
            amountPen: null,
            method: value.method,
            paidAt: todayInLima(),
            reference: '',
            note: '',
          });
          this.payment.controls.amountPen.setValue(this.suggestedAmount());
          this.toast.success('Pago registrado.');
          this.saved.emit(company);
        },
        error: (error: unknown) => {
          this.paying.set(false);
          this.toast.error(errorMessage(error, 'No se pudo registrar el pago.'));
        },
      });
  }
}
