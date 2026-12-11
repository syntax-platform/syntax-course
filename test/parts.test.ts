import { describe, expect, it } from 'vitest'
import { checkCourse } from '../src/check.js'
import { courseKinds, NOT_WORKED, WORKED_EXAMPLES } from '../src/parts/index.js'
import { examples as keypadExamples } from '../src/parts/keypad/examples.js'
import { workCourse, workPage } from '../src/work/index.js'

const pencils = keypadExamples.find(example => example.id === 'pencils')!.input

function courseWith(page: unknown) {
  return { schemaVersion: 1, kind: 'course', id: 'c', name: 'C', lessons: [{ id: 'l', name: 'L', pages: [page] }] }
}

describe('question parts as page kinds', () => {
  it('registers keypad and build-from-tiles beside the core kinds', () => {
    expect(courseKinds().names()).toEqual(['build-from-tiles', 'choose-one', 'graph', 'keypad', 'text'])
  })

  it('works a keypad question out, the same as the checked example', () => {
    const result = workCourse(courseWith({ id: 'q', kind: 'keypad', input: pencils }))
    expect(result.problems).toEqual([])
    expect(result.worked).toBe(1)
    const page = (result.course as any).lessons[0].pages[0]
    expect(page.input).toEqual(WORKED_EXAMPLES.keypad)
    expect(checkCourse(result.course, courseKinds()).ok).toBe(true)
  })

  it('refuses a page that was never worked out, naming the command', () => {
    const result = checkCourse(courseWith({ id: 'q', kind: 'keypad', input: pencils }), courseKinds())
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems.map(p => p.message)).toContain(NOT_WORKED)
  })

  it('makes "worked" again, so a hand-written one never gets through', () => {
    const result = workPage('keypad', { ...(pencils as object), worked: { shown: ['9', '9', '9'] } })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.input).toEqual(WORKED_EXAMPLES.keypad)
  })

  it('says what to change when the author typed an answer', () => {
    const result = workCourse(courseWith({ id: 'q', kind: 'keypad', input: { ...(pencils as object), answer: '216' } }))
    expect(result.worked).toBe(0)
    expect(result.problems[0]!.at).toBe('lessons[0].pages[0].input')
    expect(result.problems[0]!.message).toContain('"answer"')
  })
})
