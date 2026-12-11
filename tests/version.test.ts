import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../src/core/version';

describe('存档结构版本', () => {
  it('是正整数', () => {
    expect(Number.isInteger(SCHEMA_VERSION)).toBe(true);
    expect(SCHEMA_VERSION).toBeGreaterThan(0);
  });
});
