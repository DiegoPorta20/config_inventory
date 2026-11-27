import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  calendarDateIn,
  daysBetween,
  isCalendarDate,
  maxDate,
} from '../../src/shared/domain/calendar-date.js';

describe('calendar dates', () => {
  it('validates real calendar days only', () => {
    expect(isCalendarDate('2026-02-28')).toBe(true);
    expect(isCalendarDate('2024-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
    expect(isCalendarDate('2026-1-01')).toBe(false);
    expect(isCalendarDate('2026-01-01T00:00:00Z')).toBe(false);
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-05-10', 0)).toBe('2026-05-10');
  });

  it('adds months clamping to the last day of the target month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
    expect(addMonths('2026-12-31', 12)).toBe('2027-12-31');
  });

  it('counts days between dates', () => {
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
    expect(daysBetween('2026-01-31', '2026-01-01')).toBe(-30);
    expect(daysBetween('2026-03-07', '2026-03-07')).toBe(0);
  });

  it('picks the later date', () => {
    expect(maxDate('2026-01-01', '2026-01-02')).toBe('2026-01-02');
    expect(maxDate('2026-01-02', '2026-01-01')).toBe('2026-01-02');
  });

  it('reads the calendar day in America/Lima, not UTC', () => {
    // 02:30 UTC on the 2nd is 21:30 on the 1st in Lima (UTC-5).
    expect(calendarDateIn(new Date('2026-06-02T02:30:00Z'), 'America/Lima')).toBe('2026-06-01');
    // 05:00 UTC is exactly midnight in Lima: the new day starts.
    expect(calendarDateIn(new Date('2026-06-02T05:00:00Z'), 'America/Lima')).toBe('2026-06-02');
    expect(calendarDateIn(new Date('2026-06-02T04:59:59Z'), 'America/Lima')).toBe('2026-06-01');
  });
});
