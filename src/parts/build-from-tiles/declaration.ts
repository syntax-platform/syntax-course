// Build an answer from tiles: the declaration. Everything else about this kind is produced from
// this file: the inputs an author writes (with their rules), the state a program can read, the
// actions it can take, and how an answer is judged.
//
// The author gives a line of maths with spaces in it and a set of tiles, and no answer. When the
// question is checked, every way of placing the tiles is worked out against the marking rule
// (marking.ts, through solve.ts), and the checked question carries the result: a table of every
// placing that reads as maths, each marked right or wrong with the value that shows it. So there
// is no answer to type wrong, a question with no answer is refused before a learner meets it, and
// the maths library is needed where questions are written, not where they are answered.
import { z } from 'zod'
import type { ActionCall, ActionOffer, Kind, KindReading, Outcome, Verdict } from '../core/contract.js'
import { Figure } from '../core/figure.js'
import { markTrouble } from '../core/text.js'

type Trouble = 'empty' | 'not-maths' | 'numbers-together' | 'minus-after-value' | 'imaginary'

// ---- What a question is made of ---------------------------------------------------------------

/** The tiles that are signs, not values. They are placed as they are; a value tile is one piece. */
export const SIGNS = ['+', '-', '\\times', '\\div', '(', ')'] as const
const SIGN_SET = new Set<string>(SIGNS)
export const isSign = (tile: string): boolean => SIGN_SET.has(tile)

export const SPACE_MARK = '?'
export const MOST_SPACES = 6
export const MOST_TILES = 10
/** The most ways of placing the tiles that will be listed, and the most that will be worked out. */
export const MOST_PLACINGS = 200_000
export const MOST_WORKED = 3_000

/** A question's line, cut at its spaces. */
export interface Shape {
  /** The pieces between the spaces: one more than there are spaces. A piece may be empty. */
  fixed: string[]
  spaces: number
  /** What the built line must equal, when the line itself has no = sign. */
  equalTo: string | null
}

export function shapeOf(line: string, equalTo: string | null = null): Shape {
  const fixed = line.split(SPACE_MARK).map(piece => piece.trim())
  return { fixed, spaces: fixed.length - 1, equalTo }
}

/** The line with a tile in each space, as LaTeX. A value tile stays one piece; an empty space is a "?". */
export function assemble(shape: Shape, fill: readonly (string | null)[]): string {
  let out = shape.fixed[0] ?? ''
  for (let i = 0; i < shape.spaces; i++) {
    const tile = fill[i]
    out += ` ${tile == null ? SPACE_MARK : isSign(tile) ? tile : `{${tile}}`} ${shape.fixed[i + 1] ?? ''}`
  }
  return out.replace(/\s+/g, ' ').trim()
}

/** A placing's name in the table: which tile stands in each space, by what the tiles say. */
export function keyOf(tiles: readonly string[], fill: readonly string[]): string {
  const sorts = [...new Set(tiles)]
  return fill.map(text => sorts.indexOf(text)).join('.')
}
export function fillOfKey(tiles: readonly string[], key: string): string[] {
  const sorts = [...new Set(tiles)]
  return key.split('.').map(i => sorts[Number(i)] ?? '')
}

// ---- What working a question out gives --------------------------------------------------------

/** A value for every letter, each a number as LaTeX: { x: "2" }. Empty when there are no letters. */
export type Point = Record<string, string>

/** The mark of one placing. A wrong mark always carries a point where the two sides differ. */
export type Marked =
  | { is: 'right'; /** A point where only one side has a value: said, never dropped. */ hole?: { at: Point; side: 'left' | 'right' } }
  | { is: 'wrong'; at: Point; /** Each side's value there as maths, or null where it has none. */ left: string | null; right: string | null }
  | { is: 'undecided'; why: string }

export interface Worked {
  /** Every placing that reads as maths, by its key, with its mark. A placing not listed does not read as maths. */
  table: Record<string, Marked>
  /** The keys of the right placings, in the order they were found. */
  right: string[]
}

export type Solved =
  | { ok: true; worked: Worked }
  | { ok: false; why: 'too-many-placings' | 'too-many-to-work-out'; count: number }

/**
 * The part that works questions out. It needs the maths library, so it is not in this file: it is
 * handed in where questions are checked (authoring.ts). Where none is handed in, a raw question is
 * refused, and a question that was already checked still plays, from its table.
 */
export interface Solver {
  /** Why a piece of text does not read as maths, or null when it does. */
  trouble(text: string): Trouble | null
  solve(line: string, equalTo: string | null, tiles: readonly string[], anyCopies: boolean): Solved
}
let solver: Solver | null = null
export const setSolver = (given: Solver | null): void => { solver = given }

// ---- The inputs ------------------------------------------------------------------------------

const PURPOSE =
  'A line of maths with 1 to 6 empty spaces and a set of tiles. The learner puts a tile in each space and asks for a check. The author types no answer: every placing is worked out when the question is checked, and marked by whether the two sides mean the same.'

const RICH = 'Plain words. Put maths between $ signs ($x^2$) and code between backticks.'
const SIGN_LIST = SIGNS.join('  ')

const Mistake = z.strictObject({
  tiles: z
    .array(z.string())
    .min(1)
    .describe('A wrong placing a learner is likely to make: what the tiles in the spaces say, in order, one for every space. It must be wrong; a placing that is right is refused.'),
  say: z
    .string()
    .min(1)
    .max(240, 'say can be at most 240 characters: one or two sentences.')
    .describe(`One sentence shown when the learner checks exactly this placing, saying what went wrong without giving the answer away. ${RICH}`),
})

type Raw = {
  prompt: string
  line: string
  equalTo?: string
  tiles: string[]
  copies: 'one' | 'any'
  mistakes: { tiles: string[]; say: string }[]
  whyRight?: string
}

const count = (text: string, mark: string) => text.split(mark).length - 1

/** Whether a space stands inside braces: inside a fraction, a power or a root. */
function spaceInBraces(line: string): boolean {
  let depth = 0
  for (const ch of line) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (ch === SPACE_MARK && depth > 0) return true
  }
  return false
}

const TROUBLE: Record<Trouble, string> = {
  empty: 'there is nothing there',
  'not-maths': 'a sign needs a value on each side, and brackets must pair',
  'numbers-together': 'two numbers stand side by side with no sign between them',
  'minus-after-value': 'a negative number stands straight after another value with no sign between them',
  imaginary: 'it uses the letter i, which maths reads as the root of minus one',
}

const NOT_MATHS = 'a sign needs a value on each side, brackets must pair, and two numbers cannot stand side by side'
const shown = (fill: readonly string[]) => fill.join('  ')

function crossRules(q: Raw, ctx: z.RefinementCtx) {
  let sound = true
  const say = (path: (string | number)[], message: string) => {
    ctx.addIssue({ code: 'custom', path, message })
    sound = false
  }
  if (!solver) {
    say([], 'This question has not been worked out, and it cannot be here: the part that works answers out is not loaded. Check questions where it is (components/build-from-tiles/authoring.ts).')
    return
  }
  const reads = (text: string): string | null => {
    if (/[?=]/.test(text)) return 'it holds a "?" or an "="'
    const why = solver!.trouble(text)
    return why ? TROUBLE[why] : null
  }

  const spaces = count(q.line, SPACE_MARK)
  const equals = count(q.line, '=')
  if (spaces < 1) say(['line'], 'The line has no space to fill. Mark each space with a "?", as in "2(x + 3) = ? x + ?".')
  if (spaces > MOST_SPACES) say(['line'], `The line has ${spaces} spaces, and it can have at most ${MOST_SPACES}. Split the question in two.`)
  if (/[\^_]\s*\?/.test(q.line)) say(['line'], 'A space cannot be a power or a small lowered number. Offer the whole piece as a tile, such as "x^2".')
  if (spaceInBraces(q.line)) say(['line'], 'A space stands inside braces (a fraction, a power or a root). For now a space can only stand in the open line: write "? \\div ?" in place of "\\frac{?}{?}".')
  if (/\\left|\\right/.test(q.line)) say(['line'], 'The line uses "\\left" or "\\right". Write plain brackets, "(" and ")": the line is cut at its spaces, and those two must stay together.')
  if (q.equalTo === undefined) {
    if (equals === 0) say(['line'], 'The line has no "=" sign, so there is nothing for it to equal. Write both sides, as in "? + ? = 10", or say what the built line must equal in "equalTo".')
    if (equals > 1) say(['line'], `The line has ${equals} "=" signs. Use exactly one.`)
  } else {
    if (equals > 0) say(['line'], 'The line has an "=" sign and "equalTo" is given as well. Use one or the other.')
    const why = reads(q.equalTo)
    if (why) say(['equalTo'], `"equalTo" does not read as one piece of maths: ${why}. Write what the built line must equal, such as "2x + 3".`)
  }

  q.tiles.forEach((tile, i) => {
    if (isSign(tile)) return
    const why = reads(tile)
    if (why) say(['tiles', i], `Tile ${i + 1} ("${tile}") does not read as maths: ${why}. A tile is a value such as "6", "x", "x^2" or "\\frac{1}{2}", or one of the signs: ${SIGN_LIST}`)
  })
  if (q.copies === 'one' && q.tiles.length < spaces) say(['tiles'], `There are ${spaces} spaces and only ${q.tiles.length} tiles. Add tiles, or set "copies" to "any" so a tile can be used more than once.`)
  if (q.copies === 'any') {
    q.tiles.forEach((tile, i) => {
      const first = q.tiles.indexOf(tile)
      if (first !== i) say(['tiles', i], `Tiles ${first + 1} and ${i + 1} both say "${tile}". With "copies" set to "any" one of them is enough: remove the other.`)
    })
  }

  for (const [key, text] of [['prompt', q.prompt], ['whyRight', q.whyRight]] as const) {
    const trouble = text ? markTrouble(text) : null
    if (trouble) say([key], `"${key}" ${trouble}.`)
  }
  q.mistakes.forEach((m, i) => {
    const trouble = markTrouble(m.say)
    if (trouble) say(['mistakes', i, 'say'], `The "say" of mistake ${i + 1} ${trouble}.`)
  })

  // The rest works the question out, which only makes sense on a line and tiles that are sound.
  if (!sound) return
  const result = solver.solve(q.line, q.equalTo ?? null, q.tiles, q.copies === 'any')
  if (!result.ok) {
    const what = result.why === 'too-many-placings' ? `more than ${MOST_PLACINGS.toLocaleString('en')} ways of placing the tiles` : `more than ${MOST_WORKED.toLocaleString('en')} placings that read as maths`
    say(['tiles'], `This question is too large to work out: there are ${what}. Use fewer spaces or fewer tiles, or put the signs into the line itself so only the values are placed.`)
    return
  }
  const { table, right } = result.worked
  const keys = Object.keys(table)
  const undecided = keys.filter(k => table[k]!.is === 'undecided')
  if (!keys.length) {
    say(['line'], `No placing of the tiles makes this line read as maths. Check the line: ${NOT_MATHS}.`)
  } else if (undecided.length) {
    const n = undecided.length
    say(['tiles'], `${n === 1 ? 'One placing' : `${n} placings`} of the tiles could not be judged right or wrong (for example: ${shown(fillOfKey(q.tiles, undecided[0]!))}). The two sides agree wherever they were worked out, but no proof was found that they always do. A question is shown only when every placing can be judged: change the line or the tiles.`)
  } else if (!right.length) {
    say(['tiles'], 'No placing of these tiles makes the line true, so the question has no answer. Add the tile that is missing, or change the line.')
  } else if (right.length === keys.length) {
    say(['tiles'], 'Every placing of these tiles that reads as maths is right, so there is nothing to work out. Add a tile that makes a wrong placing possible.')
  }

  const seen: string[] = []
  q.mistakes.forEach((m, i) => {
    const at = ['mistakes', i, 'tiles']
    const name = `Mistake ${i + 1} (${shown(m.tiles)})`
    if (m.tiles.length !== spaces) return say(at, `${name} names ${m.tiles.length} ${m.tiles.length === 1 ? 'tile' : 'tiles'}, and the line has ${spaces} ${spaces === 1 ? 'space' : 'spaces'}. Name one tile for every space, in order.`)
    const stranger = m.tiles.find(t => !q.tiles.includes(t))
    if (stranger !== undefined) return say(at, `${name} names "${stranger}", which is not one of the tiles. The tiles: ${shown(q.tiles)}`)
    const tooMany = q.copies === 'one' ? m.tiles.find(t => m.tiles.filter(x => x === t).length > q.tiles.filter(x => x === t).length) : undefined
    if (tooMany !== undefined) return say(at, `${name} uses the tile "${tooMany}" more often than there are tiles that say it.`)
    const key = keyOf(q.tiles, m.tiles)
    if (seen.includes(key)) return say(at, `${name} is listed twice. Keep one, with one sentence.`)
    seen.push(key)
    const mark = table[key]
    if (!mark) return say(at, `${name} does not read as maths (${NOT_MATHS}), so a learner can never check it. Remove it.`)
    if (mark.is === 'right') return say(at, `${name} is a right answer, so it is not a mistake. Move its sentence to "whyRight", or name a placing that is wrong.`)
  })
}

const NOTHING_WORKED: Worked = { table: {}, right: [] }

export const BuildFromTilesInput = z
  .strictObject({
    prompt: z
      .string()
      .min(1, 'The prompt cannot be empty: it is the question.')
      .max(400, 'The prompt can be at most 400 characters. Put longer material in the lesson text above the question.')
      .describe(`The question the learner answers. It also names the line for a screen reader. ${RICH}`),
    line: z
      .string()
      .min(1, 'The line cannot be empty.')
      .max(200, 'The line can be at most 200 characters.')
      .describe(`The line of maths the learner completes, written as LaTeX with a "?" for each space: "2(x + 3) = ? x + ?". 1 to ${MOST_SPACES} spaces, and exactly one "=" unless "equalTo" is given. A space cannot stand inside braces (a fraction, a power or a root).`),
    equalTo: z
      .string()
      .min(1)
      .max(120)
      .optional()
      .describe('Only for a line with no "=" sign: what the built line must equal, as LaTeX, such as "2n + 3". It is not shown to the learner. It is a meaning, not a placing: which placings equal it is still worked out.'),
    tiles: z
      .array(z.string().min(1).max(40, 'A tile can be at most 40 characters.'))
      .min(2, 'A question needs at least 2 tiles, so that there is something to choose between.')
      .max(MOST_TILES, `A question takes at most ${MOST_TILES} tiles.`)
      .describe(`The tiles, in the order shown. Each is a value as LaTeX ("6", "x", "x^2", "\\frac{1}{2}", "x - 1") or one of the signs: ${SIGN_LIST} . A value tile is placed as one piece, as if it stood in brackets. Give more tiles than spaces: the spare ones are the wrong answers.`),
    copies: z
      .enum(['one', 'any'])
      .default('one')
      .describe('"one" (the default): each tile can be placed once, and leaves the tray when placed. "any": a tile stays in the tray and can be placed in several spaces.'),
    mistakes: z
      .array(Mistake)
      .max(8, 'A question takes at most 8 named mistakes.')
      .default([])
      .describe('Wrong placings worth a sentence of their own. Optional. Every other wrong placing still gets a sentence, worked out from the line: a value at which the two sides differ.'),
    whyRight: z
      .string()
      .min(1)
      .max(300, 'whyRight can be at most 300 characters.')
      .optional()
      .describe(`One or two sentences shown when the learner is right, saying why. Optional. ${RICH}`),
    figure: Figure.optional().describe('Something to look at above the line: a small bar chart or a block of code. Optional.'),
  })
  .superRefine(crossRules)
  // A question that passed carries what was worked out. An author never writes this part.
  .transform(q => {
    const result = solver?.solve(q.line, q.equalTo ?? null, q.tiles, q.copies === 'any')
    return { ...q, worked: result?.ok ? result.worked : NOTHING_WORKED }
  })
  .describe(PURPOSE)

/** A checked question: what the author wrote, and what was worked out from it. */
export type BuildFromTilesInput = z.infer<typeof BuildFromTilesInput>
type Q = BuildFromTilesInput

// ---- The state, and what a program can read ---------------------------------------------------

export interface TilesState {
  /** The tile in each space, by its id ("t1" is the first tile), or null for an empty space. */
  spaces: readonly (string | null)[]
  /** Placings already checked and found wrong, by key. The same placing cannot be checked twice. */
  tried: readonly string[]
}

export interface TilesValue {
  /** What the tile in each space says, or null for an empty space. */
  spaces: (string | null)[]
  /** The line as it stands, as LaTeX, with a "?" in each empty space. */
  line: string
  /** Whether the line, as it stands, is full and reads as maths. */
  reads: boolean
}

export interface TilesInPlay {
  /** The tiles that can be placed now. */
  tiles: { id: string; says: string }[]
  /** The numbers of the empty spaces, counted from 1. */
  emptySpaces: string[]
}

export const tileId = (index: number) => `t${index + 1}`
const tileIndex = (q: Q, id: unknown): number => (typeof id === 'string' && /^t[1-9]\d?$/.test(id) && Number(id.slice(1)) <= q.tiles.length ? Number(id.slice(1)) - 1 : -1)
export const says = (q: Q, id: string | null): string | null => (id === null ? null : q.tiles[tileIndex(q, id)] ?? null)
export const fillOf = (q: Q, s: TilesState): (string | null)[] => s.spaces.map(id => says(q, id))
const shape = (q: Q): Shape => shapeOf(q.line, q.equalTo ?? null)
const numbers = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1))

/** The ids of the tiles that can be placed now. With one copy each, a placed tile is not free. */
export const freeTiles = (q: Q, s: TilesState): string[] => q.tiles.map((_, i) => tileId(i)).filter(id => q.copies === 'any' || !s.spaces.includes(id))
const filledSpaces = (s: TilesState) => numbers(s.spaces.length).filter((_, i) => s.spaces[i] !== null)
const emptySpaces = (s: TilesState) => numbers(s.spaces.length).filter((_, i) => s.spaces[i] === null)

/** Where the answer stands, short of a verdict. The drawing and the hints are made from this. */
export type Entry = { at: 'unfinished'; empty: number } | { at: 'not-maths' } | { at: 'tried' } | { at: 'ready'; key: string }

export function entryOf(q: Q, s: TilesState): Entry {
  const fill = fillOf(q, s)
  const empty = fill.filter(t => t === null).length
  if (empty) return { at: 'unfinished', empty }
  const key = keyOf(q.tiles, fill as string[])
  if (!Object.hasOwn(q.worked.table, key)) return { at: 'not-maths' }
  if (s.tried.includes(key)) return { at: 'tried' }
  return { at: 'ready', key }
}

// ---- What is said ----------------------------------------------------------------------------

/** A point in words a learner reads: "$x = 2$", or "$a = 1$ and $b = 2$". */
export function pointInWords(at: Point): string {
  const parts = Object.entries(at).map(([letter, n]) => `$${letter} = ${n}$`)
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** A difference, said with the value that shows it. This is what most wrong answers are told. */
export function differenceInWords(q: Q, w: Marked & { is: 'wrong' }): string {
  const at = pointInWords(w.at)
  const lead = at ? `Try ${at}: ` : ''
  const hidden = q.equalTo !== undefined
  const [left, right] = hidden ? ['your line', 'what it should equal'] : ['the left side', 'the right side']
  let body: string
  if (w.left !== null && w.right !== null) body = hidden ? `your line makes $${w.left}$, and it should make $${w.right}$.` : `the left side is $${w.left}$ and the right side is $${w.right}$.`
  else {
    const [gone, there, value] = w.left === null ? [left, right, w.right] : [right, left, w.left]
    body = value === null ? `${gone} has no value.` : `${gone} has no value${lead ? ' there' : ''}, and ${there} is $${value}$.`
  }
  return lead + (lead ? body : capital(body))
}

/** A point where only one side has a value, said beside a right answer. */
export function holeInWords(q: Q, hole: { at: Point; side: 'left' | 'right' }): string {
  const side = q.equalTo !== undefined ? (hole.side === 'left' ? 'your line' : 'what it should equal') : `the ${hole.side} side`
  return `One thing to know: at ${pointInWords(hole.at)} ${side} has no value, so the two sides are equal everywhere else.`
}

const CANNOT_JUDGE = 'This is not counted as a try. Build the line another way, or look at the answer.'

function rightNote(q: Q, mark: Marked & { is: 'right' }): string {
  return [q.whyRight, mark.hole ? holeInWords(q, mark.hole) : undefined].filter(Boolean).join(' ')
}

const notesFor = new WeakMap<object, string[]>()

// ---- The kind --------------------------------------------------------------------------------

export const buildFromTiles: Kind<Q, TilesState, TilesValue, TilesInPlay> = {
  id: 'build-from-tiles',
  name: 'Build an answer from tiles',
  purpose: PURPOSE,
  input: BuildFromTilesInput as unknown as z.ZodType<Q>,
  noPlaceFor: {
    answer: 'This kind takes no answer. Which placings of the tiles make the line true is worked out, so an answer cannot be typed wrong.',
    answers: 'This kind takes no answers. Which placings of the tiles make the line true is worked out, so an answer cannot be typed wrong.',
    accept: 'This kind takes no list of accepted forms. Two lines count as the same when they mean the same, whatever their form.',
    worked: 'The worked-out table is made when the question is checked. It is never written by hand.',
  },
  notes: {
    use: [
      'Use it when the learner should build the answer, not pick it: the tiles are the parts, and the spare tiles are the mistakes.',
      'Write both sides of the line, with one "=" sign. Which placings make it true is worked out, and a question that has none is refused.',
      'Name the one or two placings a learner is most likely to get wrong in "mistakes". Every other wrong placing still gets a sentence with a value in it.',
      'Put the signs into the line when only the values matter ("? + ? = 10"). Give sign tiles when the order of working is the point.',
    ],
    avoid: [
      'Do not type the answer anywhere. There is no field for it.',
      'Do not write a number as digit tiles ("1" and "2" for 12). Two numbers side by side are refused: make "12" one tile.',
      'Do not use it for a question about meaning, where no line of maths can say what is right. Use a choice.',
      'Do not put a space inside a fraction, a power or a root yet. Write the line flat, with "\\div".',
    ],
  },

  begin: q => ({ spaces: Array.from({ length: shape(q).spaces }, () => null), tried: [] }),

  read(q, s): KindReading<TilesValue, TilesInPlay> {
    const fill = fillOf(q, s)
    const entry = entryOf(q, s)
    return {
      value: { spaces: fill, line: assemble(shape(q), fill), reads: entry.at === 'ready' || entry.at === 'tried' },
      canCheck: entry.at === 'ready',
      undo: s.spaces.some(id => id !== null) ? 'clear' : 'nothing',
      inPlay: { tiles: freeTiles(q, s).map(id => ({ id, says: says(q, id)! })), emptySpaces: emptySpaces(s) },
    }
  },

  offers(q, s): ActionOffer[] {
    const free = freeTiles(q, s)
    const filled = filledSpaces(s)
    const all = numbers(s.spaces.length)
    const offers: ActionOffer[] = []
    if (free.length) {
      offers.push({
        action: 'place',
        purpose: 'Put a tile from the tray into a space. A tile already in that space goes back to the tray. Nothing is judged until "check".',
        args: {
          tile: { purpose: 'The id of a tile in the tray. "inPlay.tiles" says what each one says.', oneOf: free },
          space: { purpose: 'The number of the space, counted from 1 on the left.', oneOf: all },
        },
      })
    }
    if (filled.length && all.length > 1) {
      offers.push({
        action: 'move',
        purpose: 'Move the tile in one space to another space. If that space holds a tile, the two change places.',
        args: {
          from: { purpose: 'The number of a space that holds a tile.', oneOf: filled },
          to: { purpose: 'The number of a different space.', oneOf: all },
        },
      })
    }
    if (filled.length) {
      offers.push({
        action: 'take-out',
        purpose: 'Take the tile out of a space and put it back in the tray.',
        args: { space: { purpose: 'The number of a space that holds a tile.', oneOf: filled } },
      })
      offers.push({ action: 'clear', purpose: 'Empty every space.', args: {} })
    }
    return offers
  },

  act(q, s, call: ActionCall): Outcome<TilesState> {
    const all = numbers(s.spaces.length)
    const filled = filledSpaces(s)
    const spaceAt = (value: unknown): number => (typeof value === 'string' && all.includes(value) ? Number(value) - 1 : typeof value === 'number' && all.includes(String(value)) ? value - 1 : -1)
    const numbered = `The spaces are numbered ${all.length === 1 ? '1' : `1 to ${all.length}`}`
    const holding = `Spaces that hold a tile: ${filled.join(', ') || 'none'}.`
    const withSpaces = (spaces: (string | null)[]): Outcome<TilesState> => ({ ok: true, value: { spaces, tried: s.tried } })

    switch (call.action) {
      case 'place': {
        const free = freeTiles(q, s)
        const tray = `In the tray now: ${free.map(id => `${id} (${says(q, id)})`).join(', ') || 'nothing'}.`
        if (typeof call.tile !== 'string') return { ok: false, fix: `"place" takes "tile": the id of a tile in the tray, as text, and "space": the number of a space. For example {"action":"place","tile":"${free[0] ?? 't1'}","space":"1"}. ${tray}` }
        const index = tileIndex(q, call.tile)
        if (index < 0) return { ok: false, fix: `"${call.tile}" is not a tile of this question. Tiles are named t1 to t${q.tiles.length}. ${tray}` }
        if (!free.includes(call.tile)) {
          const where = s.spaces.indexOf(call.tile) + 1
          return { ok: false, fix: `Tile ${call.tile} (${q.tiles[index]}) is already in space ${where}, and each tile can be placed once. Use {"action":"move","from":"${where}","to":"<space>"} to move it. ${tray}` }
        }
        const to = spaceAt(call.space)
        if (to < 0) return { ok: false, fix: `"place" takes "space": the number of a space, as text. ${numbered}, and empty now: ${emptySpaces(s).join(', ') || 'none'}.` }
        const spaces = [...s.spaces]
        spaces[to] = call.tile
        return withSpaces(spaces)
      }
      case 'move': {
        const from = spaceAt(call.from)
        const to = spaceAt(call.to)
        if (from < 0 || to < 0) return { ok: false, fix: `"move" takes "from" and "to": the numbers of two spaces, as text. ${numbered}. ${holding}` }
        if (s.spaces[from] === null) return { ok: false, fix: `Space ${from + 1} is empty, so there is nothing to move. ${holding}` }
        if (from === to) return { ok: false, fix: `"from" and "to" are both ${from + 1}. Name two different spaces. ${numbered}.` }
        const spaces = [...s.spaces]
        ;[spaces[from], spaces[to]] = [spaces[to]!, spaces[from]!]
        return withSpaces(spaces)
      }
      case 'take-out': {
        const at = spaceAt(call.space)
        if (at < 0) return { ok: false, fix: `"take-out" takes "space": the number of a space that holds a tile, as text. ${holding}` }
        if (s.spaces[at] === null) return { ok: false, fix: `Space ${at + 1} is already empty. ${holding}` }
        const spaces = [...s.spaces]
        spaces[at] = null
        return withSpaces(spaces)
      }
      case 'clear': {
        if (!filled.length) return { ok: false, fix: 'Every space is already empty, so there is nothing to clear. Place a tile with {"action":"place","tile":"<id>","space":"<number>"}.' }
        return withSpaces(s.spaces.map(() => null))
      }
    }
    return { ok: false, fix: `A build-from-tiles has no action "${String(call.action)}". It has four: "place" (tile, space), "move" (from, to), "take-out" (space) and "clear".` }
  },

  judge(q, s): Verdict | null {
    const entry = entryOf(q, s)
    if (entry.at !== 'ready') return null
    const mark = q.worked.table[entry.key]!
    if (mark.is === 'right') {
      const note = rightNote(q, mark)
      return note ? { outcome: 'right', note } : { outcome: 'right' }
    }
    // Never counted as wrong, never as right: the learner keeps the try and is told why.
    if (mark.is === 'undecided') return { outcome: 'undecided', note: `${mark.why} ${CANNOT_JUDGE}` }
    const named = q.mistakes.find(m => keyOf(q.tiles, m.tiles) === entry.key)
    return { outcome: 'wrong', note: named ? named.say : differenceInWords(q, mark) }
  },

  whyNoCheck(q, s) {
    const entry = entryOf(q, s)
    if (entry.at === 'unfinished') return `Fill every space first: ${entry.empty === 1 ? '1 is' : `${entry.empty} are`} still empty. Nothing is judged until you ask.`
    if (entry.at === 'not-maths') return `This line does not read as maths yet: ${NOT_MATHS}. Change a tile.`
    if (entry.at === 'tried') return 'This line was already checked and is not right. Change a tile before you check again.'
    return 'Check when you are ready.'
  },

  // A wrong line stays in place to be edited. It is remembered, so it cannot be checked twice.
  afterWrong(q, s) {
    const fill = fillOf(q, s)
    if (fill.includes(null)) return s
    const key = keyOf(q.tiles, fill as string[])
    return s.tried.includes(key) ? s : { spaces: s.spaces, tried: [...s.tried, key] }
  },

  reveal(q, s) {
    const key = q.worked.right[0]
    if (key === undefined) return s
    // Each tile once where the question says so: the first tile that says it and is not yet used.
    const used: string[] = []
    const spaces = fillOfKey(q.tiles, key).map(text => {
      const id = q.tiles.map((t, i) => (t === text ? tileId(i) : null)).find(id => id !== null && (q.copies === 'any' || !used.includes(id))) ?? null
      if (id) used.push(id)
      return id
    })
    return { spaces, tried: s.tried }
  },

  answerInWords(q) {
    const { right } = q.worked
    if (!right.length) return ''
    const line = `$${assemble(shape(q), fillOfKey(q.tiles, right[0]!))}$`
    return right.length === 1 ? line : `${line} (one of ${right.length} right answers)`
  },

  nextStep(q, s) {
    const entry = entryOf(q, s)
    if (entry.at === 'unfinished') return entry.empty === s.spaces.length ? (entry.empty === 1 ? 'Put a tile in the space.' : 'Put a tile in each space.') : entry.empty === 1 ? '1 space left.' : `${entry.empty} spaces left.`
    if (entry.at === 'not-maths') return 'This does not read as maths yet. Change a tile.'
    if (entry.at === 'tried') return 'Already checked, and not right. Change a tile.'
    return 'Check when you are ready.'
  },

  // Every named sentence, the sentences for a right answer, and the longest of the worked-out ones.
  everyNote(q) {
    const had = notesFor.get(q)
    if (had) return had
    const notes = q.mistakes.map(m => m.say)
    let longest = ''
    const rights = new Set<string>()
    for (const mark of Object.values(q.worked.table)) {
      if (mark.is === 'right') rights.add(rightNote(q, mark))
      else {
        const text = mark.is === 'wrong' ? differenceInWords(q, mark) : `${mark.why} ${CANNOT_JUDGE}`
        if (text.length > longest.length) longest = text
      }
    }
    for (const note of rights) if (note) notes.push(note)
    if (longest) notes.push(longest)
    notesFor.set(q, notes)
    return notes
  },
}

/** The inputs as JSON Schema, for a catalogue, a prompt or a tool definition. */
export const buildFromTilesJsonSchema = () => z.toJSONSchema(BuildFromTilesInput, { io: 'input' })
