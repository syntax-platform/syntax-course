// The one place the maths library is used: the Cortex Compute Engine (@cortex-js/compute-engine
// 0.212.0, MIT). We do not write a maths engine. This file only asks it three things, and names
// which of its several comparisons is used for what, because they do not answer alike:
//
//   1. Read a piece of maths exactly as it was written. The library tidies what it reads unless
//      told not to (it turns x/x into 1, which drops the case where x is zero), so everything here
//      is read in its "raw" form, with the tidying off.
//   2. The value of that maths at a point, in exact arithmetic (2/3 stays 2/3).
//   3. Whether two pieces are the same for every value of their letters: the library's identity
//      test (isIdenticallyEqual). It answers true, or "not known". Its comparison by value
//      (isEqual) is used only between two plain numbers, where it does decide; between pieces that
//      hold a letter it answers "not known" and is never asked.
//
// Two things the library does by default are turned off here, both found by the written list of
// pairs (components/test/marking-pairs.ts):
//   - A letter in front of a bracket, x(y + z), is read as a function called x unless the library
//     is told that x is a number. Every letter is declared a real number when the engine is made.
//   - The library works with complex numbers, so the root of -2 times the root of -1 comes out as
//     a real number. Here a value counts only if every part of the piece has a real value on the
//     way: a root of a negative, or a division by zero, anywhere inside means "no value".
import { ComputeEngine, isFunction, isNumber as isPlainNumber } from '@cortex-js/compute-engine'
import type { Expression as Expr } from '@cortex-js/compute-engine'

type Engine = InstanceType<typeof ComputeEngine>

/** Every letter is a real number. Not e and i: the library keeps those as its two constants. */
const LETTERS = [...'abcdfghjklmnopqrstuvwxyz', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

let made: Engine | null = null
function engine(): Engine {
  if (!made) {
    made = new ComputeEngine()
    for (const letter of LETTERS) made.declare(letter, 'real')
  }
  return made
}

/** A piece of maths as it was written, read and kept untidied. */
export interface Maths {
  text: string
  /** The letters whose value is open, sorted. Constants such as pi are not letters. */
  letters: string[]
  /** The library's own form. Nothing outside this file looks inside it. */
  expr: Expr
  /** The parts inside it that can fail to have a real value: roots, powers, divisions, logs. */
  parts: Expr[]
  /** Whether this reading is held for reuse. The values of a held piece are held too. */
  held: boolean
}

/** Why a piece of text does not read as one piece of maths with a value. */
export type Trouble = 'empty' | 'not-maths' | 'numbers-together' | 'minus-after-value' | 'imaginary'

/** Things the library reads without complaint that are not one piece of maths with a value. */
const NOT_A_VALUE = new Set(['Sequence', 'Range', 'Error', 'Equal', 'NotEqual', 'Less', 'LessEqual', 'Greater', 'GreaterEqual', 'Approx', 'Congruent', 'Tuple', 'List', 'Set'])

/** A bare number, a negative one, or a fraction of two: what a person reads as "a number". */
const isNumber = (json: unknown): boolean =>
  typeof json === 'number' ||
  (json !== null && typeof json === 'object' && !Array.isArray(json) && 'num' in json) ||
  (Array.isArray(json) && ((json[0] === 'Negate' && isNumber(json[1])) || ((json[0] === 'Divide' || json[0] === 'Rational') && isNumber(json[1]) && isNumber(json[2]))))
const isNegative = (json: unknown) => (typeof json === 'number' && json < 0) || (Array.isArray(json) && json[0] === 'Negate')

/**
 * What is wrong with the library's reading, or null. Two readings are refused although the library
 * accepts them, because it reads them as a product and a person does not: two numbers side by side
 * ("2 3" is not 6), and a negative straight after another value ("x -3" is not x times -3).
 */
function trouble(json: unknown): Trouble | null {
  // The library reads the letter i as the root of minus one. This rule works with real values only.
  if (typeof json === 'string') return json === 'Nothing' || json.startsWith("'") ? 'not-maths' : json === 'i' || json === 'ImaginaryUnit' ? 'imaginary' : null
  if (!Array.isArray(json)) return null
  const head = json[0]
  if (typeof head === 'string' && NOT_A_VALUE.has(head)) return 'not-maths'
  // A pair of brackets with nothing between them.
  if (head === 'Delimiter' && json.length === 1) return 'not-maths'
  if (head === 'InvisibleOperator') {
    for (let i = 2; i < json.length; i++) {
      if (isNegative(json[i])) return 'minus-after-value'
      if (isNumber(json[i]) && isNumber(json[i - 1])) return 'numbers-together'
    }
  }
  for (let i = 1; i < json.length; i++) {
    const inner = trouble(json[i])
    if (inner) return inner
  }
  return null
}

/** Parts that always have a real value when what is inside them does. */
const ALWAYS_REAL = new Set(['Add', 'Subtract', 'Multiply', 'Negate', 'InvisibleOperator', 'Delimiter', 'Abs'])
const wholeFromZero = (e: Expr | undefined) => typeof e?.json === 'number' && Number.isInteger(e.json) && e.json >= 0
const numberNotZero = (e: Expr | undefined) => typeof e?.json === 'number' && e.json !== 0

/** The parts of a piece that have to be worked out on their own to know the piece has a real value. */
function partsToWatch(e: Expr, out: Expr[] = []): Expr[] {
  if (!isFunction(e)) return out
  for (const part of e.ops) {
    if (isFunction(part)) {
      const sure = ALWAYS_REAL.has(part.operator) || (part.operator === 'Power' && wholeFromZero(part.ops[1])) || (part.operator === 'Divide' && numberNotZero(part.ops[1]))
      if (!sure) out.push(part)
    }
    partsToWatch(part, out)
  }
  return out
}

type Read = { maths: Maths; trouble: null } | { maths: null; trouble: Trouble }
const kept = new Map<string, Read>()

function read(text: string, keep: boolean): Read {
  const key = text.trim()
  const had = kept.get(key)
  if (had) return had
  let result: Read = { maths: null, trouble: key ? 'not-maths' : 'empty' }
  // The library joins digits across a space: it reads "1 2" as twelve. A person does not.
  if (/\d\s+\d/.test(key)) result = { maths: null, trouble: 'numbers-together' }
  else if (key) {
    try {
      const expr = engine().parse(key, { form: 'raw' })
      if (expr.isValid) {
        const why = trouble(expr.json)
        result = why ? { maths: null, trouble: why } : { maths: { text: key, letters: [...expr.unknowns].sort(), expr, parts: partsToWatch(expr), held: keep }, trouble: null }
      }
    } catch {
      // The library could not read it at all: it stays "not maths".
    }
  }
  if (keep) {
    if (kept.size > 2000) kept.clear()
    kept.set(key, result)
  }
  return result
}

/**
 * Read a piece of maths written as LaTeX, or null when it does not read as one piece with a value.
 * A search that reads thousands of lines once each passes keep = false, so they are not all held.
 */
export const readMaths = (text: string, keep = true): Maths | null => read(text, keep).maths

/** Why a piece of text does not read as maths, or null when it does. */
export const troubleWith = (text: string): Trouble | null => read(text, true).trouble

/** A value for every letter, each a number written as LaTeX: { x: "\\frac{2}{3}" }. */
export type Point = Record<string, string>

export type Value =
  | { real: true; n: number; /** As maths, for showing. */ says: string; expr: Expr }
  | { real: false }

const NO_VALUE: Value = { real: false }
const numbers = new Map<string, Expr>()
const numberOf = (latex: string): Expr => {
  let n = numbers.get(latex)
  if (!n) numbers.set(latex, (n = engine().parse(latex)))
  return n
}

const values = new Map<string, Value>()

/** The value of a piece of maths at a point, or "no real value" (a division by zero, a root of a negative). */
export function valueAt(maths: Maths, point: Point): Value {
  if (!maths.held) return work(maths, point)
  const key = `${maths.text}|${maths.letters.map(letter => point[letter]).join(',')}`
  let value = values.get(key)
  if (!value) {
    if (values.size > 4000) values.clear()
    values.set(key, (value = work(maths, point)))
  }
  return value
}

/** The library's value as a real number, or null when it is not one. */
function real(v: Expr): number | null {
  // A value the library keeps in symbols, such as 2 pi, is read through its decimal.
  const n = isPlainNumber(v) ? v : v.N()
  return isPlainNumber(n) && Number.isFinite(n.re) && n.im === 0 ? n.re : null
}

function work(maths: Maths, point: Point): Value {
  try {
    const at: Record<string, Expr> = {}
    for (const letter of maths.letters) {
      const n = point[letter]
      if (n === undefined) return NO_VALUE
      at[letter] = numberOf(n)
    }
    const put = (e: Expr) => (maths.letters.length ? e.subs(at) : e).evaluate()
    const v = put(maths.expr)
    const n = real(v)
    if (n === null) return NO_VALUE
    // A real result reached through something that is not real is not a value.
    for (const part of maths.parts) if (real(put(part)) === null) return NO_VALUE
    return { real: true, n, says: v.latex, expr: v }
  } catch {
    return NO_VALUE
  }
}

/**
 * Two values, compared with the library's comparison by value. Between two plain numbers it decides
 * exactly: 2/3 and 4/6 are equal, and the root of 2 and 1.4142135623730951 are not. "close" means
 * it gave no answer and the two decimals are nearer than rounding can separate: that decides nothing.
 */
export function howTheyCompare(a: Value & { real: true }, b: Value & { real: true }): 'equal' | 'differ' | 'close' {
  let byValue: boolean | undefined
  try {
    byValue = a.expr.isEqual(b.expr)
  } catch {
    byValue = undefined
  }
  if (byValue !== undefined) return byValue ? 'equal' : 'differ'
  return Math.abs(a.n - b.n) > 1e-6 * Math.max(1, Math.abs(a.n), Math.abs(b.n)) ? 'differ' : 'close'
}

/**
 * The library's identity test on two pieces as written: true when it can show they are the same
 * for every value of their letters, undefined when it cannot say. It is never taken as "different".
 */
export function provedSame(a: Maths, b: Maths): boolean | undefined {
  try {
    return a.expr.isIdenticallyEqual(b.expr)
  } catch {
    return undefined
  }
}

/**
 * A piece multiplied out and collected, as LaTeX ("3(x + 4)" gives "3x+12"), or null when the
 * library cannot. Used where keypad questions are checked, to work out an answer asked for that
 * way; the result is then proved equal by the kind's own rule, so a wrong one cannot get through.
 */
export function expanded(latex: string): string | null {
  try {
    const e = engine()
    return e.box(['Expand', e.parse(latex)]).evaluate().latex
  } catch {
    return null
  }
}

/** A piece in the library's simplest form, as LaTeX ("\frac{3}{6}" gives "\frac{1}{2}"), or null. Same use as expanded(). */
export function simplified(latex: string): string | null {
  try {
    return engine().parse(latex).simplify().latex
  } catch {
    return null
  }
}

/** A whole number or a fraction as LaTeX. */
export const fraction = (n: number, d = 1): string => (d === 1 ? String(n) : `${n < 0 ? '-' : ''}\\frac{${Math.abs(n)}}{${d}}`)
