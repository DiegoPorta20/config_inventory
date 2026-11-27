import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import type { AuthenticatedAdmin } from '../../../shared/domain/auth.js';
import { CurrentAdmin } from '../../../shared/presentation/decorators.js';
import { ZodValidationPipe } from '../../../shared/presentation/zod-validation.pipe.js';
import { ListPayments, RegisterPayment } from '../application/use-cases/payment-use-cases.js';
import { registerPaymentSchema, type RegisterPaymentBody } from './payments.schemas.js';

@Controller('companies/:companyId/payments')
export class PaymentsController {
  constructor(
    private readonly registerPayment: RegisterPayment,
    private readonly listPayments: ListPayments,
  ) {}

  @Get()
  list(@Param('companyId', ParseIntPipe) companyId: number) {
    return this.listPayments.execute(companyId);
  }

  @Post()
  register(
    @Param('companyId', ParseIntPipe) companyId: number,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body(new ZodValidationPipe(registerPaymentSchema)) body: RegisterPaymentBody,
  ) {
    return this.registerPayment.execute(companyId, body, admin.id);
  }
}
