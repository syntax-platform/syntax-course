// Type an answer on a keypad: the declaration. Everything else about this kind is produced from this
// file: the inputs an author writes (with their rules), the state a program can read, the actions it
// can take, and how an answer is judged.
//
// The author does not type the answer. They write the maths the answer must equal, taken from the
// question itself ("18 \div 2", "3(x + 4)"), and the form it must be written in (one number, a
// fraction in lowest terms, multiplied out ...). When the question is checked, the answer to show is
// worked out from that, in that form, and proved equal. A learner's entry is judged on the page by
// meaning (judge.ts), with no maths library: the library is needed only where questions are checked.
import { z } from 'zod'
import type { ActionCall, ActionOffer, Kind, KindReading, Outcome, Verdict } from '../core/contract.js'
import { Figure } from '../core/figure.js'
import { markTrouble } from '../core/text.js'
import { DIVIDE, TIMES, allPlaces, cursorLast, backspace, cursorFits, cursorWords, empty, end, entryLatex, entryWords, home, left, makeFraction, makePower, makeRoot, placeOf, readTyped, right, size, typeChar, asTyped, betweenRows } from './entry.js'
import type { Cursor, Row, Typed } from './entry.js'
import { MOST_LETTERS, TROUBLE_WORDS, aboveOrBelow, formTrouble, lettersOf, readEntry, sameForEveryValue, valueAt, valueLatexOf } from './judge.js'
import type { Form, Node, Point, Same, Value } from './judge.js'
import { ratioLatex, decimalOfExact } from './exact.js'
import type { Ratio } from './exact.js'

// ---- The keys --------------------------------------------------------------------------------

export type Pad = 'numbers' | 'expressions'

/** Every key a keypad can have, by the name a program presses it by, with what it is called aloud. */
export const KEY_WORDS: Record<string, string> = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  '.': 'point', plus: 'plus', minus: 'minus', times: 'times', divide: 'divided by',
  fraction: 'fraction', power: 'power', root: 'square root', open: 'open bracket', close: 'close bracket',
  left: 'move left', right: 'move right', delete: 'delete',
}

/**
 * The keys of each pad, row by row. "letter" stands for the question's first letter; more letters
 * get a row of their own on top.
 *
 * Numbers: the digits in the order of a calculator, a point and a minus for decimals and negatives,
 * the fraction key (a number answer is often a fraction), and the two cursor keys and delete.
 * Expressions: the same digits, the four signs, the fraction, power and root keys, brackets, the
 * letter, and the cursor keys. The four signs stand in one column beside the digits, as on any
 * calculator; the three keys that make a box (fraction, power, root) stand together; the keys that
 * move or delete stand at the right edge, under the thumb.
 */
export const PADS: Record<Pad, string[][]> = {
  numbers: [
    ['7', '8', '9', 'delete'],
    ['4', '5', '6', 'fraction'],
    ['1', '2', '3', 'left'],
    ['minus', '0', '.', 'right'],
  ],
  expressions: [
    ['7', '8', '9', 'divide', 'fraction', 'delete'],
    ['4', '5', '6', 'times', 'power', 'root'],
    ['1', '2', '3', 'minus', 'open', 'close'],
    ['0', '.', 'letter', 'plus', 'left', 'right'],
  ],
}

/** The pad's rows with the question's letters put in. */
export function padRows(pad: Pad, letters: readonly string[]): string[][] {
  const rows = PADS[pad].map(row => row.map(key => (key === 'letter' ? letters[0] ?? '' : key)))
  return pad === 'expressions' && letters.length > 1 ? [[...letters.slice(1)], ...rows] : rows
}

const CHAR_OF: Record<string, string> = { plus: '+', minus: '-', times: TIMES, divide: DIVIDE, open: '(', close: ')' }
const KEY_OF: Record<string, string> = Object.fromEntries(Object.entries(CHAR_OF).map(([key, c]) => [c, key]))

/** The first key an entry needs that the keypad does not have, or null when every key is there. */
export function keyMissing(row: Row, keys: readonly string[]): string | null {
  for (const item of row) {
    const key = typeof item === 'string' ? KEY_OF[item] ?? item : item.box
    if (!keys.includes(key)) return key
    if (typeof item !== 'string') for (const r of item.rows) { const inner = keyMissing(r, keys); if (inner) return inner }
  }
  return null
}

/** Press one key. The entry and cursor that follow. */
export function pressKey(t: Typed, key: string): Typed {
  if (key === 'fraction') return makeFraction(t)
  if (key === 'power') return makePower(t)
  if (key === 'root') return makeRoot(t)
  if (key === 'left') return left(t)
  if (key === 'right') return right(t)
  if (key === 'delete') return backspace(t)
  return typeChar(t, CHAR_OF[key] ?? key)
}

/** The most an entry may hold: far more than any answer needs, and a stop for a stuck key. */
export const MOST_TYPED = 80

// ---- Working a question out ------------------------------------------------------------------

/**
 * What the maths library does for this kind, handed in where questions are checked (authoring.ts).
 * A page that only plays checked questions never has it.
 */
export interface Worker {
  /** The value of a piece of LaTeX at a point, as a decimal; null for no value; undefined when the library cannot read it. */
  valueAt(latex: string, at: Record<string, string>): number | null | undefined
  /** The piece multiplied out and collected, as LaTeX, or null. */
  expand(latex: string): string | null
  /** The piece in its simplest form, as LaTeX, or null. */
  simplify(latex: string): string | null
}
let worker: Worker | null = null
export const setWorker = (given: Worker | null): void => { worker = given }

/** What is worked out when a question is checked. An author never writes this part. */
export interface Worked {
  /** The maths the answer must equal, read into an entry. */
  target: Row
  /** The answer, in the form asked for, as the learner would type it. */
  shown: Row
  /** The letters the answer uses: the keypad's letter keys. */
  letters: string[]
  pad: Pad
}

// ---- The inputs ------------------------------------------------------------------------------

const PURPOSE =
  'An answer slot and an on-screen keypad. The learner types a number or an expression, sees it typeset as it is typed, and asks for a check. The author writes the maths the answer must equal, taken from the question, and the form it must be in; the answer to show is worked out, and any entry that means the same, in that form, is right.'

const RICH = 'Plain words. Put maths between $ signs ($x^2$) and code between backticks.'

const FORM_WORDS: Record<Form, string> = {
  any: 'any form that means the same',
  number: 'one number, worked out: a whole number, a decimal or a fraction',
  fraction: 'a whole number or a fraction in its lowest terms',
  decimal: 'a whole number or a decimal',
  expanded: 'multiplied out, with no brackets and like terms collected',
}

const Mistake = z.strictObject({
  entry: z
    .string()
    .min(1)
    .max(80)
    .describe('A wrong answer a learner is likely to type, as LaTeX or as typed text ("3x + 4", "3/4"). Any entry that means the same gets the sentence. It must not be right.'),
  say: z
    .string()
    .min(1)
    .max(240, 'say can be at most 240 characters: one or two sentences.')
    .describe(`One sentence shown when the learner checks this answer, saying what went wrong without giving the answer away. ${RICH}`),
})

type Raw = {
  prompt: string
  before?: string
  after?: string
  sameAs: string
  form: Form
  pad?: Pad
  mistakes: { entry: string; say: string }[]
  whyRight?: string
}

/** Read text as an entry and as maths, or say why it does not read. */
function readText(text: string): { row: Row; node: Node } | { why: string } {
  let row: Row
  try {
    row = readTyped(text)
  } catch (e) {
    return { why: (e as Error).message }
  }
  const read = readEntry(row)
  if (!read.node) return { why: TROUBLE_WORDS[read.trouble] }
  return { row, node: read.node }
}

const pointOf = (letters: readonly string[], k: number): Record<string, string> =>
  Object.fromEntries(letters.map((v, j) => [v, ['2/3', '-3/5', '7/4', '-5/2', '11/7'][(k + j) % 5]!]))
const ratioOfText = (t: string): Ratio => { const [n, d = '1'] = t.split('/'); return { n: BigInt(n!), d: BigInt(d) } }

/** A whole number or a terminating decimal, as typed text; null when the fraction never ends. */
function decimalText(r: Ratio): string | null {
  let d = r.d
  let twos = 0
  let fives = 0
  while (d % 2n === 0n) { d /= 2n; twos++ }
  while (d % 5n === 0n) { d /= 5n; fives++ }
  if (d !== 1n) return null
  const places = Math.max(twos, fives)
  const scaled = (r.n * 10n ** BigInt(places)) / r.d
  const negative = scaled < 0n
  const digits = (negative ? -scaled : scaled).toString().padStart(places + 1, '0')
  const text = places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits
  return `${negative ? '-' : ''}${text}`
}

/** The answer to show, in the form asked for, as typed text; or why it cannot be worked out. */
function answerIn(q: Raw, target: Node, letters: string[]): { text: string } | { why: string } {
  if (q.form === 'number' || q.form === 'fraction' || q.form === 'decimal') {
    if (letters.length) return { why: `"form" is "${q.form}", but "sameAs" has the ${letters.length === 1 ? 'letter' : 'letters'} ${letters.join(', ')}, so the answer is not one number. Use "any" or "expanded".` }
    const v = valueAt(target, {})
    if (v.is === 'none') return { why: '"sameAs" has no value: it divides by zero or takes the root of a negative number.' }
    const r = v.is === 'exact' && v.v.size <= 1 && (v.v.size === 0 || v.v.has(1n)) ? (v.v.get(1n) ?? { n: 0n, d: 1n }) : null
    if (!r) return { why: `The answer is about ${Number(decimalOfExact(v.is === 'exact' ? v.v : new Map()).toPrecision(6)) || (v.is === 'decimal' ? v.n : '')}, and it is not a whole number, a decimal or a fraction (it holds a root), so it cannot be typed in the form "${q.form}". Use "any".` }
    if (q.form === 'decimal') {
      const text = decimalText(r)
      return text ? { text } : { why: `The answer is ${r.n}/${r.d}, whose decimal never ends, so it cannot be typed in the form "decimal". Use "fraction".` }
    }
    if (r.d === 1n) return { text: String(r.n) }
    if (q.form === 'number') { const text = decimalText(r); if (text && text.split('.')[1]!.length <= 3) return { text } }
    return { text: `${r.n < 0n ? '-' : ''}${r.n < 0n ? -r.n : r.n}/${r.d}` }
  }
  const made = q.form === 'expanded' ? worker!.expand(q.sameAs) : worker!.simplify(q.sameAs)
  if (q.form === 'any') {
    // The simpler form is shown only when it reads and is proved equal; otherwise sameAs is shown as written.
    const read = made ? readText(made) : null
    return read && 'node' in read && sameForEveryValue(read.node, target).outcome === 'same' ? { text: made! } : { text: q.sameAs }
  }
  return made ? { text: made } : { why: 'The answer could not be worked out multiplied out.' }
}

const NOT_EXACT_ENOUGH = 'the maths library and this kind read it differently'

function crossRules(q: Raw, ctx: z.RefinementCtx) {
  let sound = true
  const say = (path: (string | number)[], message: string) => {
    ctx.addIssue({ code: 'custom', path, message })
    sound = false
  }
  if (!worker) {
    say([], 'This question has not been worked out, and it cannot be here: the part that works answers out is not loaded. Check questions where it is (components/keypad/authoring.ts).')
    return
  }
  for (const [key, text] of [['prompt', q.prompt], ['whyRight', q.whyRight]] as const) {
    const trouble = text ? markTrouble(text) : null
    if (trouble) say([key], `"${key}" ${trouble}.`)
  }
  q.mistakes.forEach((m, i) => {
    const trouble = markTrouble(m.say)
    if (trouble) say(['mistakes', i, 'say'], `The "say" of mistake ${i + 1} ${trouble}.`)
  })

  const target = readText(q.sameAs)
  if ('why' in target) return say(['sameAs'], `"sameAs" does not read as maths a keypad can type: ${target.why} Write the maths from the question, such as "18 \\div 2" or "3(x + 4)".`)
  const letters = lettersOf(target.node)
  const odd = letters.filter(v => v === 'e' || v === 'i')
  if (odd.length) return say(['sameAs'], `"sameAs" uses the letter ${odd[0]}, which maths reads as a number of its own. Use another letter.`)
  if (letters.length > MOST_LETTERS) return say(['sameAs'], `"sameAs" has ${letters.length} letters, and a keypad answer can have at most ${MOST_LETTERS}.`)
  if (q.pad === 'numbers' && letters.length) say(['pad'], `"pad" is "numbers", but the answer has the ${letters.length === 1 ? 'letter' : 'letters'} ${letters.join(', ')}, which that pad cannot type. Use "expressions", or leave "pad" out.`)
  if (q.pad === 'numbers' && q.form === 'expanded') say(['pad'], 'An answer "multiplied out" needs letters and brackets: use the "expressions" pad, or leave "pad" out.')

  // Our reading of sameAs must agree with the library's, or this kind would judge a different question.
  for (let k = 0; k < 3; k++) {
    const at = pointOf(letters, k)
    const theirs = worker.valueAt(q.sameAs, at)
    if (theirs === undefined) return say(['sameAs'], `"sameAs" does not read as maths to the maths library. Write it as LaTeX, such as "\\frac{3}{4}" or "2(x + 1)".`)
    const ours = valueAt(target.node, Object.fromEntries(Object.entries(at).map(([v, t]) => [v, ratioOfText(t)])))
    const mine = ours.is === 'none' ? null : ours.is === 'decimal' ? ours.n : decimalOfExact(ours.v)
    const agree = (mine === null && theirs === null) || (mine !== null && theirs !== null && Math.abs(mine - theirs) <= 1e-9 * Math.max(1, Math.abs(theirs)))
    if (!agree) return say(['sameAs'], `"sameAs" is read two ways: ${NOT_EXACT_ENOUGH} (at ${Object.entries(at).map(([v, t]) => `${v} = ${t}`).join(', ') || 'its value'}: ${mine} and ${theirs}). Add brackets to say what is meant.`)
  }
  if (!sound) return

  const made = answerIn(q, target.node, letters)
  if ('why' in made) return say(['form'], made.why)
  const shown = readText(made.text)
  if ('why' in shown) return say(['form'], `The answer worked out ("${made.text}") does not read as something a keypad can type: ${shown.why}`)
  const proof = sameForEveryValue(shown.node, target.node)
  if (proof.outcome !== 'same') return say(['sameAs'], `The answer worked out ("${made.text}") could not be proved equal to "sameAs". Write "sameAs" more simply.`)
  const form = formTrouble(q.form, shown.node)
  if (form) return say(['form'], `The answer worked out ("${made.text}") is not in the form "${q.form}" (${FORM_WORDS[q.form]}). Choose another form.`)

  const seen: string[] = []
  q.mistakes.forEach((m, i) => {
    const at = ['mistakes', i, 'entry']
    const name = `Mistake ${i + 1} ("${m.entry}")`
    const read = readText(m.entry)
    if ('why' in read) return say(at, `${name} does not read as maths a keypad can type: ${read.why}`)
    const extra = lettersOf(read.node).filter(v => !letters.includes(v))
    if (extra.length) return say(at, `${name} uses ${extra.join(', ')}, which the keypad will not have: it only has the letters of the answer${letters.length ? ` (${letters.join(', ')})` : ', and the answer has none'}.`)
    const pad = q.pad ?? (letters.length ? 'expressions' : 'numbers')
    const missing = keyMissing(read.row, padRows(pad, letters).flat())
    if (missing) return say(at, `${name} cannot be typed on this keypad: it has no ${KEY_WORDS[missing] ?? missing} key.`)
    const text = asTyped(read.row)
    if (seen.includes(text)) return say(at, `${name} is listed twice. Keep one, with one sentence.`)
    seen.push(text)
    const same = sameForEveryValue(read.node, target.node)
    if (same.outcome === 'undecided') return say(at, `${name} cannot be judged against the answer: ${same.why}`)
    if (same.outcome === 'same' && !formTrouble(q.form, read.node)) return say(at, `${name} is a right answer, so it is not a mistake. Move its sentence to "whyRight", or name an answer that is wrong.`)
  })
}

export const KeypadInput = z
  .strictObject({
    prompt: z
      .string()
      .min(1, 'The prompt cannot be empty: it is the question.')
      .max(400, 'The prompt can be at most 400 characters. Put longer material in the lesson text above the question.')
      .describe(`The question the learner answers. It also names the answer slot for a screen reader. ${RICH}`),
    before: z.string().min(1).max(60).optional().describe('Maths shown just before the slot, as LaTeX, such as "y =" or "3x + 4 =". Optional.'),
    after: z.string().min(1).max(40).optional().describe('Maths or a unit shown just after the slot, as LaTeX, such as "\\text{cm}". Optional.'),
    sameAs: z
      .string()
      .min(1, 'sameAs cannot be empty.')
      .max(120, 'sameAs can be at most 120 characters.')
      .describe('The maths the answer must equal, as LaTeX, taken from the question: "18 \\div 2", "\\frac{3}{4} + \\frac{1}{8}", "3(x + 4)". Not the answer itself: the answer is worked out from this, in the form asked for, and proved equal.'),
    form: z
      .enum(['any', 'number', 'fraction', 'decimal', 'expanded'])
      .default('any')
      .describe(`How the answer must be written, on top of meaning the same. "any" (the default): ${FORM_WORDS.any}. "number": ${FORM_WORDS.number}. "fraction": ${FORM_WORDS.fraction}. "decimal": ${FORM_WORDS.decimal}. "expanded": ${FORM_WORDS.expanded}.`),
    pad: z
      .enum(['numbers', 'expressions'])
      .optional()
      .describe('Which keypad: "numbers" (digits, point, minus, fraction) or "expressions" (adds the signs, brackets, powers, roots and the letters of the answer). Left out, it is "numbers" when the answer has no letter and "expressions" when it has.'),
    mistakes: z
      .array(Mistake)
      .max(8, 'A question takes at most 8 named mistakes.')
      .default([])
      .describe('Wrong answers worth a sentence of their own. Optional. Every other wrong answer still gets a sentence, worked out from the maths: a value at which it differs, or whether it is too large or too small.'),
    whyRight: z
      .string()
      .min(1)
      .max(300, 'whyRight can be at most 300 characters.')
      .optional()
      .describe(`One or two sentences shown when the learner is right, saying why. Optional. ${RICH}`),
    figure: Figure.optional().describe('Something to look at above the slot: a small bar chart or a block of code. Optional.'),
  })
  .superRefine(crossRules)
  // A question that passed carries what was worked out. An author never writes this part.
  .transform(q => {
    const target = readText(q.sameAs)
    const node = 'node' in target ? target.node : null
    const letters = node ? lettersOf(node) : []
    const made = worker && node ? answerIn(q, node, letters) : null
    const shown = made && 'text' in made ? readText(made.text) : null
    const worked: Worked = {
      target: 'row' in target ? target.row : [],
      shown: shown && 'row' in shown ? shown.row : [],
      letters,
      pad: q.pad ?? (letters.length ? 'expressions' : 'numbers'),
    }
    return { ...q, worked }
  })
  .describe(PURPOSE)

/** A checked question: what the author wrote, and what was worked out from it. */
export type KeypadInput = z.infer<typeof KeypadInput>
type Q = KeypadInput

// ---- The state, and what a program can read ---------------------------------------------------

export interface KeypadState {
  entry: Row
  cursor: Cursor
  /** Entries already checked and found wrong, as typed text. The same entry cannot be checked twice. */
  tried: readonly string[]
}

export interface KeypadValue {
  /** The entry as typed text: "3x+12", "(x+1)/2". */
  typed: string
  /** The entry as LaTeX. */
  latex: string
  /** The entry in words, as a screen reader is told it. */
  said: string
  /** Whether the entry reads as one piece of maths. */
  reads: boolean
}

export interface KeypadInPlay {
  /** The keys that can be pressed now. */
  keys: string[]
  /** Where the cursor is, in words. */
  cursor: string
}

/** Where the entry stands, short of a verdict. */
export type Entry = { at: 'empty' } | { at: 'unread'; why: string } | { at: 'tried' } | { at: 'ready'; node: Node; text: string }

export function entryOf(s: KeypadState): Entry {
  if (!s.entry.length) return { at: 'empty' }
  const read = readEntry(s.entry)
  if (!read.node) return { at: 'unread', why: TROUBLE_WORDS[read.trouble] }
  const text = asTyped(s.entry)
  if (s.tried.includes(text)) return { at: 'tried' }
  return { at: 'ready', node: read.node, text }
}

export const keysOf = (q: Q): string[] => padRows(q.worked.pad, q.worked.letters).flat().filter(Boolean)

// ---- What is said ----------------------------------------------------------------------------

/** A point in words a learner reads: "$x = 2$", or "$a = 1$ and $b = 2$". */
export function pointInWords(at: Point): string {
  const parts = Object.entries(at).map(([v, r]) => `$${v} = ${ratioLatex(r)}$`)
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const makes = (v: Value, who: string) => {
  const said = valueLatexOf(v)
  return said === null ? `${who} has no value` : `${who} makes $${said}$`
}

/** A difference, said with the value that shows it, without saying the answer. */
export function differenceInWords(w: { at: Point; mine: Value; theirs: Value }): string {
  const at = pointInWords(w.at)
  if (!at) {
    if (w.mine.is === 'none') return 'That has no value: it divides by zero, or takes the root of a number below zero.'
    const side = aboveOrBelow(w.mine, w.theirs)
    return side === 'above' ? 'That is more than the answer.' : side === 'below' ? 'That is less than the answer.' : 'That is not the answer.'
  }
  return `Try ${at}: ${makes(w.mine, 'your answer')}, and ${makes(w.theirs, 'the answer')}.`
}

export function holeInWords(hole: { at: Point; side: 'mine' | 'theirs' }): string {
  return `One thing to know: at ${pointInWords(hole.at)} ${hole.side === 'mine' ? 'your answer has no value and the answer does' : 'the answer has no value and yours does'}, so the two are equal everywhere else.`
}

const CANNOT_JUDGE = 'This is not counted as a try. Write it another way, or look at the answer.'

function rightNote(q: Q, same: Same & { outcome: 'same' }): string {
  return [q.whyRight, same.holes[0] ? holeInWords(same.holes[0]) : undefined].filter(Boolean).join(' ')
}

const targets = new WeakMap<object, Node>()
/** The answer's maths, read once per question. */
function targetOf(q: Q): Node {
  let node = targets.get(q.worked)
  if (!node) {
    const read = readEntry(q.worked.target)
    if (!read.node) throw new Error('A checked question whose answer does not read.')
    targets.set(q.worked, (node = read.node))
  }
  return node
}

/** The sentence a named mistake gets, when the entry is that mistake. */
function namedMistake(q: Q, node: Node, text: string, equalToAnswer: boolean): string | null {
  for (const m of q.mistakes) {
    const read = readText(m.entry)
    if ('why' in read) continue
    // A mistake that is the answer in the wrong form is matched as written; any other by meaning.
    if (asTyped(read.row) === text) return m.say
    if (!equalToAnswer && sameForEveryValue(node, read.node).outcome === 'same') return m.say
  }
  return null
}

const notesFor = new WeakMap<object, string[]>()

// ---- The kind --------------------------------------------------------------------------------

export const keypadEntry: Kind<Q, KeypadState, KeypadValue, KeypadInPlay> = {
  id: 'keypad-entry',
  name: 'Type an answer on a keypad',
  purpose: PURPOSE,
  input: KeypadInput as unknown as z.ZodType<Q>,
  noPlaceFor: {
    answer: 'This kind takes no answer. Write the maths the answer must equal in "sameAs", taken from the question; the answer is worked out from it, so it cannot be typed wrong.',
    answers: 'This kind takes no list of answers. Any entry that means the same as "sameAs", in the form asked for, is right.',
    accept: 'This kind takes no list of accepted forms. Say the form in "form"; every entry that means the same in that form is accepted.',
    worked: 'The worked-out answer is made when the question is checked. It is never written by hand.',
    keys: 'The keys come from "pad" and the letters of the answer. Choose "numbers" or "expressions" in "pad".',
  },
  notes: {
    use: [
      'Use it when the learner should produce the answer, not recognise it: a number worked out, or an expression written from scratch.',
      'Write in "sameAs" the maths the question asks for, using its own numbers ("12 + 18", "3(x + 4)"), never the answer you worked out.',
      'Choose the form. "multiply out 3(x + 4)" needs "expanded", or 3(x + 4) itself would be right; "what is 18 ÷ 2" needs "number", or 18 ÷ 2 would be.',
      'Name the one or two answers a learner is most likely to get wrong in "mistakes". Any entry that means the same gets the same sentence.',
    ],
    avoid: [
      'Do not type the answer anywhere. There is no field for it.',
      'Do not use it where a choice would do: typing costs a learner more than choosing, so ask for typing when producing the answer is the point.',
      'Do not ask for an answer that needs symbols the pad does not have (pi, a log, a sine). They are not on it yet.',
      'Do not use the letters e or i: maths reads them as numbers of their own.',
    ],
  },

  begin: () => ({ ...empty(), tried: [] }),

  read(q, s): KindReading<KeypadValue, KeypadInPlay> {
    const entry = entryOf(s)
    return {
      value: { typed: asTyped(s.entry), latex: entryLatex(s.entry), said: entryWords(s.entry), reads: entry.at === 'ready' || entry.at === 'tried' },
      canCheck: entry.at === 'ready',
      undo: s.entry.length ? 'clear' : 'nothing',
      inPlay: { keys: keysOf(q), cursor: cursorWords(s) },
    }
  },

  offers(q, s): ActionOffer[] {
    const offers: ActionOffer[] = [
      {
        action: 'press',
        purpose: 'Press one key of the keypad, as a learner would: a digit or sign goes in at the cursor; fraction, power and root make a box and move the cursor into it; left and right move the cursor; delete takes away what is before it. Nothing is judged until "check".',
        args: { key: { purpose: 'The name of a key.', oneOf: keysOf(q) } },
      },
      {
        action: 'write',
        purpose: 'Replace the whole entry with typed text, the way a keyboard types it: "3x+12", "3/4", "(x+1)/2", "x^2", "2^(n+1)", "sqrt(8)". Nothing is judged until "check".',
        args: { text: { purpose: `The answer as typed text. Letters allowed: ${q.worked.letters.join(', ') || 'none'}.`, oneOf: [], text: true } },
      },
    ]
    if (s.entry.length) {
      offers.push({
        action: 'cursor',
        purpose: 'Move the cursor without typing: to the start or end of the row it is in, up or down between the top and bottom of a fraction, or to a place named by its path ("2" is after the second item of the main row; "1.0.0" is the start of the first row of the box that is item 1).',
        args: { to: { purpose: 'Where the cursor goes.', oneOf: ['start', 'end', 'up', 'down', ...allPlaces(s.entry)] } },
      })
      offers.push({ action: 'clear', purpose: 'Empty the answer slot.', args: {} })
    }
    return offers
  },

  act(q, s, call: ActionCall): Outcome<KeypadState> {
    const keys = keysOf(q)
    const keep = (t: Typed): Outcome<KeypadState> =>
      size(t.entry) > MOST_TYPED ? { ok: false, fix: `The answer slot holds at most ${MOST_TYPED} characters. Delete some first.` } : { ok: true, value: { entry: t.entry, cursor: t.cursor, tried: s.tried } }
    switch (call.action) {
      case 'press': {
        if (typeof call.key !== 'string' || !keys.includes(call.key)) return { ok: false, fix: `"press" takes "key": the name of a key on this keypad, as text. The keys: ${keys.join(', ')}.` }
        return keep(pressKey(s, call.key))
      }
      case 'write': {
        if (typeof call.text !== 'string') return { ok: false, fix: '"write" takes "text": the whole answer as typed text, such as {"action":"write","text":"3x+12"}.' }
        let row: Row
        try {
          row = readTyped(call.text)
        } catch (e) {
          return { ok: false, fix: `"${call.text}" cannot be typed: ${(e as Error).message} Write it as a keyboard would, such as "3x+12", "3/4" or "(x+1)/2".` }
        }
        const missing = keyMissing(row, keys)
        if (missing) return { ok: false, fix: `"${call.text}" cannot be typed on this keypad: it has no "${missing}" key. Its keys: ${keys.join(', ')}.` }
        return keep(cursorLast(row))
      }
      case 'cursor': {
        const to = call.to
        if (to === 'start') return keep(home(s))
        if (to === 'end') return keep(end(s))
        if (to === 'up' || to === 'down') return keep(betweenRows(s, to))
        const place = typeof to === 'string' ? placeOf(to) : null
        if (!place || !cursorFits(s.entry, place)) return { ok: false, fix: `"cursor" takes "to": "start", "end", "up", "down", or a place in the entry. The places now: ${allPlaces(s.entry).join(', ')}.` }
        return keep({ entry: s.entry, cursor: place })
      }
      case 'clear': {
        if (!s.entry.length) return { ok: false, fix: 'The answer slot is already empty. Type with {"action":"press","key":"<key>"} or {"action":"write","text":"<answer>"}.' }
        return keep(empty())
      }
    }
    return { ok: false, fix: `A keypad has no action "${String(call.action)}". It has four: "press" (key), "write" (text), "cursor" (to) and "clear".` }
  },

  judge(q, s): Verdict | null {
    const entry = entryOf(s)
    if (entry.at !== 'ready') return null
    const same = sameForEveryValue(entry.node, targetOf(q))
    if (same.outcome === 'undecided') return { outcome: 'undecided', note: `${same.why} ${CANNOT_JUDGE}` }
    if (same.outcome === 'same') {
      const form = formTrouble(q.form, entry.node)
      if (form) return { outcome: 'wrong', note: namedMistake(q, entry.node, entry.text, true) ?? form }
      const note = rightNote(q, same)
      return note ? { outcome: 'right', note } : { outcome: 'right' }
    }
    return { outcome: 'wrong', note: namedMistake(q, entry.node, entry.text, false) ?? differenceInWords(same.witness) }
  },

  whyNoCheck(_q, s) {
    const entry = entryOf(s)
    if (entry.at === 'empty') return 'Type your answer first. Nothing is judged until you ask.'
    if (entry.at === 'unread') return `This does not read as maths yet. ${entry.why}`
    if (entry.at === 'tried') return 'This answer was already checked and is not right. Change it before you check again.'
    return 'Check when you are ready.'
  },

  // A wrong answer stays in the slot to be edited. It is remembered, so it cannot be checked twice.
  afterWrong(_q, s) {
    const text = asTyped(s.entry)
    const t = cursorLast(s.entry)
    return { entry: t.entry, cursor: t.cursor, tried: s.tried.includes(text) ? s.tried : [...s.tried, text] }
  },

  reveal(q, s) {
    const t = cursorLast(q.worked.shown)
    return { entry: t.entry, cursor: t.cursor, tried: s.tried }
  },

  answerInWords: q => (q.worked.shown.length ? `$${entryLatex(q.worked.shown)}$` : ''),

  nextStep(_q, s) {
    const entry = entryOf(s)
    if (entry.at === 'empty') return 'Type your answer.'
    if (entry.at === 'unread') return entry.why
    if (entry.at === 'tried') return 'Already checked, and not right. Change it.'
    return 'Check when you are ready.'
  },

  // Every named sentence, the sentences a right answer can get, the form's sentence, and the longest
  // a worked-out difference or an undecided check could say.
  everyNote(q) {
    const had = notesFor.get(q)
    if (had) return had
    const letters = q.worked.letters
    const far: Point = Object.fromEntries(letters.map(v => [v, { n: -10n, d: 1n }]))
    const long: Value = { is: 'exact', v: new Map([[1n, { n: -12345n, d: 678n }]]) }
    const notes = [
      ...q.mistakes.map(m => m.say),
      q.whyRight ?? '',
      [q.whyRight, holeInWords({ at: letters.length ? { [letters[0]!]: { n: -3n, d: 1n } } : {}, side: 'theirs' })].filter(Boolean).join(' '),
      differenceInWords({ at: far, mine: long, theirs: long }),
      differenceInWords({ at: {}, mine: { is: 'none' }, theirs: long }),
      `Your answer agrees with the answer at every point that was worked out, but that is not a proof that it always does, and none was found. ${CANNOT_JUDGE}`,
    ]
    for (const form of ['number', 'fraction', 'decimal', 'expanded'] as const) if (form === q.form) notes.push(formTrouble(form, { t: 'group', a: { t: 'letter', name: 'x' } }) ?? '', 'It is equal to the answer, but the fraction is not in its lowest terms.', 'It is equal to the answer, but some terms are alike: collect them into one.')
    const out = notes.filter(Boolean)
    notesFor.set(q, out)
    return out
  },
}

/** The inputs as JSON Schema, for a catalogue, a prompt or a tool definition. */
export const keypadJsonSchema = () => z.toJSONSchema(KeypadInput, { io: 'input' })
