// Where tiles questions are checked: this is the one door through which the maths library reaches
// the kind. Import this file wherever an author's question is checked (a build step, a test, a tool
// an AI calls). A page that only plays questions that were already checked does not import it, and
// so does not carry the library.
import { checkInput } from '../parts/core/check-input.js'
import type { Checked } from '../parts/core/check-input.js'
import { buildFromTiles, setSolver } from '../parts/build-from-tiles/declaration.js'
import type { BuildFromTilesInput } from '../parts/build-from-tiles/declaration.js'
import { solver } from './solve.js'

setSolver(solver)

/** Check an author's tiles question and work it out. The result carries the table a page plays from. */
export const checkTiles = (raw: unknown): Checked<BuildFromTilesInput> => checkInput(buildFromTiles, raw)
