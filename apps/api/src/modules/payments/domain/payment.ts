import type { CalendarDate } from '../../../shared/domain/calendar-date.js';

export const PAYMENT_METHODS = ['YAPE', 'PLIN', 'TRANSFER', 'CASH', 'CARD', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface Payment {
  id: number;
  companyId: number;
  amountPen: number;
  method: PaymentMethod;
  reference: string | null;
  paidAt: CalendarDate;
  periodMonths: number;
  note: string | null;
  /** The super administrator who registered it. */
  createdBy: number;
  createdAt: Date;
}
