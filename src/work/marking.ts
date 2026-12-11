// The marking rule of "Build an answer from tiles": do two pieces of maths mean the same?
//
// "The same" here means: equal for every value of their letters. The rule has three outcomes, and
// the third is as real as the other two.
//
//   same        Both sides were worked out exactly at fixed points and agreed at every one, and
//               the maths library's identity test then answered true.
//   different   A point was found where the two sides have different values, or where one side
//               has a value and the other has none. That point is kept: it is the proof, and it is
//               what the learner is shown.
//   undecided   Neither of the above. The sides agree wherever both have a value, but the library
//               could not show that they always do. This is never counted as wrong, and never as
//               right.
//
// Which comparison is used, by name (see core/maths.ts):
//   - Between two plain numbers: the library's comparison by value. It decides those.
//   - Between two pieces with letters: never the comparison by value (it answers "not known" for
//     2(x+1) and 2x+2), and never a comparison of form (2x+2 and 2+2x differ in form). A wrong
//     verdict comes only from exact values at a point; a right verdict needs the identity test.
//
// Points where a side has no value are not dropped in silence. The library alone calls x/x and 1
// the same; here they are "same" with the hole at x = 0 written beside the verdict.
//
// The written list of pairs that must count as equal, must not, and cannot be decided is
// components/test/marking-pairs.ts, and it runs as a test.
import { howTheyCompare, fraction, provedSame, valueAt } from './maths.js'
import type { Maths, Value } from './maths.js'
import type { Point } from '../parts/build-from-tiles/declaration.js'

export interface Witness {
  /** The point, letter by letter. Empty when the pieces hold no letter. */
  at: Point
  /** Each side's value there as maths, or null where it has none. */
  left: string | null
  right: string | null
}

export interface Hole {
  at: Point
  /** The side that has no value there. The other side has one. */
  side: 'left' | 'right'
}

export type Same =
  | { outcome: 'same'; /** Points found where only one side has a value. */ holes: Hole[] }
  | { outcome: 'different'; witness: Witness }
  | { outcome: 'undecided'; why: string }

/** Awkward fractions: a coincidence at one of these is very unlikely, and the arithmetic stays exact. */
const AWKWARD: readonly (readonly [number, number])[] = [[2, 3], [-3, 5], [7, 4], [-5, 2], [11, 7], [-13, 9], [17, 5], [-19, 11], [23, 8], [29, 13], [-31, 6], [37, 10]]
const POINTS = 6
/** Whole numbers, where a side most often has no value. */
const WHOLE = [0, 1, -1, 2, -2, 3, -3]
/** Small whole numbers a learner can check in their head, tried first when a difference is shown. */
const FRIENDLY = [1, 2, 0, 3, -1, 5, 10, -2]
export const MOST_LETTERS = 3

const awkward = (letters: readonly string[], k: number): Point =>
  Object.fromEntries(letters.map((letter, j) => {
    const [n, d] = AWKWARD[(k + 4 * j) % AWKWARD.length]!
    return [letter, fraction(n, d)]
  }))

const friendly = (letters: readonly string[], k: number): Point =>
  Object.fromEntries(letters.map((letter, j) => [letter, String(FRIENDLY[(k + j) % FRIENDLY.length])]))

type Seen = 'equal' | 'differ' | 'close' | 'left-only' | 'right-only' | 'neither'

function look(left: Maths, right: Maths, at: Point): { seen: Seen; a: Value; b: Value } {
  const a = valueAt(left, at)
  const b = valueAt(right, at)
  if (a.real && b.real) return { seen: howTheyCompare(a, b), a, b }
  return { seen: a.real ? 'left-only' : b.real ? 'right-only' : 'neither', a, b }
}

const says = (v: Value) => (v.real ? v.says : null)

/** The friendliest point at which the two sides can be seen to differ, starting from one that is known. */
function witness(left: Maths, right: Maths, letters: readonly string[], known: { at: Point; a: Value; b: Value }): Witness {
  if (letters.length) {
    for (let k = 0; k < FRIENDLY.length; k++) {
      const at = friendly(letters, k)
      const { seen, a, b } = look(left, right, at)
      if (seen === 'differ') return { at, left: says(a), right: says(b) }
    }
  }
  return { at: known.at, left: says(known.a), right: says(known.b) }
}

/** Do the two pieces mean the same? See the top of this file for what each outcome rests on. */
export function sameForEveryValue(left: Maths, right: Maths): Same {
  const letters = [...new Set([...left.letters, ...right.letters])].sort()
  if (letters.length > MOST_LETTERS) return { outcome: 'undecided', why: `There are ${letters.length} different letters, and this rule works with at most ${MOST_LETTERS}.` }

  if (!letters.length) {
    const { seen, a, b } = look(left, right, {})
    if (seen === 'equal') return { outcome: 'same', holes: [] }
    if (seen === 'close') return { outcome: 'undecided', why: 'The two values are too close to tell apart with certainty.' }
    // Two numbers that differ, or a side with no value: not the same.
    return { outcome: 'different', witness: { at: {}, left: says(a), right: says(b) } }
  }

  // Whole numbers first, one letter at a time with the others held at an awkward fraction: that is
  // where a side most often has no value, and a hole found there is the one worth saying.
  const tried: Point[] = []
  const base = awkward(letters, 0)
  for (const letter of letters) for (const whole of WHOLE) tried.push({ ...base, [letter]: String(whole) })
  for (let k = 0; k < POINTS; k++) tried.push(awkward(letters, k))

  let agree = 0
  let close = 0
  // Points where only one side has a value. Those at a whole number are listed first: they are the ones worth saying.
  const holes: Hole[] = []
  let firstHole: { at: Point; a: Value; b: Value } | null = null
  for (const at of tried) {
    const { seen, a, b } = look(left, right, at)
    if (seen === 'differ') return { outcome: 'different', witness: witness(left, right, letters, { at, a, b }) }
    if (seen === 'equal') agree++
    else if (seen === 'close') close++
    else if (seen !== 'neither') {
      holes.push({ at, side: seen === 'left-only' ? 'right' : 'left' })
      firstHole ??= { at, a, b }
    }
  }

  if (agree === 0) {
    // Nowhere do both sides have a value. If one side has values and the other never does, that is a difference.
    if (firstHole) return { outcome: 'different', witness: { at: firstHole.at, left: says(firstHole.a), right: says(firstHole.b) } }
    return { outcome: 'undecided', why: 'Neither side has a value at any point that was tried.' }
  }
  if (close > 0) return { outcome: 'undecided', why: 'At some points the two values are too close to tell apart with certainty.' }
  if (agree < 3) return { outcome: 'undecided', why: `Both sides have a value at only ${agree} of the ${tried.length} points tried, which is too few to go on.` }

  if (provedSame(left, right) === true) return { outcome: 'same', holes }
  return { outcome: 'undecided', why: `The two sides agree at all ${agree} points where both have a value, but that is not a proof that they always agree, and none was found.` }
}
