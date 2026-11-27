import { Module } from '@nestjs/common';
import { PlanRepository } from './application/ports/plan.repository.js';
import {
  CreatePlan,
  DeletePlan,
  GetPlan,
  ListPlans,
  UpdatePlan,
} from './application/use-cases/plan-use-cases.js';
import { DrizzlePlanRepository } from './infrastructure/drizzle-plan.repository.js';
import { PlansController } from './presentation/plans.controller.js';

@Module({
  controllers: [PlansController],
  providers: [
    ListPlans,
    GetPlan,
    CreatePlan,
    UpdatePlan,
    DeletePlan,
    { provide: PlanRepository, useClass: DrizzlePlanRepository },
  ],
  exports: [PlanRepository],
})
export class PlansModule {}
