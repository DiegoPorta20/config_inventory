import { Injectable } from '@nestjs/common';
import { NotFoundError } from '../../../../shared/domain/errors.js';
import type { Plan } from '../../domain/plan.js';
import { PlanRepository, type NewPlan, type PlanChanges } from '../ports/plan.repository.js';

@Injectable()
export class ListPlans {
  constructor(private readonly plans: PlanRepository) {}

  execute(): Promise<Plan[]> {
    return this.plans.findAll();
  }
}

@Injectable()
export class GetPlan {
  constructor(private readonly plans: PlanRepository) {}

  async execute(id: number): Promise<Plan> {
    const plan = await this.plans.findById(id);
    if (!plan) throw new NotFoundError('Plan', id);
    return plan;
  }
}

@Injectable()
export class CreatePlan {
  constructor(private readonly plans: PlanRepository) {}

  execute(input: NewPlan): Promise<Plan> {
    return this.plans.create(input);
  }
}

@Injectable()
export class UpdatePlan {
  constructor(private readonly plans: PlanRepository) {}

  async execute(id: number, changes: PlanChanges): Promise<Plan> {
    if (!(await this.plans.findById(id))) throw new NotFoundError('Plan', id);
    return this.plans.update(id, changes);
  }
}

@Injectable()
export class DeletePlan {
  constructor(private readonly plans: PlanRepository) {}

  async execute(id: number): Promise<void> {
    if (!(await this.plans.findById(id))) throw new NotFoundError('Plan', id);
    await this.plans.delete(id);
  }
}
