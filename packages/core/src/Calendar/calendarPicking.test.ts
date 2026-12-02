// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file calendarPicking.test.ts
 * @input vitest, the shared range-pick and key-target rules
 * @output Tests what a range pick does and where a key moves focus, the
 *   rules Calendar and the DateRangeInput sheet share
 * @position Testing for calendarPicking.ts
 */

import {describe, expect, it, vi} from 'vitest';
import {plainDateFromISO, plainDateToISO} from '../utils/plainDate';
import {
  cancelsRangeStart,
  pickRangeDay,
  rangePickMessage,
  resolveKeyTarget,
} from './calendarPicking';

const day = plainDateFromISO;

describe('pickRangeDay', () => {
  it('marks a start, then ends the range in date order', () => {
    expect(pickRangeDay(null, day('2026-07-12'), undefined)).toEqual({
      kind: 'start',
      start: '2026-07-12',
    });
    expect(pickRangeDay('2026-07-12', day('2026-07-20'), undefined)).toEqual({
      kind: 'complete',
      range: {start: '2026-07-12', end: '2026-07-20'},
    });
    expect(pickRangeDay('2026-08-02', day('2026-07-28'), undefined)).toEqual({
      kind: 'complete',
      range: {start: '2026-07-28', end: '2026-08-02'},
    });
  });

  it('ends a one-day range on the start, unless the minimum span is longer', () => {
    expect(pickRangeDay('2026-07-12', day('2026-07-12'), 1)).toEqual({
      kind: 'complete',
      range: {start: '2026-07-12', end: '2026-07-12'},
    });
    expect(pickRangeDay('2026-07-12', day('2026-07-12'), 2)).toEqual({
      kind: 'cleared',
    });
  });
});

describe('resolveKeyTarget', () => {
  const options = {
    calendar: 'gregory' as const,
    min: null,
    max: null,
    isDateDisabled: () => false,
  };

  it('moves by a day or a week across a month edge', () => {
    const target = resolveKeyTarget({
      ...options,
      from: day('2026-07-31'),
      delta: 1,
      offset: 1,
    });
    expect(target && plainDateToISO(target)).toBe('2026-08-01');
  });

  it('pages by a month, keeping the day and clamping it', () => {
    const target = resolveKeyTarget({
      ...options,
      from: day('2026-01-31'),
      delta: 1,
      unit: 'months',
    });
    expect(target && plainDateToISO(target)).toBe('2026-02-28');
  });

  it('skips disabled days and stops at a bound', () => {
    const weekdays = (date: {year: number; month: number; day: number}) =>
      new Date(date.year, date.month - 1, date.day).getDay() % 6 === 0;
    const target = resolveKeyTarget({
      ...options,
      isDateDisabled: weekdays,
      from: day('2026-07-17'),
      delta: 1,
      offset: 1,
    });
    expect(target && plainDateToISO(target)).toBe('2026-07-20');
    expect(
      resolveKeyTarget({
        ...options,
        max: day('2026-07-17'),
        from: day('2026-07-17'),
        delta: 1,
        offset: 1,
      }),
    ).toBeNull();
  });
});

describe('rangePickMessage', () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    `${key} ${JSON.stringify(values)}`;

  it('names the start, the cleared start, and the range in date order', () => {
    const date = day('2026-07-20');
    expect(
      rangePickMessage(
        {kind: 'start', start: '2026-07-20'},
        date,
        t,
        'gregory',
        'en-US',
      ),
    ).toBe(
      '@astryx.calendar.rangeStartAnnounce {"date":"Monday, July 20, 2026"}',
    );
    expect(
      rangePickMessage({kind: 'cleared'}, date, t, 'gregory', 'en-US'),
    ).toBe(
      '@astryx.calendar.rangeClearedAnnounce {"date":"Monday, July 20, 2026"}',
    );
    expect(
      rangePickMessage(
        {kind: 'complete', range: {start: '2026-07-12', end: '2026-07-20'}},
        date,
        t,
        'gregory',
        'en-US',
      ),
    ).toBe(
      '@astryx.calendar.rangeCompleteAnnounce {"start":"Sunday, July 12, 2026","end":"Monday, July 20, 2026"}',
    );
  });
});

describe('cancelsRangeStart', () => {
  const press = (key: string) => {
    const event = {
      key,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    return event;
  };

  it('takes Escape while a start is marked, and stops it', () => {
    const event = press('Escape');
    expect(
      cancelsRangeStart(
        event as unknown as Parameters<typeof cancelsRangeStart>[0],
        '2026-07-12',
      ),
    ).toBe(true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it('leaves Escape alone with no start, and other keys always', () => {
    for (const [key, start] of [
      ['Escape', null],
      ['Enter', '2026-07-12'],
    ] as const) {
      const event = press(key);
      expect(
        cancelsRangeStart(
          event as unknown as Parameters<typeof cancelsRangeStart>[0],
          start,
        ),
      ).toBe(false);
      expect(event.stopPropagation).not.toHaveBeenCalled();
    }
  });
});
