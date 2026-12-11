import { describe, expect, it } from 'vitest';
import { evaluate, type ExprContext, type ExprValue } from '../src/core/expr';

function context(values: Record<string, ExprValue>): ExprContext {
  return { get: (path) => values[path] ?? null };
}

describe('受限条件表达式', () => {
  it('比较数字', () => {
    expect(evaluate('g.realm >= 5', context({ 'g.realm': 6 }))).toBe(true);
    expect(evaluate('g.realm >= 5', context({ 'g.realm': 4 }))).toBe(false);
    expect(evaluate('g.mind < 40', context({ 'g.mind': 30 }))).toBe(true);
  });

  it('逻辑与或非', () => {
    expect(evaluate('g.realm >= 5 && g.mind < 40', context({ 'g.realm': 5, 'g.mind': 30 }))).toBe(true);
    expect(evaluate('g.realm >= 5 && g.mind < 40', context({ 'g.realm': 5, 'g.mind': 60 }))).toBe(false);
    expect(evaluate('g.realm >= 5 || g.mind < 40', context({ 'g.realm': 1, 'g.mind': 30 }))).toBe(true);
    expect(evaluate('!flag.met', context({ 'flag.met': false }))).toBe(true);
    expect(evaluate('!flag.met', context({ 'flag.met': true }))).toBe(false);
  });

  it('括号改变优先级', () => {
    const values = { a: 2, b: 0, c: 2 };
    expect(evaluate('(a > 1 || b > 1) && c > 1', context(values))).toBe(true);
    expect(evaluate('a > 1 || b > 1 && c > 1', context({ a: 0, b: 2, c: 0 }))).toBe(false);
  });

  it('缺失路径按 null 处理', () => {
    expect(evaluate('flag.met_smith == 1', context({}))).toBe(false);
    expect(evaluate('flag.met_smith != 1', context({}))).toBe(true);
  });

  it('字符串比较', () => {
    expect(evaluate('g.path == "sect"', context({ 'g.path': 'sect' }))).toBe(true);
    expect(evaluate("g.path == 'sect'", context({ 'g.path': 'rogue' }))).toBe(false);
  });

  it('裸路径按真值判断', () => {
    expect(evaluate('flag.met', context({ 'flag.met': 1 }))).toBe(true);
    expect(evaluate('flag.met', context({ 'flag.met': 0 }))).toBe(false);
    expect(evaluate('flag.met', context({}))).toBe(false);
  });

  it('类型不同的比较为假', () => {
    expect(evaluate('g.realm > 1', context({ 'g.realm': 'sect' }))).toBe(false);
  });

  it('非法表达式抛错', () => {
    expect(() => evaluate('g.realm >=', context({}))).toThrow();
    expect(() => evaluate('g.realm @ 5', context({}))).toThrow();
    expect(() => evaluate('(g.realm >= 1', context({ 'g.realm': 1 }))).toThrow();
  });
});
