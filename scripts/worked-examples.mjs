// Regenerates src/parts/worked-examples.ts from the kinds' own examples. Run after `npm run build`.
import { writeFileSync } from 'node:fs'
import { workPage } from '../dist/work/index.js'
import { examples as keypad } from '../dist/parts/keypad/examples.js'
import { examples as tiles } from '../dist/parts/build-from-tiles/examples.js'

const out = {}
for (const [kind, list, id] of [['keypad', keypad, 'pencils'], ['build-from-tiles', tiles, 'brackets']]) {
  const result = workPage(kind, list.find(example => example.id === id).input)
  if (!result.ok) throw new Error(`${kind} ${id}: ${result.fixes.join(' ')}`)
  out[kind] = result.input
}
const head = [
  '// Worked out by this package\'s own checker (src/work), from the kinds\' own examples. Regenerate with',
  '// `node scripts/worked-examples.mjs` after a kind\'s rules change.',
].join('\n')
writeFileSync(new URL('../src/parts/worked-examples.ts', import.meta.url), `${head}\nexport const WORKED_EXAMPLES: Record<'keypad' | 'build-from-tiles', unknown> = ${JSON.stringify(out, null, 2)}\n`)
console.log('wrote src/parts/worked-examples.ts')
