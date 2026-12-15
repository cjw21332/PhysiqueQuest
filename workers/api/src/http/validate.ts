import { HttpError } from '../auth/http';

/**
 * Nest's ValidationPipe({ whitelist, forbidNonWhitelisted, transform }) with class-validator 0.14 messages,
 * checked against fixtures generated from the real DTOs (backend/scripts/validation-fixtures.spec.ts).
 * A schema lists properties in DTO declaration order and each property's rules in decorator source order;
 * like class-validator, every failing rule is reported, bottom decorator first.
 */
export type Rule = { test: (value: unknown) => boolean; message: (property: string) => string; each?: boolean };
/** nestedEach: @ValidateNested({ each: true }), whose type message reads "each value in nested property …". */
export type Field = { rules?: Rule[]; optional?: boolean; transform?: (value: unknown) => unknown; nested?: Schema; nestedEach?: boolean };
export type Schema = Record<string, Field>;

// validator.js isLength: surrogate pairs and presentation sequences count as one character.
const charLength = (s: string) => s.length - (s.match(/[^️︎][️︎]/g) ?? []).length - (s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) ?? []).length;
// validator.js isISO8601 (13.x), with and without the strict 'T' separator.
const ISO8601 = /^([\+-]?\d{4}(?!\d{2}\b))((-?)((0[1-9]|1[0-2])(\3([12]\d|0[1-9]|3[01]))?|W([0-4]\d|5[0-3])(-?[1-7])?|(00[1-9]|0[1-9]\d|[12]\d{2}|3([0-5]\d|6[1-6])))([T\s]((([01]\d|2[0-3])((:?)[0-5]\d)?|24:?00)([\.,]\d+(?!:))?)?(\17[0-5]\d([\.,]\d+)?)?([zZ]|([\+-])([01]\d|2[0-3]):?([0-5]\d)?)?)?)?$/;
const ISO8601_T = /^([\+-]?\d{4}(?!\d{2}\b))((-?)((0[1-9]|1[0-2])(\3([12]\d|0[1-9]|3[01]))?|W([0-4]\d|5[0-3])(-?[1-7])?|(00[1-9]|0[1-9]\d|[12]\d{2}|3([0-5]\d|6[1-6])))([T]((([01]\d|2[0-3])((:?)[0-5]\d)?|24:?00)([\.,]\d+(?!:))?)?(\17[0-5]\d([\.,]\d+)?)?([zZ]|([\+-])([01]\d|2[0-3]):?([0-5]\d)?)?)?)?$/;
function validIsoDate(str: string): boolean {
  const ordinal = str.match(/^(\d{4})-?(\d{3})([ T]{1}\.*|$)/);
  if (ordinal) {
    const year = Number(ordinal[1]), day = Number(ordinal[2]);
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? day <= 366 : day <= 365;
  }
  const [, year, month, day] = (str.match(/(\d{4})-?(\d{0,2})-?(\d*)/) as RegExpMatchArray).map(Number);
  const d = new Date(`${year}-${month ? `0${month}`.slice(-2) : month || '01'}-${day ? `0${day}`.slice(-2) : day || '01'}`);
  return month && day ? d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month && d.getUTCDate() === day : true;
}
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number';

export const r = {
  isString: (): Rule => ({ test: isStr, message: p => `${p} must be a string` }),
  minLength: (n: number): Rule => ({ test: v => isStr(v) && charLength(v) >= n, message: p => `${p} must be longer than or equal to ${n} characters` }),
  maxLength: (n: number): Rule => ({ test: v => isStr(v) && charLength(v) <= n, message: p => `${p} must be shorter than or equal to ${n} characters` }),
  isIn: (values: readonly unknown[]): Rule => ({ test: v => values.some(x => x === v), message: p => `${p} must be one of the following values: ${values.join(', ')}` }),
  isNumberString: (): Rule => ({ test: v => isStr(v) && /^[+-]?([0-9]*[.])?[0-9]+$/.test(v), message: p => `${p} must be a number string` }),
  isDateString: (o: { strict?: boolean; strictSeparator?: boolean } = {}): Rule => ({
    test: v => isStr(v) && (o.strictSeparator ? ISO8601_T : ISO8601).test(v) && (!o.strict || validIsoDate(v)),
    message: p => `${p} must be a valid ISO 8601 date string`,
  }),
  matches: (re: RegExp): Rule => ({ test: v => isStr(v) && re.test(v), message: p => `${p} must match ${re} regular expression` }),
  isInt: (): Rule => ({ test: v => isNum(v) && Number.isInteger(v), message: p => `${p} must be an integer number` }),
  isNumber: (): Rule => ({ test: v => isNum(v) && Number.isFinite(v), message: p => `${p} must be a number conforming to the specified constraints` }),
  min: (n: number): Rule => ({ test: v => isNum(v) && v >= n, message: p => `${p} must not be less than ${n}` }),
  max: (n: number): Rule => ({ test: v => isNum(v) && v <= n, message: p => `${p} must not be greater than ${n}` }),
  isBoolean: (): Rule => ({ test: v => typeof v === 'boolean', message: p => `${p} must be a boolean value` }),
  isArray: (): Rule => ({ test: Array.isArray, message: p => `${p} must be an array` }),
  arrayMinSize: (n: number): Rule => ({ test: v => Array.isArray(v) && v.length >= n, message: p => `${p} must contain at least ${n} elements` }),
  arrayMaxSize: (n: number): Rule => ({ test: v => Array.isArray(v) && v.length <= n, message: p => `${p} must contain no more than ${n} elements` }),
  arrayUnique: (): Rule => ({ test: v => Array.isArray(v) && new Set(v).size === v.length, message: p => `All ${p}'s elements must be unique` }),
  isTimeZone: (): Rule => ({ test: v => { if (!isStr(v)) return false; try { new Intl.DateTimeFormat(undefined, { timeZone: v }); return true; } catch { return false; } }, message: p => `${p} must be a valid IANA time-zone` }),
  defined: (): Rule => ({ test: v => v !== undefined && v !== null, message: p => `${p} should not be null or undefined` }),
  each: (rule: Rule): Rule => ({ ...rule, each: true }),
};
export const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
export const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

function run(rule: Rule, value: unknown): boolean {
  // class-validator applies an `each` rule to every element of an array, otherwise to the value itself.
  return rule.each && Array.isArray(value) ? value.every(v => rule.test(v)) : rule.test(value);
}

function check(schema: Schema, input: Record<string, unknown>, prefix: string, messages: string[]): Record<string, unknown> {
  for (const key of Object.keys(input)) if (!(key in schema)) messages.push(`${prefix}property ${key} should not exist`);
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(schema)) {
    const value = field.transform ? field.transform(input[key]) : input[key];
    if (value !== undefined) out[key] = value;
    if (field.optional && (value === null || value === undefined)) continue;
    const failed = (field.rules ?? []).filter(rule => !run(rule, value));
    for (const rule of failed.reverse()) messages.push(prefix + (rule.each ? `each value in ${rule.message(key)}` : rule.message(key)));
    if (field.nested && value !== undefined) {
      if (Array.isArray(value)) {
        out[key] = value.map((item, i) => item !== null && typeof item === 'object' && !Array.isArray(item)
          ? check(field.nested!, item as Record<string, unknown>, `${prefix}${key}.${i}.`, messages)
          : (messages.push(`${prefix}${key}.${field.nestedEach ? 'each value in ' : ''}nested property ${key} must be either object or array`), item));
      } else if (value !== null && typeof value === 'object') {
        out[key] = check(field.nested, value as Record<string, unknown>, `${prefix}${key}.`, messages);
      } else {
        messages.push(`${prefix}${field.nestedEach ? 'each value in ' : ''}nested property ${key} must be either object or array`);
      }
    }
  }
  return out;
}

/** The validated, whitelisted body (undefined fields omitted), or Nest's 400 { message: string[], error, statusCode }. */
export function validate<T = Record<string, unknown>>(schema: Schema, body: unknown): T {
  const messages: string[] = [];
  const value = check(schema, (body ?? {}) as Record<string, unknown>, '', messages);
  if (messages.length) throw new HttpError(400, { message: messages, error: 'Bad Request', statusCode: 400 });
  return value as T;
}

/** ParseIntPipe after DefaultValuePipe: absent → fallback; else a whole number string. */
export function parseIntPipe(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  if (!/^-?\d+$/.test(raw) || !Number.isFinite(Number(raw))) {
    throw new HttpError(400, { message: 'Validation failed (numeric string is expected)', error: 'Bad Request', statusCode: 400 });
  }
  return Number(raw);
}
