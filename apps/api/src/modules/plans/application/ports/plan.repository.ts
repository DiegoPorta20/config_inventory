import type { Plan } from '../../domain/plan.js';

export interface NewPlan {
  name: string;
  description: string | null;
  priceMonthlyPen: number;
  maxUsers: number | null;
  maxProducts: number | null;
  isActive: boolean;
}

export type PlanChanges = Partial<NewPlan>;

export abstract class PlanRepository {
  abstract findAll(): Promise<Plan[]>;
  abstract findById(id: number): Promise<Plan | null>;
  abstract create(plan: NewPlan): Promise<Plan>;
  abstract update(id: number, changes: PlanChanges): Promise<Plan>;
  /** Fails with a ConflictError while a company still uses the plan. */
  abstract delete(id: number): Promise<void>;
}
