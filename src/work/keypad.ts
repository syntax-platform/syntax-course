// Where keypad questions are checked: the one door through which the maths library (by way of
// core/maths.ts, the only file that touches it) reaches the kind. Import this file wherever an
// author's question is checked (a build step, a test, a tool an AI calls). A page that only plays
// questions that were already checked does not import it, and so does not carry the library.
//
// The library does three things here, and only here:
//   1. It reads "sameAs" too, and its values are compared with this kind's own reading at three
//      points, so a question that the two would read differently is refused.
//   2. It multiplies out the maths, for an answer asked for "expanded".
//   3. It simplifies the maths, for an answer asked for in "any" form.
// The answer it gives is then read and proved equal by this kind's own rule (judge.ts), and put in
// the checked question. A wrong answer from the library cannot get through.
import { checkInput } from '../parts/core/check-input.js'
import type { Checked } from '../parts/core/check-input.js'
import { expanded, readMaths, simplified, valueAt } from './maths.js'
import { keypadEntry, setWorker } from '../parts/keypad/declaration.js'
import type { KeypadInput, Worker } from '../parts/keypad/declaration.js'

/** The library's LaTeX made into what this kind reads: its spacing and its "\cdot" are tidied. */
const tidy = (latex: string | null) => (latex === null ? null : latex.replace(/\\cdot/g, '\\times').replace(/\\[,;!]/g, '').replace(/\\left|\\right|\\mleft|\\mright/g, ''))

/** "-3/5" as LaTeX. */
const fractionLatex = (text: string) => {
  const [n = '0', d] = text.split('/')
  if (!d) return n
  return n.startsWith('-') ? `-\\frac{${n.slice(1)}}{${d}}` : `\\frac{${n}}{${d}}`
}

export const worker: Worker = {
  valueAt(latex, at) {
    const maths = readMaths(latex)
    if (!maths) return undefined
    const v = valueAt(maths, Object.fromEntries(Object.entries(at).map(([letter, t]) => [letter, fractionLatex(t)])))
    return v.real ? v.n : null
  },
  expand: latex => tidy(expanded(latex)),
  simplify: latex => tidy(simplified(latex)),
}

setWorker(worker)

/** Check an author's keypad question and work its answer out. The result carries what a page plays from. */
export const checkKeypad = (raw: unknown): Checked<KeypadInput> => checkInput(keypadEntry, raw)
