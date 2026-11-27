import { Injectable } from '@nestjs/common';
import { Clock } from '../../../../shared/application/clock.js';
import { UnitOfWork } from '../../../../shared/application/unit-of-work.js';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors.js';
import { presentCompany, type CompanyView } from '../../../companies/application/company-view.js';
import { CompanyRepository } from '../../../companies/application/ports/company.repository.js';
import { extendValidUntil } from '../../../companies/domain/subscription.js';
import type { Payment, PaymentMethod } from '../../domain/payment.js';
import { PaymentRepository } from '../ports/payment.repository.js';

export interface RegisterPaymentInput {
  amountPen: number;
  method: PaymentMethod;
  reference: string | null;
  paidAt: CalendarDate | null;
  periodMonths: number;
  note: string | null;
}

export interface RegisteredPayment {
  payment: Payment;
  company: CompanyView;
}

@Injectable()
export class RegisterPayment {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly payments: PaymentRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * Records the payment and extends the subscription in one transaction. The company row is
   * locked first so two payments registered at once extend from each other, not from the same date.
   */
  async execute(
    companyId: number,
    input: RegisterPaymentInput,
    adminId: number,
  ): Promise<RegisteredPayment> {
    const today = this.clock.today();
    const paidAt = input.paidAt ?? today;
    if (paidAt > today) throw new ValidationError('The payment date cannot be in the future');

    return this.unitOfWork.run(async () => {
      const company = await this.companies.lockById(companyId);
      if (!company) throw new NotFoundError('Company', companyId);

      const payment = await this.payments.create({
        companyId,
        amountPen: input.amountPen,
        method: input.method,
        reference: input.reference,
        paidAt,
        periodMonths: input.periodMonths,
        note: input.note,
        createdBy: adminId,
      });

      // Only a suspension caused by the subscription is lifted; a manual one stays.
      const reactivate =
        company.status === 'SUSPENDED' && company.suspendedReason === 'SUBSCRIPTION_EXPIRED';
      const updated = await this.companies.update(companyId, {
        validUntil: extendValidUntil(company.validUntil, today, input.periodMonths),
        isTrial: false,
        ...(reactivate ? { status: 'ACTIVE' as const, suspendedReason: null } : {}),
      });
      return { payment, company: presentCompany(updated, today) };
    });
  }
}

@Injectable()
export class ListPayments {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly payments: PaymentRepository,
  ) {}

  async execute(companyId: number): Promise<Payment[]> {
    if (!(await this.companies.findById(companyId))) throw new NotFoundError('Company', companyId);
    return this.payments.findByCompany(companyId);
  }
}
