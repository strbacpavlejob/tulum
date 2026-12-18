import { afterEach, describe, expect, it } from '@jest/globals';
import { capacityDisabled, isEventFull } from './capacity';

describe('capacityDisabled', () => {
  const flag = process.env.CAPACITY_DISABLED;

  afterEach(() => {
    if (flag === undefined) delete process.env.CAPACITY_DISABLED;
    else process.env.CAPACITY_DISABLED = flag;
  });

  it('is on while CAPACITY_DISABLED is unset', () => {
    delete process.env.CAPACITY_DISABLED;
    expect(capacityDisabled()).toBe(true);
  });

  it.each([
    ['true', true],
    ['1', true],
    ['', true],
    ['yes', true],
    ['false', false],
    [' FALSE ', false],
    ['0', false],
  ])('reads CAPACITY_DISABLED=%p as %p', (value, disabled) => {
    process.env.CAPACITY_DISABLED = value;
    expect(capacityDisabled()).toBe(disabled);
  });
});

describe('isEventFull', () => {
  it('is full once as many guests go as the venue holds', () => {
    expect(isEventFull(300, 300)).toBe(true);
    expect(isEventFull(301, 300)).toBe(true);
  });

  it('has spots left below the capacity', () => {
    expect(isEventFull(0, 300)).toBe(false);
    expect(isEventFull(299, 300)).toBe(false);
  });

  it('never fills a venue without a capacity', () => {
    expect(isEventFull(5, null)).toBe(false);
    expect(isEventFull(5, undefined)).toBe(false);
    expect(isEventFull(5, 0)).toBe(false);
  });
});
