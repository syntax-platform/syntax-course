// Working questions out: the one entry that carries the maths library. A course file's keypad and
// tiles pages are written by an author without an answer; this fills in each page's "worked" part,
// the answer a page plays from, or says what to change. The CLI's `work` command and Canvas use it.
// A learner's page never imports it.
import type { Problem } from '../check.js'
import type { Checked } from '../parts/core/check-input.js'
import { checkKeypad } from './keypad.js'
import { checkTiles } from './tiles.js'

export { checkKeypad } from './keypad.js'
export { checkTiles } from './tiles.js'

const WORKERS: Record<string, (raw: unknown) => Checked<unknown>> = {
  keypad: checkKeypad,
  'build-from-tiles': checkTiles,
}

/** The page kinds whose questions are worked out here. */
export const WORKED_KINDS: readonly string[] = Object.keys(WORKERS)

export type Worked = { ok: true; input: unknown } | { ok: false; fixes: string[] }

/**
 * Work one page's question out. "worked" is always made again from what the author wrote, so a
 * hand-written or stale "worked" can never get through.
 */
export function workPage(kind: string, input: unknown): Worked {
  const check = WORKERS[kind]
  if (!check) return { ok: true, input }
  const written = input && typeof input === 'object' && !Array.isArray(input) ? { ...(input as Record<string, unknown>) } : input
  if (written && typeof written === 'object') delete (written as Record<string, unknown>).worked
  const result = check(written)
  return result.ok ? { ok: true, input: result.input } : { ok: false, fixes: result.fixes }
}

export interface WorkedCourse {
  /** The course with every keypad and tiles page worked out. Pages with problems are left as they were. */
  course: unknown
  /** How many pages were worked out. */
  worked: number
  problems: Problem[]
}

/** Work out every keypad and tiles page of a course document, read as plain data. */
export function workCourse(input: unknown): WorkedCourse {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { course: input, worked: 0, problems: [{ at: '(the course)', message: 'A course is one JSON object. Start from `syntax-course new`.' }] }
  }
  const course = structuredClone(input) as { lessons?: unknown }
  const problems: Problem[] = []
  let worked = 0
  const lessons = Array.isArray(course.lessons) ? course.lessons : []
  lessons.forEach((lesson, li) => {
    const pages = lesson && typeof lesson === 'object' && Array.isArray((lesson as { pages?: unknown }).pages) ? (lesson as { pages: unknown[] }).pages : []
    pages.forEach((page, pi) => {
      if (!page || typeof page !== 'object') return
      const { kind, input: pageInput } = page as { kind?: unknown; input?: unknown }
      if (typeof kind !== 'string' || !WORKERS[kind]) return
      const result = workPage(kind, pageInput)
      if (result.ok) {
        ;(page as { input: unknown }).input = result.input
        worked += 1
      } else {
        for (const fix of result.fixes) problems.push({ at: `lessons[${li}].pages[${pi}].input`, message: fix })
      }
    })
  })
  return { course, worked, problems }
}
