import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env.js';
import { Clock } from '../application/clock.js';
import { calendarDateIn, type CalendarDate } from '../domain/calendar-date.js';

@Injectable()
export class SystemClock extends Clock {
  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  today(): CalendarDate {
    return calendarDateIn(new Date(), this.env.BUSINESS_TIMEZONE);
  }
}

@Global()
@Module({
  providers: [{ provide: Clock, useClass: SystemClock }],
  exports: [Clock],
})
export class ClockModule {}
