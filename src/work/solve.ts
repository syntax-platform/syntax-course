// Works out a tiles question. The author never types an answer: the line and the tiles are what is
// given, and every way of placing the tiles is tried against the marking rule (marking.ts). What
// comes out is a table: every placing that reads as maths, marked right or wrong, each wrong one
// with a value at which the two sides differ.
//
// This file needs the maths library. The kind's declaration does not: it is handed this solver
// where questions are checked (authoring.ts) and reads the finished table everywhere else.
import { readMaths, troubleWith } from './maths.js'
import type { Maths, Trouble } from './maths.js'
import { MOST_PLACINGS, MOST_WORKED, assemble, isSign, keyOf, shapeOf } from '../parts/build-from-tiles/declaration.js'
import type { Marked, Shape, Solved, Solver } from '../parts/build-from-tiles/declaration.js'
import { sameForEveryValue } from './marking.js'

/** Signs that need a value on both sides. A minus or a plus may also stand in front of one. */
const NEEDS_BOTH = new Set(['\\times', '\\div'])
const OPERATOR = new Set(['+', '-', '\\times', '\\div'])

/** The two sides of a filled line as text: what was built, and what it must equal. */
export function sidesAsText(shape: Shape, fill: readonly (string | null)[]): [string, string] {
  const line = assemble(shape, fill)
  if (shape.equalTo !== null) return [line, shape.equalTo]
  const at = line.indexOf('=')
  return [line.slice(0, at).trim(), line.slice(at + 1).trim()]
}

export type Sides = { left: Maths; right: Maths; trouble: null } | { left: null; right: null; trouble: Trouble }

/** The two sides of a filled line, read as maths, or why they do not read. */
export function sidesOf(shape: Shape, fill: readonly (string | null)[], keep = true): Sides {
  const [l, r] = sidesAsText(shape, fill)
  // A side with no tile in it is read once and kept, whoever asks.
  const left = readMaths(l, keep || !l.includes('{'))
  const right = left ? readMaths(r, keep || !r.includes('{')) : null
  if (left && right) return { left, right, trouble: null }
  return { left: null, right: null, trouble: troubleWith(left ? r : l) ?? 'not-maths' }
}

/** What stands next to each space, as far as a quick look needs to know. */
type Beside = 'edge' | 'space' | 'open' | 'close' | 'other'

function around(shape: Shape): { before: Beside; after: Beside }[] {
  const out: { before: Beside; after: Beside }[] = []
  for (let i = 0; i < shape.spaces; i++) {
    const b = shape.fixed[i] ?? ''
    const a = shape.fixed[i + 1] ?? ''
    const before: Beside = !b ? (i === 0 ? 'edge' : 'space') : b.endsWith('=') ? 'edge' : b.endsWith('(') ? 'open' : 'other'
    const after: Beside = !a ? (i === shape.spaces - 1 ? 'edge' : 'space') : a.startsWith('=') ? 'edge' : a.startsWith(')') ? 'close' : 'other'
    out.push({ before, after })
  }
  return out
}

/** The pairs of value tiles that do not read as maths side by side, such as two numbers, as "a b". */
function cannotTouch(tiles: readonly string[]): Set<string> {
  const values = [...new Set(tiles)].filter(t => !isSign(t))
  const apart = new Set<string>()
  for (const a of values) for (const b of values) if (!readMaths(`{${a}} {${b}}`)) apart.add(`${a} ${b}`)
  return apart
}

/**
 * A quick look at a placing, with no maths library: false only when the line certainly cannot read
 * as maths (a sign with nothing beside it, brackets that do not pair, two numbers side by side).
 * It may let a bad line through, never the other way round: a test checks that against the library
 * on every placing of several questions.
 */
function couldRead(shape: Shape, beside: readonly { before: Beside; after: Beside }[], fill: readonly string[], apart: ReadonlySet<string>): boolean {
  let depth = 0
  const count = (piece: string): boolean => {
    for (const ch of piece) {
      if (ch === '=') {
        if (depth !== 0) return false
      } else if (ch === '(') depth++
      else if (ch === ')' && --depth < 0) return false
    }
    return true
  }
  for (let i = 0; i < shape.spaces; i++) {
    if (!count(shape.fixed[i] ?? '')) return false
    const tile = fill[i]!
    const { before, after } = beside[i]!
    const prev = before === 'space' ? fill[i - 1]! : null
    const next = after === 'space' ? fill[i + 1]! : null
    if (NEEDS_BOTH.has(tile)) {
      if (before === 'edge' || before === 'open') return false
      if (prev !== null && (OPERATOR.has(prev) || prev === '(')) return false
    }
    if (OPERATOR.has(tile)) {
      if (after === 'edge' || after === 'close') return false
      if (next === ')') return false
    }
    if (tile === '(') {
      depth++
      if (after === 'edge' || after === 'close' || next === ')') return false
    }
    if (tile === ')') {
      if (--depth < 0) return false
      if (before === 'edge' || before === 'open') return false
    }
    if (prev !== null && apart.has(`${prev} ${tile}`)) return false
  }
  return count(shape.fixed[shape.spaces] ?? '') && depth === 0
}

/** Every way of placing the tiles, by what the tiles say (two tiles that say the same are one). */
function* placings(tiles: readonly string[], spaces: number, anyCopies: boolean): Generator<string[]> {
  const sorts = [...new Set(tiles)]
  const left = sorts.map(text => (anyCopies ? Infinity : tiles.filter(t => t === text).length))
  const fill: string[] = []
  function* go(): Generator<string[]> {
    if (fill.length === spaces) {
      yield fill
      return
    }
    for (let i = 0; i < sorts.length; i++) {
      if (left[i]! <= 0) continue
      left[i]!--
      fill.push(sorts[i]!)
      yield* go()
      fill.pop()
      left[i]!++
    }
  }
  yield* go()
}

/** The mark of one placing: right, wrong with the value that shows it, or undecided. Null when it is not maths. */
export function markOf(shape: Shape, fill: readonly string[], keep = true): Marked | null {
  const sides = sidesOf(shape, fill, keep)
  if (!sides.left) return null
  const same = sameForEveryValue(sides.left, sides.right)
  if (same.outcome === 'same') return same.holes[0] ? { is: 'right', hole: same.holes[0] } : { is: 'right' }
  if (same.outcome === 'different') return { is: 'wrong', ...same.witness }
  return { is: 'undecided', why: same.why }
}

const solvedFor = new Map<string, Solved>()

/** Work out every placing of the tiles. The result is kept, so a question is searched once. */
export function solve(line: string, equalTo: string | null, tiles: readonly string[], anyCopies: boolean): Solved {
  const key = JSON.stringify([line, equalTo, tiles, anyCopies])
  const had = solvedFor.get(key)
  if (had) return had
  const shape = shapeOf(line, equalTo)
  const beside = around(shape)
  const apart = cannotTouch(tiles)
  const worth: string[][] = []
  let listed = 0
  let result: Solved | null = null
  for (const fill of placings(tiles, shape.spaces, anyCopies)) {
    if (++listed > MOST_PLACINGS) {
      result = { ok: false, why: 'too-many-placings', count: listed }
      break
    }
    if (!couldRead(shape, beside, fill, apart)) continue
    worth.push([...fill])
    if (worth.length > MOST_WORKED) {
      result = { ok: false, why: 'too-many-to-work-out', count: worth.length }
      break
    }
  }
  if (!result) {
    const table: Record<string, Marked> = {}
    const right: string[] = []
    for (const fill of worth) {
      const mark = markOf(shape, fill, false)
      if (!mark) continue
      const k = keyOf(tiles, fill)
      table[k] = mark
      if (mark.is === 'right') right.push(k)
    }
    result = { ok: true, worked: { table, right } }
  }
  if (solvedFor.size > 200) solvedFor.clear()
  solvedFor.set(key, result)
  return result
}

/** The solver the declaration is handed where questions are checked. */
export const solver: Solver = { trouble: troubleWith, solve }

/** For the test that checks the quick look against the library: every placing, and what each says. */
export function* quickLookAgainstLibrary(line: string, equalTo: string | null, tiles: readonly string[], anyCopies: boolean): Generator<{ fill: string[]; quick: boolean; reads: boolean }> {
  const shape = shapeOf(line, equalTo)
  const beside = around(shape)
  const apart = cannotTouch(tiles)
  for (const fill of placings(tiles, shape.spaces, anyCopies)) {
    yield { fill: [...fill], quick: couldRead(shape, beside, fill, apart), reads: sidesOf(shape, fill, false).left !== null }
  }
}
