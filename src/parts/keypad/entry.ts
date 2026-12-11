// What a learner has typed into the answer slot, and the cursor in it. Plain data, so a program
// can read it and a test can build it.
//
// The entry is a row of items. An item is one character (a digit, a point, a letter, a sign or a
// bracket) or a box with rows of its own: a fraction (a top row and a bottom row), a power (one
// raised row, which applies to whatever stands before it) or a square root (one row inside).
// The cursor is a place between two items in one row: which row (the path down through boxes) and
// how many items stand before it.
//
// Why a row of boxes and not plain text: the slot shows typeset maths as it is typed, and a
// learner who presses "fraction" expects to land in the bottom of a fraction, not to type a slash.
// Why the cursor moves item by item in reading order (into a box, through its rows, out again):
// the left and right keys are the only way round on a touch screen, so every place must be
// reachable with them alone, and one press must always move one place.

export type Char = string
export interface Box {
  box: 'fraction' | 'power' | 'root'
  /** fraction: [top, bottom]; power: [raised]; root: [inside]. */
  rows: Item[][]
}
export type Item = Char | Box
export type Row = Item[]

export interface Cursor {
  /** Pairs of (item index, row index) leading down through boxes. Empty: the main row. */
  path: number[]
  /** How many items of that row stand before the cursor. */
  at: number
}

export interface Typed {
  entry: Row
  cursor: Cursor
}

export const isBox = (item: Item | undefined): item is Box => typeof item === 'object' && item !== null
export const TIMES = '×'
export const DIVIDE = '÷'
export const SIGN_CHARS = ['+', '-', TIMES, DIVIDE] as const
const SIGN_SET = new Set<string>(SIGN_CHARS)
export const isSignChar = (c: Item | undefined) => typeof c === 'string' && SIGN_SET.has(c)
const isDigit = (c: Item | undefined) => typeof c === 'string' && /^[0-9.]$/.test(c)
export const isLetter = (c: Item | undefined) => typeof c === 'string' && /^[a-zA-Z]$/.test(c)

export const empty = (): Typed => ({ entry: [], cursor: { path: [], at: 0 } })
export const cursorLast = (entry: Row): Typed => ({ entry, cursor: { path: [], at: entry.length } })

// ---- Finding a row by its path, and changing one without changing the rest -------------------

export function rowAt(entry: Row, path: readonly number[]): Row {
  let row = entry
  for (let i = 0; i < path.length; i += 2) {
    const box = row[path[i]!]
    if (!isBox(box)) throw new Error('A cursor path that does not lead to a box.')
    row = box.rows[path[i + 1]!]!
  }
  return row
}

/** A copy of the entry with the row at this path replaced. Every other row is shared, not copied. */
function withRow(entry: Row, path: readonly number[], row: Row): Row {
  if (!path.length) return row
  const [i, r, ...rest] = path as [number, number, ...number[]]
  const box = entry[i] as Box
  const rows = box.rows.map((old, k) => (k === r ? withRow(old, rest, row) : old))
  return entry.map((item, k) => (k === i ? { box: box.box, rows } : item))
}

/** Whether a box has nothing in any of its rows. */
const hollow = (box: Box) => box.rows.every(r => r.length === 0)

// ---- Editing ---------------------------------------------------------------------------------

function insert(t: Typed, items: Item[], cursorInto?: { offset: number; row: number }): Typed {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  const next = [...row.slice(0, at), ...items, ...row.slice(at)]
  const entry = withRow(t.entry, path, next)
  if (cursorInto) return { entry, cursor: { path: [...path, at + cursorInto.offset, cursorInto.row], at: 0 } }
  return { entry, cursor: { path, at: at + items.length } }
}

export const typeChar = (t: Typed, c: Char): Typed => insert(t, [c])

/**
 * Where the thing just before the cursor starts: a run of digits and letters (with any power or
 * root boxes inside the run), or one bracketed group with its powers. It is what a fraction takes
 * as its top. -1 when nothing suitable stands there.
 */
export function operandStart(row: Row, at: number): number {
  let i = at
  // Powers belong to what stands before them.
  while (i > 0 && isBox(row[i - 1]) && (row[i - 1] as Box).box === 'power') i--
  if (i > 0 && row[i - 1] === ')') {
    let depth = 0
    for (let k = i - 1; k >= 0; k--) {
      if (row[k] === ')') depth++
      else if (row[k] === '(' && --depth === 0) return k
    }
    return -1
  }
  let k = i
  while (k > 0) {
    const before = row[k - 1]
    if (isDigit(before) || isLetter(before) || (isBox(before) && before.box !== 'fraction')) k--
    else break
  }
  return k < at ? k : -1
}

/** The fraction key: what stands just before the cursor becomes the top, and the cursor goes to the bottom. */
export function makeFraction(t: Typed): Typed {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  const from = operandStart(row, at)
  if (from < 0) return insert(t, [{ box: 'fraction', rows: [[], []] }], { offset: 0, row: 0 })
  const top = row.slice(from, at)
  const next = [...row.slice(0, from), { box: 'fraction' as const, rows: [top, []] }, ...row.slice(at)]
  return { entry: withRow(t.entry, path, next), cursor: { path: [...path, from, 1], at: 0 } }
}

export const makePower = (t: Typed): Typed => insert(t, [{ box: 'power', rows: [[]] }], { offset: 0, row: 0 })
export const makeRoot = (t: Typed): Typed => insert(t, [{ box: 'root', rows: [[]] }], { offset: 0, row: 0 })

/** The box the cursor is in, the row index it is in, and where that box stands in its own row. */
function parentOf(c: Cursor) {
  const path = c.path.slice(0, -2)
  const index = c.path[c.path.length - 2]!
  const row = c.path[c.path.length - 1]!
  return { path, index, row }
}

export function left(t: Typed): Typed {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  if (at > 0) {
    const before = row[at - 1]
    if (isBox(before)) return { entry: t.entry, cursor: { path: [...path, at - 1, before.rows.length - 1], at: before.rows[before.rows.length - 1]!.length } }
    return { entry: t.entry, cursor: { path, at: at - 1 } }
  }
  if (!path.length) return t
  const p = parentOf(t.cursor)
  if (p.row > 0) return { entry: t.entry, cursor: { path: [...p.path, p.index, p.row - 1], at: rowAt(t.entry, [...p.path, p.index, p.row - 1]).length } }
  return { entry: t.entry, cursor: { path: p.path, at: p.index } }
}

export function right(t: Typed): Typed {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  if (at < row.length) {
    const next = row[at]
    if (isBox(next)) return { entry: t.entry, cursor: { path: [...path, at, 0], at: 0 } }
    return { entry: t.entry, cursor: { path, at: at + 1 } }
  }
  if (!path.length) return t
  const p = parentOf(t.cursor)
  const box = rowAt(t.entry, p.path)[p.index] as Box
  if (p.row < box.rows.length - 1) return { entry: t.entry, cursor: { path: [...p.path, p.index, p.row + 1], at: 0 } }
  return { entry: t.entry, cursor: { path: p.path, at: p.index + 1 } }
}

/** Up and down move between the top and bottom of a fraction; out of a power, down leaves it. */
export function betweenRows(t: Typed, way: 'up' | 'down'): Typed {
  for (let depth = t.cursor.path.length; depth >= 2; depth -= 2) {
    const path = t.cursor.path.slice(0, depth - 2)
    const index = t.cursor.path[depth - 2]!
    const r = t.cursor.path[depth - 1]!
    const box = rowAt(t.entry, path)[index] as Box
    if (box.box === 'fraction' && ((way === 'down' && r === 0) || (way === 'up' && r === 1))) {
      const to = way === 'down' ? 1 : 0
      return { entry: t.entry, cursor: { path: [...path, index, to], at: Math.min(t.cursor.at, box.rows[to]!.length) } }
    }
    if (box.box === 'power' && way === 'down') return { entry: t.entry, cursor: { path, at: index + 1 } }
  }
  return t
}

export const home = (t: Typed): Typed => ({ entry: t.entry, cursor: { path: t.cursor.path, at: 0 } })
export const end = (t: Typed): Typed => ({ entry: t.entry, cursor: { path: t.cursor.path, at: rowAt(t.entry, t.cursor.path).length } })

/**
 * Delete, the key on the keypad: takes away what stands before the cursor. A box is never taken
 * away with things inside it: the cursor goes into it, so what is deleted is always seen first.
 * At the start of a box's first row, an empty box is taken away; a box that still holds something
 * is left, and the cursor steps out in front of it.
 */
export function backspace(t: Typed): Typed {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  if (at > 0) {
    const before = row[at - 1]!
    if (isBox(before) && !hollow(before)) return left(t)
    return { entry: withRow(t.entry, path, [...row.slice(0, at - 1), ...row.slice(at)]), cursor: { path, at: at - 1 } }
  }
  if (!path.length) return t
  const p = parentOf(t.cursor)
  if (p.row > 0) return left(t)
  const outer = rowAt(t.entry, p.path)
  const box = outer[p.index] as Box
  if (hollow(box)) return { entry: withRow(t.entry, p.path, [...outer.slice(0, p.index), ...outer.slice(p.index + 1)]), cursor: { path: p.path, at: p.index } }
  return { entry: t.entry, cursor: { path: p.path, at: p.index } }
}

/** Delete forward (the Delete key of a physical keyboard): the same rule, looking after the cursor. */
export function deleteAhead(t: Typed): Typed {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  if (at < row.length) {
    const next = row[at]!
    if (isBox(next) && !hollow(next)) return right(t)
    return { entry: withRow(t.entry, path, [...row.slice(0, at), ...row.slice(at + 1)]), cursor: { path, at } }
  }
  if (!path.length) return t
  const p = parentOf(t.cursor)
  const outer = rowAt(t.entry, p.path)
  const box = outer[p.index] as Box
  if (p.row < box.rows.length - 1) return right(t)
  if (hollow(box)) return { entry: withRow(t.entry, p.path, [...outer.slice(0, p.index), ...outer.slice(p.index + 1)]), cursor: { path: p.path, at: p.index } }
  return { entry: t.entry, cursor: { path: p.path, at: p.index + 1 } }
}

/** A cursor place written as text: the path and the count, joined by points ("3" in the main row, "1.0.2" inside a box). */
export const placeName = (c: Cursor): string => [...c.path, c.at].join('.')
export function placeOf(name: string): Cursor | null {
  if (!/^\d+(\.\d+)*$/.test(name)) return null
  const numbers = name.split('.').map(Number)
  return { path: numbers.slice(0, -1), at: numbers[numbers.length - 1]! }
}

/** Every place the cursor can stand, in reading order. */
export function allPlaces(row: Row, path: number[] = []): string[] {
  const out: string[] = []
  row.forEach((item, k) => {
    out.push(placeName({ path, at: k }))
    if (isBox(item)) item.rows.forEach((r, j) => out.push(...allPlaces(r, [...path, k, j])))
  })
  out.push(placeName({ path, at: row.length }))
  return out
}

/** Whether the cursor points at a real place in the entry. A program may hand one in. */
export function cursorFits(entry: Row, c: Cursor): boolean {
  try {
    if (c.path.length % 2) return false
    for (let i = 0; i < c.path.length; i += 2) {
      const box = rowAt(entry, c.path.slice(0, i))[c.path[i]!]
      if (!isBox(box) || c.path[i + 1]! < 0 || c.path[i + 1]! >= box.rows.length) return false
    }
    return Number.isInteger(c.at) && c.at >= 0 && c.at <= rowAt(entry, c.path).length
  } catch {
    return false
  }
}

// ---- Reading typed text into an entry --------------------------------------------------------

/**
 * Text as a person types it on a keyboard, or as LaTeX, read into an entry. Both are taken, so an
 * author can write "\frac{3}{4}" and a program can write "3/4":
 *   digits, a point, letters, + - * × ÷ : ( ), and a space anywhere;
 *   a/b, where each side is a run of digits and letters ("1/2x" is 1 over 2x) or one bracketed group,
 *     whose brackets are dropped: "(x+1)/2";
 *   a^b, where b is one digit, one letter, a bracketed group or {…};
 *   sqrt(…), \sqrt{…}, \frac{…}{…}, \times, \cdot, \div, \left( and \right).
 * Throws an Error whose message says what could not be read.
 */
export function readTyped(text: string): Row {
  let i = 0
  const src = text.replace(/−/g, '-')

  const fail = (what: string): never => { throw new Error(`${what} (at character ${i + 1} of "${text}").`) }
  const skip = () => { while (i < src.length && /\s/.test(src[i]!)) i++ }

  /** A {…} group as a row. */
  function braced(): Row {
    skip()
    if (src[i] !== '{') fail('Expected "{"')
    i++
    const row = readRow('}')
    i++
    return row
  }
  /** The row inside a bracketed group, brackets dropped. */
  function bracketed(): Row {
    i++ // past "("
    const row = readRow(')')
    i++
    return row
  }
  /** What follows "/" or "^": a run (of digits and letters after "/", of digits or one letter after "^"), a bracketed or braced group, or a root. */
  function operand(forFraction: boolean): Row {
    skip()
    const c = src[i]
    if (c === undefined) fail('Something is missing at the end')
    if (c === '(') return bracketed()
    if (c === '{') return braced()
    if (src.startsWith('sqrt', i) || c === '\\') {
      const out: Row = []
      readCommand(out)
      if (!isBox(out[0])) fail('Expected a number, a letter or a bracket')
      return out
    }
    const out: Row = []
    if (!forFraction && c === '-') { out.push('-'); i++ }
    const allowed = forFraction ? /[0-9.a-zA-Z]/ : /[0-9.]/
    while (i < src.length && allowed.test(src[i]!) && !src.startsWith('sqrt', i)) out.push(src[i++]!)
    const filled = () => out.some(x => x !== '-')
    if (!forFraction && !filled() && /[a-zA-Z]/.test(src[i] ?? '')) out.push(src[i++]!)
    if (!filled()) fail('Expected a number, a letter or a bracket')
    return out
  }
  /** A backslash command or "sqrt(", added to the row. */
  function readCommand(out: Row) {
    if (src.startsWith('sqrt', i)) {
      i += 4
      skip()
      if (src[i] !== '(') fail('Expected "(" after sqrt')
      out.push({ box: 'root', rows: [bracketed()] })
      return
    }
    const name = /^\\([a-zA-Z]+|.)/.exec(src.slice(i))?.[1] ?? fail('A lone backslash')
    i += name.length + 1
    switch (name) {
      case 'frac': case 'dfrac': case 'tfrac': {
        const top = braced()
        out.push({ box: 'fraction', rows: [top, braced()] })
        return
      }
      case 'sqrt': out.push({ box: 'root', rows: [braced()] }); return
      case 'times': case 'cdot': out.push(TIMES); return
      case 'div': out.push(DIVIDE); return
      case 'left': case 'right': case ',': case ';': case '!': case ' ': return
      default: fail(`"\\${name}" is not one of the things a keypad answer can hold`)
    }
  }
  function readRow(close: ')' | '}' | null): Row {
    const out: Row = []
    while (true) {
      const from = i
      skip()
      if (i >= src.length) {
        if (close) fail(close === ')' ? 'A bracket is opened and never closed' : 'A "{" is never closed')
        return out
      }
      const c = src[i]!
      // "1 2" is not twelve, and "2 . 5" is not two and a half: a space never joins a number.
      if (i > from && /[0-9.]/.test(c) && typeof out[out.length - 1] === 'string' && /[0-9.]/.test(out[out.length - 1] as string)) fail('A space between two parts of a number')
      if (c === close) return out
      if (c === '}') fail('An unexpected "}"')
      if (/[0-9.a-zA-Z]/.test(c) && !src.startsWith('sqrt', i)) { out.push(c); i++; continue }
      if (c === '+' || c === '-') { out.push(c); i++; continue }
      if (c === '*' || c === TIMES) { out.push(TIMES); i++; continue }
      if (c === ':' || c === DIVIDE) { out.push(DIVIDE); i++; continue }
      if (c === '(') {
        // Brackets typed in the text stay in the entry: they are part of what was written.
        i++
        out.push('(', ...readRow(')'), ')')
        i++
        continue
      }
      if (c === ')') { out.push(')'); i++; continue }
      if (c === '{') {
        // A braced group is one piece, as in LaTeX: kept in brackets when it holds more than one thing.
        const inner = braced()
        out.push(...(inner.length === 1 || inner.every(isDigit) ? inner : ['(', ...inner, ')']))
        continue
      }
      if (c === '/') {
        i++
        const from = operandStart(out, out.length)
        if (from < 0) fail('"/" with nothing before it')
        let top = out.splice(from)
        // One bracketed group as the top: its brackets are dropped, as they only marked the group.
        if (top[0] === '(' && top[top.length - 1] === ')' && operandStart(top, top.length) === 0) top = top.slice(1, -1)
        out.push({ box: 'fraction', rows: [top, operand(true)] })
        continue
      }
      if (c === '^') {
        i++
        out.push({ box: 'power', rows: [operand(false)] })
        continue
      }
      if (c === '\\' || c === 's') { readCommand(out); continue }
      fail(`"${c}" cannot be typed`)
    }
  }
  const row = readRow(null)
  return row
}

// ---- Writing an entry out --------------------------------------------------------------------

const runOnly = (row: Row) => row.length > 0 && row.every(x => isDigit(x) || isLetter(x))

/** The entry as plain typed text, the form readTyped takes back: "3x+12", "(x+1)/2", "2^(n+1)", "sqrt(8)". */
export function asTyped(row: Row): string {
  return row
    .map(item => {
      if (!isBox(item)) return item === TIMES ? '*' : item === DIVIDE ? ':' : item
      const [a = [], b = []] = item.rows
      const wrap = (r: Row) => (runOnly(r) ? asTyped(r) : `(${asTyped(r)})`)
      if (item.box === 'fraction') return `${wrap(a)}/${wrap(b)}`
      if (item.box === 'power') return `^${a.length === 1 && !isBox(a[0]) ? asTyped(a) : `(${asTyped(a)})`}`
      return `sqrt(${asTyped(a)})`
    })
    .join('')
}

export interface LatexMarks {
  /** Where the cursor is drawn, or null for none. */
  cursor: Cursor | null
  /** Put each item's place on it, so a press on the drawing can find the nearest place. */
  places: boolean
}

const CHAR_LATEX: Record<string, string> = { [TIMES]: '\\times ', [DIVIDE]: '\\div ', '(': '(', ')': ')' }

/**
 * The entry as LaTeX. With marks, an empty row is drawn as a dashed box (which can be pressed to go
 * into it), the cursor as a thin bar of no width, and every digit, letter and box carries its place
 * so a press on the drawing can find the nearest one. Signs carry no place: wrapping them would
 * lose the space the typesetter puts round them. Without marks, it is plain LaTeX for showing.
 */
export function entryLatex(row: Row, marks: LatexMarks | null = null, path: number[] = []): string {
  const here = marks?.cursor && marks.cursor.path.length === path.length && marks.cursor.path.every((v, k) => v === path[k]) ? marks.cursor.at : -1
  const caret = '\\htmlClass{sx-caret}{\\vphantom{8}}'
  const place = (k: number, piece: string) => (marks?.places ? `\\htmlData{place=${[...path, k].join('.')}}{${piece}}` : piece)
  let out = ''
  row.forEach((item, k) => {
    if (k === here) out += caret
    if (!isBox(item)) {
      out += isSignChar(item) || item === '(' || item === ')' ? CHAR_LATEX[item] ?? item : place(k, CHAR_LATEX[item] ?? item)
      return
    }
    const inner = item.rows.map((r, j) => {
      const body = entryLatex(r, marks, [...path, k, j])
      if (r.length) return body
      if (!marks) return '\\square'
      return `\\htmlClass{sx-hole}{\\htmlData{row=${[...path, k, j].join('.')}}{${body}\\phantom{0}}}`
    })
    if (item.box === 'power') {
      // A power hangs on what stands before it, so its place goes on what it raises, not round it.
      const base = k === 0 || isSignChar(row[k - 1]) || row[k - 1] === '(' ? '{}' : ''
      out += `${base}^{${marks?.places ? `\\htmlData{place=${[...path, k].join('.')}}{${inner[0]}}` : inner[0]}}`
      return
    }
    out += place(k, item.box === 'fraction' ? `\\frac{${inner[0]}}{${inner[1]}}` : `\\sqrt{${inner[0]}}`)
  })
  if (here === row.length) out += caret
  return out
}

// ---- Saying an entry in words ----------------------------------------------------------------

const CHAR_WORDS: Record<string, string> = { '+': 'plus', '-': 'minus', [TIMES]: 'times', [DIVIDE]: 'divided by', '(': 'open bracket', ')': 'close bracket', '.': 'point' }

/** The entry read out: "3 x plus 12", "x plus 1 over 2", "2 to the power n plus 1, end of power". */
export function entryWords(row: Row): string {
  const words: string[] = []
  let run = ''
  const flush = () => { if (run) words.push(run); run = '' }
  for (const item of row) {
    if (typeof item === 'string' && /^[0-9]$/.test(item)) { run += item; continue }
    if (item === '.' && run) { run += '.'; continue }
    flush()
    if (!isBox(item)) { words.push(CHAR_WORDS[item] ?? item); continue }
    const [a = [], b = []] = item.rows
    const said = (r: Row) => (r.length ? entryWords(r) : 'blank')
    if (item.box === 'fraction') words.push(runOnly(a) && runOnly(b) ? `${said(a)} over ${said(b)}` : `fraction, ${said(a)}, over ${said(b)}, end of fraction`)
    else if (item.box === 'power') words.push(a.length === 1 && a[0] === '2' ? 'squared' : a.length === 1 && a[0] === '3' ? 'cubed' : a.length === 1 ? `to the power ${said(a)}` : `to the power ${said(a)}, end of power`)
    else words.push(runOnly(a) ? `the root of ${said(a)}` : `the root of ${said(a)}, end of root`)
  }
  flush()
  return words.join(' ')
}

/** Where the cursor is, in words: "at the end", "after 3, in the bottom of the fraction". */
export function cursorWords(t: Typed): string {
  const { path, at } = t.cursor
  const row = rowAt(t.entry, path)
  let where: string
  if (!row.length) where = 'in an empty place'
  else if (at === 0) where = 'at the start'
  else if (at === row.length && !path.length) where = 'at the end'
  else {
    const before = row[at - 1]!
    where = `after ${isBox(before) ? (before.box === 'fraction' ? 'the fraction' : before.box === 'power' ? 'the power' : 'the root') : CHAR_WORDS[before] ?? before}`
  }
  if (!path.length) return where
  const p = parentOf(t.cursor)
  const box = rowAt(t.entry, p.path)[p.index] as Box
  const inside = box.box === 'fraction' ? (p.row === 0 ? 'in the top of the fraction' : 'in the bottom of the fraction') : box.box === 'power' ? 'in the power' : 'under the root'
  return `${where}, ${inside}`
}

/** How many characters and boxes the entry holds, all rows counted. */
export function size(row: Row): number {
  return row.reduce((n, item) => n + 1 + (isBox(item) ? item.rows.reduce((m, r) => m + size(r), 0) : 0), 0)
}
