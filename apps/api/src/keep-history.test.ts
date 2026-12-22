import { describe, expect, it } from 'vitest';
import { describeRows, type ExpiringRow, isHistoryRow } from './keep-history.ts';

const TTL = Date.parse('2027-02-16T00:00:00Z') / 1000;
const row = (pk: string, sk: string, kind?: string): ExpiringRow => ({
  pk,
  sk,
  ttl: TTL,
  ...(kind ? { kind } : {}),
});
const entry = row('USER#u1', 'DAY#2026-11-18#01ABC', 'entry');
const weight = row('USER#u1', 'WEIGHT#2026-11-19', 'weight');
const quota = row('QUOTA#scan#2026-11-18', 'USER#u1');

describe('isHistoryRow', () => {
  it('takes diary and weight rows', () => {
    expect([entry, weight].every(isHistoryRow)).toBe(true);
  });

  it.each([
    ['a scan quota', quota],
    ['the global scan quota', row('QUOTA#scan#2026-11-18', 'GLOBAL')],
    ['a profile', row('USER#u1', 'PROFILE', 'profile')],
    ['a diary key without its kind', row('USER#u1', 'DAY#2026-11-18#01ABC')],
    ['a kind that does not match the key', row('USER#u1', 'WEIGHT#2026-11-18', 'entry')],
  ])('leaves %s alone', (_name, r) => {
    expect(isHistoryRow(r)).toBe(false);
  });
});

describe('describeRows', () => {
  it('shows counts and dates without user ids', () => {
    const lines = describeRows([entry, weight, quota]);
    expect(lines).toEqual([
      'entry: 1 rows, dated 2026-11-18..2026-11-18, expiring 2027-02-16..2027-02-16',
      'weight: 1 rows, dated 2026-11-19..2026-11-19, expiring 2027-02-16..2027-02-16',
      'keeps its ttl: QUOTA / no kind: 1 rows',
    ]);
    expect(lines.join()).not.toContain('u1');
  });
});
