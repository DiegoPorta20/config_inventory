import type { Payment } from '../../domain/payment.js';

export type NewPayment = Omit<Payment, 'id' | 'createdAt'>;

export abstract class PaymentRepository {
  abstract create(payment: NewPayment): Promise<Payment>;
  /** Newest first. */
  abstract findByCompany(companyId: number): Promise<Payment[]>;
}
