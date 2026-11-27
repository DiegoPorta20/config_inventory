import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { NotFoundError } from '../../../shared/domain/errors.js';
import { DatabaseService } from '../../../shared/infrastructure/database/database.service.js';
import { payments } from '../../../shared/infrastructure/database/schema.js';
import { PaymentRepository, type NewPayment } from '../application/ports/payment.repository.js';
import type { Payment } from '../domain/payment.js';

@Injectable()
export class DrizzlePaymentRepository extends PaymentRepository {
  constructor(private readonly database: DatabaseService) {
    super();
  }

  async create(payment: NewPayment): Promise<Payment> {
    const [result] = await this.database.db.insert(payments).values(payment);
    const [row] = await this.database.db
      .select()
      .from(payments)
      .where(eq(payments.id, result.insertId))
      .limit(1);
    if (!row) throw new NotFoundError('Payment', result.insertId);
    return row;
  }

  findByCompany(companyId: number): Promise<Payment[]> {
    return this.database.db
      .select()
      .from(payments)
      .where(eq(payments.companyId, companyId))
      .orderBy(desc(payments.paidAt), desc(payments.id));
  }
}
