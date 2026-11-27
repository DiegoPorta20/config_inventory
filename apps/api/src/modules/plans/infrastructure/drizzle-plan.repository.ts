import { Injectable } from '@nestjs/common';
import { eq, sql, type SQL } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../../shared/domain/errors.js';
import { DatabaseService } from '../../../shared/infrastructure/database/database.service.js';
import {
  isDuplicateEntry,
  isReferencedRow,
} from '../../../shared/infrastructure/database/mysql-errors.js';
import { companies, plans } from '../../../shared/infrastructure/database/schema.js';
import {
  PlanRepository,
  type NewPlan,
  type PlanChanges,
} from '../application/ports/plan.repository.js';
import type { Plan } from '../domain/plan.js';

const DUPLICATE_NAME = 'A plan with this name already exists';

@Injectable()
export class DrizzlePlanRepository extends PlanRepository {
  constructor(private readonly database: DatabaseService) {
    super();
  }

  private selectPlans(where?: SQL) {
    return this.database.db
      .select({
        id: plans.id,
        name: plans.name,
        description: plans.description,
        priceMonthlyPen: plans.priceMonthlyPen,
        maxUsers: plans.maxUsers,
        maxProducts: plans.maxProducts,
        isActive: plans.isActive,
        companyCount: sql<number>`COUNT(${companies.id})`.mapWith(Number),
        createdAt: plans.createdAt,
        updatedAt: plans.updatedAt,
      })
      .from(plans)
      .leftJoin(companies, eq(companies.planId, plans.id))
      .where(where)
      .groupBy(plans.id);
  }

  findAll(): Promise<Plan[]> {
    return this.selectPlans().orderBy(plans.priceMonthlyPen, plans.name);
  }

  async findById(id: number): Promise<Plan | null> {
    const [row] = await this.selectPlans(eq(plans.id, id)).limit(1);
    return row ?? null;
  }

  async create(plan: NewPlan): Promise<Plan> {
    try {
      const [result] = await this.database.db.insert(plans).values(plan);
      return this.requireById(result.insertId);
    } catch (error) {
      if (isDuplicateEntry(error)) throw new ConflictError(DUPLICATE_NAME);
      throw error;
    }
  }

  async update(id: number, changes: PlanChanges): Promise<Plan> {
    const values = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    if (Object.keys(values).length > 0) {
      try {
        await this.database.db.update(plans).set(values).where(eq(plans.id, id));
      } catch (error) {
        if (isDuplicateEntry(error)) throw new ConflictError(DUPLICATE_NAME);
        throw error;
      }
    }
    return this.requireById(id);
  }

  async delete(id: number): Promise<void> {
    try {
      await this.database.db.delete(plans).where(eq(plans.id, id));
    } catch (error) {
      if (isReferencedRow(error)) {
        throw new ConflictError('The plan is assigned to companies; deactivate it instead');
      }
      throw error;
    }
  }

  private async requireById(id: number): Promise<Plan> {
    const plan = await this.findById(id);
    if (!plan) throw new NotFoundError('Plan', id);
    return plan;
  }
}
