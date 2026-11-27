import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/presentation/zod-validation.pipe.js';
import {
  CreatePlan,
  DeletePlan,
  GetPlan,
  ListPlans,
  UpdatePlan,
} from '../application/use-cases/plan-use-cases.js';
import {
  createPlanSchema,
  updatePlanSchema,
  type CreatePlanBody,
  type UpdatePlanBody,
} from './plans.schemas.js';

/** Only the super administrator signs in here, so the global session guard is the access control. */
@Controller('plans')
export class PlansController {
  constructor(
    private readonly listPlans: ListPlans,
    private readonly getPlan: GetPlan,
    private readonly createPlan: CreatePlan,
    private readonly updatePlan: UpdatePlan,
    private readonly deletePlan: DeletePlan,
  ) {}

  @Get()
  list() {
    return this.listPlans.execute();
  }

  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.getPlan.execute(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createPlanSchema)) body: CreatePlanBody) {
    return this.createPlan.execute(body);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(updatePlanSchema)) body: UpdatePlanBody,
  ) {
    return this.updatePlan.execute(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.deletePlan.execute(id);
  }
}
