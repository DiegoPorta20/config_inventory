import { Module } from '@nestjs/common';
import { CompaniesModule } from '../companies/companies.module.js';
import { PaymentRepository } from './application/ports/payment.repository.js';
import { ListPayments, RegisterPayment } from './application/use-cases/payment-use-cases.js';
import { DrizzlePaymentRepository } from './infrastructure/drizzle-payment.repository.js';
import { PaymentsController } from './presentation/payments.controller.js';

@Module({
  imports: [CompaniesModule],
  controllers: [PaymentsController],
  providers: [
    RegisterPayment,
    ListPayments,
    { provide: PaymentRepository, useClass: DrizzlePaymentRepository },
  ],
})
export class PaymentsModule {}
