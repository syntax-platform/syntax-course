// The marking rule of "Type an answer on a keypad", run on the learner's page with no maths library.
//
// It has the same three outcomes as the tiles rule (build-from-tiles/marking.ts), and the same
// standard for each:
//
//   same        Proved. Both pieces are fractions of polynomials in their letters (roots and powers
//               of plain numbers allowed), so their difference has a top whose degree in each
//               letter can be bounded from the way the pieces are written. The two are worked out
//               exactly on a grid with one more value than that bound for each letter; agreeing at
//               every point of such a grid proves the top is zero, so they agree wherever both have
//               a value. (A polynomial of degree d in one letter with more than d roots is zero; the
//               grid carries that to several letters.)
//   different   A point was found where the two have different values, or where one has a value
//               and the other has none. The point is kept and shown to the learner.
//   undecided   Neither: they agree wherever they were worked out, and no proof applies (a letter
//               under a root, a letter in a power, or a grid too large). Never right, never wrong.
//
// Exact arithmetic is in exact.ts. Where a value cannot be held exactly, decimals are used, and a
// decimal can only ever show a difference (a gap far beyond rounding), never prove "the same".
import { add, asRatio, equal, exactOf, inv, isNought, mul, neg, NotExact, pow, ratio, ratioOfDecimal, sqrt, sub, decimalOfExact } from './exact.js'
import type { Exact, Ratio } from './exact.js'
import { DIVIDE, TIMES, isBox, isLetter } from './entry.js'
import type { Item, Row } from './entry.js'

// ---- Reading an entry as maths ---------------------------------------------------------------

export type Node =
  | { t: 'num'; text: string; value: Ratio }
  | { t: 'letter'; name: string }
  | { t: 'add' | 'sub'; a: Node; b: Node }
  | { t: 'neg' | 'plus'; a: Node }
  /** how: "sign" for × or ÷ typed, "side" for two things written side by side, "box" for a fraction box. */
  | { t: 'mul'; a: Node; b: Node; how: 'sign' | 'side' }
  | { t: 'div'; a: Node; b: Node; how: 'sign' | 'box' }
  | { t: 'pow'; a: Node; b: Node }
  | { t: 'root'; a: Node }
  | { t: 'group'; a: Node }

/** Why an entry does not read as one piece of maths. Each comes with the sentence a learner reads. */
export type Trouble =
  | 'empty'
  | 'blank-part' //            a fraction, power or root with nothing in one of its places
  | 'sign-alone' //            a sign with nothing on one side
  | 'brackets' //              brackets that do not pair
  | 'empty-brackets'
  | 'point' //                 a point with no digit after it, or two points in one number
  | 'number-after-value' //    "x2": a number straight after a letter, a bracket or a box
  | 'whole-before-fraction' // "2 1/2": reads as 2 times 1/2, not as two and a half
  | 'power-without-base'

export const TROUBLE_WORDS: Record<Trouble, string> = {
  empty: 'Nothing is typed yet.',
  'blank-part': 'A part is still empty: fill the dashed box, or delete it.',
  'sign-alone': 'A sign needs something on each side.',
  brackets: 'The brackets do not pair up.',
  'empty-brackets': 'There is nothing between the brackets.',
  point: 'A point needs a digit after it, and a number has at most one point.',
  'number-after-value': 'Put the number first: write 2x, not x2.',
  'whole-before-fraction': 'A whole number straight before a fraction reads as times, not as a mixed number. Write it as one fraction, or put + between them.',
  'power-without-base': 'A power needs something before it to raise.',
}

export type Read = { node: Node; trouble: null } | { node: null; trouble: Trouble }

class Stop extends Error {
  trouble: Trouble
  constructor(trouble: Trouble) {
    super(trouble)
    this.trouble = trouble
  }
}

/** Read an entry as maths. Never throws: what does not read comes back as a trouble. */
export function readEntry(row: Row): Read {
  try {
    if (!row.length) return { node: null, trouble: 'empty' }
    return { node: readRow(row), trouble: null }
  } catch (e) {
    if (e instanceof Stop) return { node: null, trouble: e.trouble }
    throw e
  }
}

type Token =
  | { k: 'num'; text: string }
  | { k: 'letter'; name: string }
  | { k: 'sign'; c: string }
  | { k: 'open' }
  | { k: 'close' }
  | { k: 'fraction'; top: Row; bottom: Row }
  | { k: 'power'; raised: Row }
  | { k: 'root'; inside: Row }

function tokens(row: Row): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < row.length) {
    const item: Item = row[i]!
    if (isBox(item)) {
      if (item.rows.some(r => r.length === 0)) throw new Stop('blank-part')
      if (item.box === 'fraction') out.push({ k: 'fraction', top: item.rows[0]!, bottom: item.rows[1]! })
      else if (item.box === 'power') out.push({ k: 'power', raised: item.rows[0]! })
      else out.push({ k: 'root', inside: item.rows[0]! })
      i++
      continue
    }
    if (/[0-9.]/.test(item)) {
      let text = ''
      while (i < row.length && typeof row[i] === 'string' && /[0-9.]/.test(row[i] as string)) text += row[i++]
      if ((text.match(/\./g) ?? []).length > 1 || text.endsWith('.')) throw new Stop('point')
      out.push({ k: 'num', text })
      continue
    }
    if (isLetter(item)) out.push({ k: 'letter', name: item })
    else if (item === '(') out.push({ k: 'open' })
    else if (item === ')') out.push({ k: 'close' })
    else out.push({ k: 'sign', c: item })
    i++
  }
  return out
}

function readRow(row: Row): Node {
  const list = tokens(row)
  let at = 0
  const peek = () => list[at]
  const isSign = (c: string) => { const t = peek(); return t?.k === 'sign' && t.c === c }

  // sum := term (("+" | "-") term)*
  function sum(): Node {
    let node = term()
    while (isSign('+') || isSign('-')) {
      const c = (list[at++] as { c: string }).c
      if (!peek() || peek()!.k === 'close') throw new Stop('sign-alone')
      node = { t: c === '+' ? 'add' : 'sub', a: node, b: term() }
    }
    return node
  }
  // term := signed ((× | ÷) signed | side-by-side factor)*
  function term(): Node {
    let node = signed()
    while (true) {
      const t = peek()
      if (t?.k === 'sign' && (t.c === TIMES || t.c === DIVIDE)) {
        at++
        if (!peek() || peek()!.k === 'close') throw new Stop('sign-alone')
        const b = signed()
        node = t.c === TIMES ? { t: 'mul', a: node, b, how: 'sign' } : { t: 'div', a: node, b, how: 'sign' }
        continue
      }
      if (t && (t.k === 'num' || t.k === 'letter' || t.k === 'open' || t.k === 'fraction' || t.k === 'root')) {
        // Written side by side: a product. A number may lead, never follow.
        const before = list[at - 1]!
        if (t.k === 'num') throw new Stop('number-after-value')
        if (t.k === 'fraction' && before.k === 'num') throw new Stop('whole-before-fraction')
        node = { t: 'mul', a: node, b: powered(), how: 'side' }
        continue
      }
      if (t?.k === 'power') throw new Stop('power-without-base')
      return node
    }
  }
  // signed := ("-" | "+") signed | powered
  function signed(): Node {
    if (isSign('-') || isSign('+')) {
      const c = (list[at++] as { c: string }).c
      if (!peek() || peek()!.k === 'close' || peek()!.k === 'sign') throw new Stop('sign-alone')
      const a = signed()
      return c === '-' ? { t: 'neg', a } : { t: 'plus', a }
    }
    return powered()
  }
  // powered := primary power*
  function powered(): Node {
    let node = primary()
    while (peek()?.k === 'power') {
      const p = list[at++] as { raised: Row }
      node = { t: 'pow', a: node, b: readRow(p.raised) }
    }
    return node
  }
  function primary(): Node {
    const t = list[at++]
    if (!t) throw new Stop('sign-alone')
    switch (t.k) {
      case 'num': return { t: 'num', text: t.text, value: ratioOfDecimal(t.text) }
      case 'letter': return { t: 'letter', name: t.name }
      case 'fraction': return { t: 'div', a: readRow(t.top), b: readRow(t.bottom), how: 'box' }
      case 'root': return { t: 'root', a: readRow(t.inside) }
      case 'open': {
        if (peek()?.k === 'close') throw new Stop('empty-brackets')
        const inner = sum()
        if (peek()?.k !== 'close') throw new Stop('brackets')
        at++
        return { t: 'group', a: inner }
      }
      case 'close': throw new Stop('brackets')
      case 'power': throw new Stop('power-without-base')
      case 'sign': throw new Stop('sign-alone')
    }
  }
  const node = sum()
  if (at < list.length) throw new Stop(list[at]!.k === 'close' ? 'brackets' : 'sign-alone')
  return node
}

/** The letters in a piece, sorted. */
export function lettersOf(node: Node, out = new Set<string>()): string[] {
  if (node.t === 'letter') out.add(node.name)
  else if ('a' in node) {
    lettersOf(node.a, out)
    if ('b' in node) lettersOf(node.b, out)
  }
  return [...out].sort()
}

// ---- Working a piece out at a point ----------------------------------------------------------

/** A value for each letter. */
export type Point = Record<string, Ratio>

export type Value =
  | { is: 'exact'; v: Exact }
  | { is: 'decimal'; n: number }
  /** No real value here: a division by zero, a root of a negative. */
  | { is: 'none' }

const NONE: Value = { is: 'none' }
const MOST_POWER = 64

const decimalOf = (v: Value) => (v.is === 'exact' ? decimalOfExact(v.v) : v.is === 'decimal' ? v.n : NaN)
const asDecimal = (n: number): Value => (Number.isFinite(n) ? { is: 'decimal', n } : NONE)

/** The value of a piece at a point: exact where it can be, in decimals where it cannot. */
export function valueAt(node: Node, at: Point): Value {
  switch (node.t) {
    case 'num': return { is: 'exact', v: exactOf(node.value) }
    case 'letter': {
      const r = at[node.name]
      return r ? { is: 'exact', v: exactOf(r) } : NONE
    }
    case 'group': case 'plus': return valueAt(node.a, at)
    case 'neg': {
      const a = valueAt(node.a, at)
      return a.is === 'exact' ? { is: 'exact', v: neg(a.v) } : a.is === 'decimal' ? { is: 'decimal', n: -a.n } : NONE
    }
    case 'root': {
      const a = valueAt(node.a, at)
      if (a.is === 'none') return NONE
      if (a.is === 'exact') {
        try {
          const r = sqrt(a.v)
          return r ? { is: 'exact', v: r } : NONE
        } catch (e) {
          if (!(e instanceof NotExact)) throw e
        }
      }
      const n = decimalOf(a)
      return n < 0 ? NONE : asDecimal(Math.sqrt(n))
    }
    case 'pow': return power(valueAt(node.a, at), valueAt(node.b, at))
    default: {
      const a = valueAt(node.a, at)
      const b = valueAt(node.b, at)
      if (a.is === 'none' || b.is === 'none') return NONE
      if (a.is === 'exact' && b.is === 'exact') {
        try {
          if (node.t === 'add') return { is: 'exact', v: add(a.v, b.v) }
          if (node.t === 'sub') return { is: 'exact', v: sub(a.v, b.v) }
          if (node.t === 'mul') return { is: 'exact', v: mul(a.v, b.v) }
          const over = inv(b.v)
          return over ? { is: 'exact', v: mul(a.v, over) } : NONE
        } catch (e) {
          if (!(e instanceof NotExact)) throw e
        }
      }
      const x = decimalOf(a)
      const y = decimalOf(b)
      if (node.t === 'div' && y === 0) return NONE
      return asDecimal(node.t === 'add' ? x + y : node.t === 'sub' ? x - y : node.t === 'mul' ? x * y : x / y)
    }
  }
}

function power(a: Value, b: Value): Value {
  if (a.is === 'none' || b.is === 'none') return NONE
  const k = b.is === 'exact' ? asRatio(b.v) : null
  if (a.is === 'exact' && k) {
    try {
      // A whole power, or a half power of a plain fraction: exact.
      if (k.d === 1n && k.n >= -MOST_POWER && k.n <= MOST_POWER) {
        const r = pow(a.v, Number(k.n))
        return r ? { is: 'exact', v: r } : NONE
      }
      if (k.d === 2n && k.n >= -MOST_POWER && k.n <= MOST_POWER) {
        const root = sqrt(a.v)
        if (!root) return NONE
        const r = pow(root, Number(k.n))
        return r ? { is: 'exact', v: r } : NONE
      }
    } catch (e) {
      if (!(e instanceof NotExact)) throw e
    }
  }
  const x = decimalOf(a)
  const y = decimalOf(b)
  if (x === 0 && y <= 0) return NONE
  if (x < 0 && !Number.isInteger(y)) {
    // A negative number to a fraction power has a real value only when the fraction's bottom is odd.
    if (!k || k.d % 2n === 0n) return NONE
    return asDecimal((k.n % 2n === 0n ? 1 : -1) * Math.pow(-x, y))
  }
  return asDecimal(Math.pow(x, y))
}

// ---- How big a proof each piece needs --------------------------------------------------------

/** For each letter, a bound on the degree of the top and of the bottom of the piece written as one fraction. */
type Degrees = Map<string, { top: number; bottom: number }>

/**
 * The bounds, or null when the piece is not a fraction of polynomials in its letters: a letter
 * under a root, a letter in a power, or a power that is not a whole number on a letter.
 */
export function degrees(node: Node): Degrees | null {
  const get = (d: Degrees, v: string) => d.get(v) ?? { top: 0, bottom: 0 }
  const each = (a: Degrees, b: Degrees, f: (x: { top: number; bottom: number }, y: { top: number; bottom: number }) => { top: number; bottom: number }): Degrees => {
    const out: Degrees = new Map()
    for (const v of new Set([...a.keys(), ...b.keys()])) out.set(v, f(get(a, v), get(b, v)))
    return out
  }
  switch (node.t) {
    case 'num': return new Map()
    case 'letter': return new Map([[node.name, { top: 1, bottom: 0 }]])
    case 'group': case 'neg': case 'plus': return degrees(node.a)
    case 'root': return lettersOf(node.a).length ? null : new Map()
    case 'pow': {
      if (lettersOf(node.b).length) return null
      const a = degrees(node.a)
      if (!a) return null
      if (!a.size) return a
      const k = valueAt(node.b, {})
      const r = k.is === 'exact' ? asRatio(k.v) : null
      if (!r || r.d !== 1n || r.n > BigInt(MOST_POWER) || r.n < -BigInt(MOST_POWER)) return null
      const n = Number(r.n)
      const out: Degrees = new Map()
      for (const [v, d] of a) out.set(v, n >= 0 ? { top: d.top * n, bottom: d.bottom * n } : { top: d.bottom * -n, bottom: d.top * -n })
      return out
    }
    default: {
      const a = degrees(node.a)
      const b = degrees(node.b)
      if (!a || !b) return null
      if (node.t === 'mul') return each(a, b, (x, y) => ({ top: x.top + y.top, bottom: x.bottom + y.bottom }))
      if (node.t === 'div') return each(a, b, (x, y) => ({ top: x.top + y.bottom, bottom: x.bottom + y.top }))
      return each(a, b, (x, y) => ({ top: Math.max(x.top + y.bottom, y.top + x.bottom), bottom: x.bottom + y.bottom }))
    }
  }
}

// ---- Do the two mean the same? ---------------------------------------------------------------

export interface Witness {
  /** The point, letter by letter. Empty when there are no letters. */
  at: Point
  /** Each side's value there, or null where it has none. */
  mine: Value
  theirs: Value
}
export interface Hole { at: Point; /** Which side has no value there. */ side: 'mine' | 'theirs' }

export type Same =
  | { outcome: 'same'; holes: Hole[] }
  | { outcome: 'different'; witness: Witness }
  | { outcome: 'undecided'; why: string }

/** Awkward fractions, where a coincidence is unlikely and the arithmetic stays exact. */
const AWKWARD: readonly (readonly [number, number])[] = [[2, 3], [-3, 5], [7, 4], [-5, 2], [11, 7], [-13, 9], [17, 5], [-19, 11], [23, 8], [29, 13], [-31, 6], [37, 10], [41, 9], [-43, 7], [47, 12], [53, 15]]
/** Small whole numbers a learner can work out in their head: tried first, so a difference is shown at one of them. */
const FRIENDLY = [1, 2, 3, 0, -1, 5, 10, -2]
const WHOLE = [0, 1, -1, 2, -2, 3, -3]
export const MOST_LETTERS = 3
/** The most points a proof may need. */
const MOST_GRID = 729
/** The most values one letter may need. Above it the numbers grow so long that the page would stall for seconds (degree 700 took 9 s). */
const MOST_PER_LETTER = 128
const OFFSETS = 4

const awkward = (k: number): Ratio => { const [n, d] = AWKWARD[k % AWKWARD.length]!; return ratio(BigInt(n), BigInt(d)) }
/**
 * The k-th grid value, all of them different for k = 0, 1, 2, ... however many a letter needs. The first
 * 16 are the awkward fractions; each further round of 16 is the same fractions moved up by 20. Every
 * awkward fraction lies between -8 and 8, so two values from different rounds are at least 4 apart.
 * (Before this, the grid took awkward(k) itself, which repeats after 16: a letter that needed more
 * values was "proved" on a grid that held only 16, and a degree-24 difference came back the same.)
 */
const gridValue = (k: number): Ratio => {
  const [n, d] = AWKWARD[k % AWKWARD.length]!
  const round = BigInt(Math.floor(k / AWKWARD.length))
  return ratio(BigInt(n) + 20n * round * BigInt(d), BigInt(d))
}

type Seen = 'equal' | 'differ' | 'unsure' | 'mine-only' | 'theirs-only' | 'neither'

function compare(a: Value, b: Value): Seen {
  if (a.is === 'none' || b.is === 'none') return a.is === 'none' && b.is === 'none' ? 'neither' : a.is === 'none' ? 'theirs-only' : 'mine-only'
  if (a.is === 'exact' && b.is === 'exact') return equal(a.v, b.v) ? 'equal' : 'differ'
  const x = decimalOf(a)
  const y = decimalOf(b)
  // Far beyond what rounding could make: a difference. Anything nearer decides nothing.
  return Math.abs(x - y) > 1e-6 * Math.max(1, Math.abs(x), Math.abs(y)) ? 'differ' : 'unsure'
}

const look = (mine: Node, theirs: Node, at: Point) => {
  const a = valueAt(mine, at)
  const b = valueAt(theirs, at)
  return { seen: compare(a, b), a, b }
}

/** Do the learner's piece and the answer mean the same? See the top of this file. */
export function sameForEveryValue(mine: Node, theirs: Node): Same {
  const letters = [...new Set([...lettersOf(mine), ...lettersOf(theirs)])].sort()
  // Written exactly alike: the same, whatever the letters, with any holes they share.
  const written = (n: Node) => JSON.stringify(n, (_k, v) => (typeof v === 'bigint' ? String(v) : v))
  if (written(mine) === written(theirs)) return { outcome: 'same', holes: [] }
  if (letters.length > MOST_LETTERS) return { outcome: 'undecided', why: `There are ${letters.length} different letters, and this rule works with at most ${MOST_LETTERS}.` }

  const pointOf = (values: Ratio[]): Point => Object.fromEntries(letters.map((v, j) => [v, values[j]!]))
  const differ = (at: Point, a: Value, b: Value): Same => ({ outcome: 'different', witness: friendlyWitness(mine, theirs, letters) ?? { at, mine: a, theirs: b } })

  // 1. Friendly points, then awkward ones: any clear difference decides at once.
  const tries: Point[] = []
  for (let k = 0; k < FRIENDLY.length; k++) tries.push(pointOf(letters.map((_, j) => ratio(BigInt(FRIENDLY[(k + j) % FRIENDLY.length]!)))))
  for (let k = 0; k < 8; k++) tries.push(pointOf(letters.map((_, j) => awkward(k + 5 * j))))
  if (!letters.length) tries.splice(1)
  let agreeing = 0
  for (const at of tries) {
    const { seen, a, b } = look(mine, theirs, at)
    // A point where only one side has a value decides nothing yet: it may be a hole, as in x/x and 1.
    if (seen === 'differ') return differ(at, a, b)
    if (seen === 'equal') agreeing++
  }

  // 2. The proof, where it applies.
  const dm = degrees(mine)
  const dt = degrees(theirs)
  if (dm && dt) {
    const need = letters.map(v => {
      const m = dm.get(v) ?? { top: 0, bottom: 0 }
      const t = dt.get(v) ?? { top: 0, bottom: 0 }
      return Math.max(m.top + t.bottom, t.top + m.bottom) + 1
    })
    const most = Math.max(0, ...need)
    if (most > MOST_PER_LETTER) return { outcome: 'undecided', why: `Proving these the same would take ${most.toLocaleString('en')} values of one letter, more than this rule works out.` }
    const total = need.reduce((x, y) => x * y, 1)
    if (total > MOST_GRID) return { outcome: 'undecided', why: `Proving these the same would take ${total.toLocaleString('en')} points, more than this rule works out.` }
    let sawBoth = false
    for (let offset = 0; offset < OFFSETS; offset++) {
      const result = onGrid(mine, theirs, letters, need, offset)
      if (result.outcome === 'different') return differ(result.at, result.a, result.b)
      if (result.outcome === 'proved') return { outcome: 'same', holes: holes(mine, theirs, letters) }
      if (result.outcome === 'not-exact') break
      sawBoth ||= result.outcome === 'gap'
    }
    if (!sawBoth && agreeing === 0) return { outcome: 'undecided', why: 'Neither has a value at any point that was tried.' }
  }

  // 3. No proof: look harder for a difference, then say plainly that it cannot be judged.
  for (let k = 0; k < 24; k++) {
    const at = pointOf(letters.map((_, j) => awkward(3 * k + 7 * j + 1)))
    const { seen, a, b } = look(mine, theirs, at)
    if (seen === 'differ') return differ(at, a, b)
  }
  if (agreeing === 0) {
    // Nowhere do both have a value. If one has values and the other never does, that is a difference.
    for (const at of tries) {
      const { seen, a, b } = look(mine, theirs, at)
      if (seen === 'mine-only' || seen === 'theirs-only') return differ(at, a, b)
    }
    return { outcome: 'undecided', why: 'Neither has a value at any point that was tried.' }
  }
  return { outcome: 'undecided', why: 'Your answer agrees with the answer at every point that was worked out, but that is not a proof that it always does, and none was found.' }
}

type Grid = { outcome: 'proved' } | { outcome: 'different'; at: Point; a: Value; b: Value } | { outcome: 'gap' } | { outcome: 'not-exact' }

/** Work both out at every point of the grid. A point where either has no value spoils this grid. */
function onGrid(mine: Node, theirs: Node, letters: string[], need: number[], offset: number): Grid {
  const values = need.map((n, j) => Array.from({ length: n }, (_, k) => gridValue(k + offset * 5 + j * 3)))
  // The values for one letter must all differ, or agreeing on the grid proves nothing. They are n
  // consecutive indices into gridValue, which never repeats a value.
  const at: Ratio[] = letters.map(() => ratio(0n))
  let gap = false
  let exact = true
  let found: Grid | null = null
  const walk = (j: number) => {
    if (found || gap || !exact) return
    if (j === letters.length) {
      const point = Object.fromEntries(letters.map((v, k) => [v, at[k]!]))
      const { seen, a, b } = look(mine, theirs, point)
      if (seen === 'differ') found = { outcome: 'different', at: point, a, b }
      else if (seen === 'unsure') exact = false
      else if (seen !== 'equal') gap = true
      return
    }
    for (const v of values[j]!) {
      at[j] = v
      walk(j + 1)
    }
  }
  walk(0)
  if (found) return found
  if (!exact) return { outcome: 'not-exact' }
  if (gap) return { outcome: 'gap' }
  return { outcome: 'proved' }
}

/** A difference shown at small whole numbers, when there is one. */
function friendlyWitness(mine: Node, theirs: Node, letters: string[]): Witness | null {
  if (!letters.length) return null
  for (let k = 0; k < FRIENDLY.length; k++) {
    const at = Object.fromEntries(letters.map((v, j) => [v, ratio(BigInt(FRIENDLY[(k + j) % FRIENDLY.length]!))]))
    const { seen, a, b } = look(mine, theirs, at)
    if (seen === 'differ') return { at, mine: a, theirs: b }
  }
  return null
}

/** Whole-number points where only one side has a value: said beside a right answer, never dropped. */
function holes(mine: Node, theirs: Node, letters: string[]): Hole[] {
  const out: Hole[] = []
  for (const [j, v] of letters.entries()) {
    for (const w of WHOLE) {
      const at = Object.fromEntries(letters.map((u, k) => [u, k === j ? ratio(BigInt(w)) : awkward(k + 1)]))
      const { seen } = look(mine, theirs, at)
      if (seen === 'mine-only') out.push({ at: { [v]: ratio(BigInt(w)) }, side: 'theirs' })
      if (seen === 'theirs-only') out.push({ at: { [v]: ratio(BigInt(w)) }, side: 'mine' })
    }
  }
  return out
}

// ---- Forms -----------------------------------------------------------------------------------

/** How the answer must be written, on top of meaning the same. */
export type Form = 'any' | 'number' | 'fraction' | 'decimal' | 'expanded'

const bare = (n: Node): Node => (n.t === 'group' || n.t === 'plus' ? bare(n.a) : n)
const isWhole = (n: Node) => n.t === 'num' && !n.text.includes('.')

/** A plain number: a whole number or decimal, or a fraction box of two whole numbers, with a minus in front if it is below zero. */
function plainNumber(n: Node): boolean {
  const x = n.t === 'neg' ? n.a : n
  return x.t === 'num' || (x.t === 'div' && x.how === 'box' && isWhole(x.a) && isWhole(x.b))
}

/** Whether a piece is written in the form asked for. Null when it is; otherwise what is missing, as a sentence. */
export function formTrouble(form: Form, n: Node): string | null {
  switch (form) {
    case 'any': return null
    case 'number': return plainNumber(n) ? null : 'It is equal to the answer, but the question asks for one number, worked out.'
    case 'decimal': return (n.t === 'neg' ? n.a : n).t === 'num' ? null : 'It is equal to the answer, but the question asks for it as a decimal.'
    case 'fraction': {
      const x = n.t === 'neg' ? n.a : n
      if (x.t === 'num' && isWhole(x)) return null
      if (x.t === 'div' && x.how === 'box' && isWhole(x.a) && isWhole(x.b)) {
        const top = (x.a as { value: Ratio }).value.n
        const bottom = (x.b as { value: Ratio }).value.n
        if (bottom > 1n && ratio(top, bottom).d === bottom) return null
        return 'It is equal to the answer, but the fraction is not in its lowest terms.'
      }
      return 'It is equal to the answer, but the question asks for a fraction in its lowest terms.'
    }
    case 'expanded': {
      const terms: Node[] = []
      const split = (x: Node) => { if (x.t === 'add' || x.t === 'sub') { split(x.a); split(x.b) } else terms.push(x) }
      split(n)
      const kinds = terms.map(monomial)
      if (kinds.some(k => k === null)) return 'It is equal to the answer, but the question asks for it multiplied out, with no brackets.'
      if (new Set(kinds).size < kinds.length) return 'It is equal to the answer, but some terms are alike: collect them into one.'
      return null
    }
  }
}

/**
 * A term of a multiplied-out piece: a number times letters, each letter with a whole power, perhaps
 * over a whole number. Its kind ("x^2y") says which terms are alike; null when it is not one.
 */
function monomial(term: Node): string | null {
  const powers = new Map<string, number>()
  const walk = (x: Node, sign: number): boolean => {
    x = x.t === 'neg' || x.t === 'plus' ? x.a : x
    if (x.t === 'num') return true
    if (x.t === 'letter') { powers.set(x.name, (powers.get(x.name) ?? 0) + sign); return true }
    if (x.t === 'mul') return walk(x.a, sign) && walk(x.b, sign)
    if (x.t === 'div') return walk(x.a, sign) && bare(x.b).t === 'num'
    if (x.t === 'pow' && x.a.t === 'letter' && bare(x.b).t === 'num') {
      const k = (bare(x.b) as { value: Ratio }).value
      if (k.d !== 1n || k.n < 1n) return false
      powers.set(x.a.name, (powers.get(x.a.name) ?? 0) + sign * Number(k.n))
      return true
    }
    if (x.t === 'root' && !lettersOf(x).length) return true
    return false
  }
  if (!walk(term, 1)) return null
  return [...powers].filter(([, k]) => k).sort().map(([v, k]) => `${v}^${k}`).join('')
}

export const valueLatexOf = (v: Value): string | null => {
  if (v.is === 'none') return null
  if (v.is === 'decimal') return String(Number(v.n.toPrecision(6)))
  const r = asRatio(v.v)
  return r ? (r.d === 1n ? String(r.n) : `${r.n < 0n ? '-' : ''}\\frac{${r.n < 0n ? -r.n : r.n}}{${r.d}}`) : String(Number(decimalOfExact(v.v).toPrecision(6)))
}

/** For a no-letter question: whether the learner's value is above or below the answer. */
export function aboveOrBelow(mine: Value, theirs: Value): 'above' | 'below' | null {
  if (mine.is === 'none' || theirs.is === 'none') return null
  if (mine.is === 'exact' && theirs.is === 'exact') {
    const d = sub(mine.v, theirs.v)
    if (isNought(d)) return null
    return decimalOfExact(d) > 0 ? 'above' : 'below'
  }
  const d = decimalOf(mine) - decimalOf(theirs)
  return d > 0 ? 'above' : d < 0 ? 'below' : null
}
