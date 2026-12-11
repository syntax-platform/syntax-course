// The question parts as course page kinds: keypad and build-from-tiles, framework-free. Each part is
// declared once (its declaration file); this entry reads that declaration into the course core's
// shape, so the checker, the JSON Schema and the kind reference all come from the same place.
// It carries no maths library: a page plays a question that `work` already worked out.
import { z } from 'zod'
import { builtInKinds, KindRegistry, type KindDeclaration } from '../kinds.js'
import type { Kind } from './core/contract.js'
import { buildFromTiles } from './build-from-tiles/declaration.js'
import { keypadEntry } from './keypad/declaration.js'
import { WORKED_EXAMPLES } from './worked-examples.js'

export * from './core/contract.js'
export * from './core/problem.js'
export { checkInput, type Checked } from './core/check-input.js'
export type { Example } from './core/example.js'
export { Figure } from './core/figure.js'
export { buildFromTiles } from './build-from-tiles/declaration.js'
export type { BuildFromTilesInput, TilesState } from './build-from-tiles/declaration.js'
export { keypadEntry } from './keypad/declaration.js'
export type { KeypadInput, KeypadState } from './keypad/declaration.js'
export { WORKED_EXAMPLES } from './worked-examples.js'

/** Each page kind name and the part that plays it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const PART_KINDS: Readonly<Record<'keypad' | 'build-from-tiles', Kind<any, any>>> = {
  keypad: keypadEntry,
  'build-from-tiles': buildFromTiles,
}

export const NOT_WORKED =
  'This question has not been worked out. A keypad or tiles page carries its worked answer ("worked"). Run `syntax-course work <file>` to work every such page out; never write "worked" by hand.'

/**
 * The input a course page carries: what the author wrote plus "worked", the answer `work` worked
 * out. Checked without the maths library: the author's fields and that "worked" is there. Working
 * it out again is `work`'s job, not the page's.
 */
export function playedInput(authorInput: z.ZodType): z.ZodType {
  const inner = (authorInput as unknown as { in?: { shape?: z.ZodRawShape } }).in
  const shape = inner?.shape
  const worked = z.record(z.string(), z.unknown(), { error: NOT_WORKED })
  if (!shape) return z.looseObject({ worked })
  return z.strictObject({ ...shape, worked })
}

/** The part kinds, in the course core's shape. */
export function partKindDeclarations(): KindDeclaration[] {
  return (Object.keys(PART_KINDS) as (keyof typeof PART_KINDS)[]).map(kind => {
    const part = PART_KINDS[kind] as Kind<unknown, unknown>
    return {
      kind,
      purpose: part.purpose,
      input: playedInput(part.input as z.ZodType) as z.ZodType<unknown>,
      example: WORKED_EXAMPLES[kind],
      advice: [...part.notes.use, ...part.notes.avoid.map(line => line)],
    }
  })
}

/** Every page kind a course can use today: the core's own and the question parts. */
export function courseKinds(): KindRegistry {
  const kinds = builtInKinds()
  for (const declaration of partKindDeclarations()) kinds.register(declaration)
  return kinds
}
