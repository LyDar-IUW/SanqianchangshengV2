import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../src/core/version';

describe('存档结构版本', () => {
  it('从 1 开始', () => {
    expect(SCHEMA_VERSION).toBe(1);
  });
});
