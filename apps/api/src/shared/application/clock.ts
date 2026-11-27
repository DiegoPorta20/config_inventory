import type { CalendarDate } from '../domain/calendar-date.js';

/** Source of "today" for the business. Tests replace it with a fixed day. */
export abstract class Clock {
  /** The current calendar day in the business time zone (`BUSINESS_TIMEZONE`). */
  abstract today(): CalendarDate;
}
