export type ExprValue = number | string | boolean | null;

export interface ExprContext {
  get(path: string): ExprValue;
}

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'path'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'end' };

const OPERATORS = ['>=', '<=', '==', '!=', '&&', '||', '>', '<', '!', '(', ')'];

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < source.length) {
    const char = source[index];
    if (char === undefined) break;

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (char === '"' || char === "'") {
      const quote = char;
      let value = '';
      index += 1;
      while (index < source.length && source[index] !== quote) {
        value += source[index];
        index += 1;
      }
      if (source[index] !== quote) throw new Error(`表达式字符串未闭合：${source}`);
      index += 1;
      tokens.push({ kind: 'string', value });
      continue;
    }

    if (/[0-9]/.test(char) || (char === '-' && /[0-9]/.test(source[index + 1] ?? ''))) {
      let value = '';
      while (index < source.length && /[0-9.\-]/.test(source[index] ?? '')) {
        value += source[index];
        index += 1;
      }
      const parsed = Number(value);
      if (Number.isNaN(parsed)) throw new Error(`表达式数字非法：${value}`);
      tokens.push({ kind: 'number', value: parsed });
      continue;
    }

    const operator = OPERATORS.find((candidate) => source.startsWith(candidate, index));
    if (operator) {
      tokens.push({ kind: 'op', value: operator });
      index += operator.length;
      continue;
    }

    if (/[A-Za-z_]/.test(char)) {
      let value = '';
      while (index < source.length && /[A-Za-z0-9_.]/.test(source[index] ?? '')) {
        value += source[index];
        index += 1;
      }
      tokens.push({ kind: 'path', value });
      continue;
    }

    throw new Error(`表达式存在无法识别的字符「${char}」：${source}`);
  }

  tokens.push({ kind: 'end' });
  return tokens;
}

function compare(left: ExprValue, operator: string, right: ExprValue): boolean {
  if (left === null || right === null) return operator === '!=';
  if (typeof left !== typeof right) return operator === '!=';

  switch (operator) {
    case '==':
      return left === right;
    case '!=':
      return left !== right;
    case '>':
      return typeof left === 'number' && typeof right === 'number' && left > right;
    case '<':
      return typeof left === 'number' && typeof right === 'number' && left < right;
    case '>=':
      return typeof left === 'number' && typeof right === 'number' && left >= right;
    case '<=':
      return typeof left === 'number' && typeof right === 'number' && left <= right;
    default:
      throw new Error(`未知的比较运算符：${operator}`);
  }
}

class Parser {
  private index = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly context: ExprContext,
  ) {}

  parse(): boolean {
    const value = this.parseOr();
    const token = this.peek();
    if (token.kind !== 'end') throw new Error('表达式存在多余的内容');
    return value;
  }

  private peek(): Token {
    const token = this.tokens[this.index];
    if (!token) throw new Error('表达式意外结束');
    return token;
  }

  private take(): Token {
    const token = this.peek();
    this.index += 1;
    return token;
  }

  private parseOr(): boolean {
    let value = this.parseAnd();
    while (this.peek().kind === 'op' && (this.peek() as { value: string }).value === '||') {
      this.take();
      value = this.parseAnd() || value;
    }
    return value;
  }

  private parseAnd(): boolean {
    let value = this.parseUnary();
    while (this.peek().kind === 'op' && (this.peek() as { value: string }).value === '&&') {
      this.take();
      value = this.parseUnary() && value;
    }
    return value;
  }

  private parseUnary(): boolean {
    const token = this.peek();
    if (token.kind === 'op' && token.value === '!') {
      this.take();
      return !this.parseUnary();
    }
    return this.parseComparison();
  }

  private parseComparison(): boolean {
    const token = this.take();

    if (token.kind === 'op' && token.value === '(') {
      const value = this.parseOr();
      const close = this.take();
      if (close.kind !== 'op' || close.value !== ')') throw new Error('表达式括号未闭合');
      return value;
    }

    const left = this.readValue(token);
    const next = this.peek();
    if (next.kind !== 'op' || !['>=', '<=', '==', '!=', '>', '<'].includes(next.value)) {
      return left !== null && left !== false && left !== 0 && left !== '';
    }

    this.take();
    const right = this.readValue(this.take());
    return compare(left, next.value, right);
  }

  private readValue(token: Token): ExprValue {
    if (token.kind === 'number' || token.kind === 'string') return token.value;
    if (token.kind === 'path') return this.context.get(token.value);
    throw new Error('表达式缺少可用的值');
  }
}

/**
 * 受限条件表达式：只支持路径读取、比较、逻辑与括号，不支持函数调用与赋值。
 * 这样条件可以被静态校验，也不会有任何副作用。
 */
export function evaluate(expression: string, context: ExprContext): boolean {
  return new Parser(tokenize(expression), context).parse();
}

/** 静态校验表达式能否解析；返回 null 表示通过，否则返回错误信息 */
export function validateExpression(expression: string): string | null {
  try {
    new Parser(tokenize(expression), { get: () => null }).parse();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
