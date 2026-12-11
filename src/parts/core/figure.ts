// A figure that sits above a control. Today two simple ones exist, both drawn by our own code. The
// slot is the point: when the graph and the other kinds that only show are rebuilt, they go here.
import { z } from 'zod'

const Bars = z.strictObject({
  type: z.literal('bars'),
  title: z.string().min(1).max(80).describe('What the chart shows, in a few words. It is read out to a screen reader.'),
  unit: z.string().max(16).optional().describe('The unit of the values, such as "cups" or "km". Optional.'),
  bars: z
    .array(z.strictObject({
      label: z.string().min(1).max(12).describe('The name under the bar, 12 characters at most.'),
      value: z.number().min(0).describe('The height of the bar. Zero or more.'),
    }))
    .min(2, 'A bar chart needs at least 2 bars.')
    .max(8, 'A bar chart takes at most 8 bars.')
    .describe('The bars, left to right.'),
}).describe('A small bar chart.')

const Code = z.strictObject({
  type: z.literal('code'),
  code: z.string().min(1).max(600).describe('The program text, with its line breaks. 600 characters at most.'),
}).describe('A block of program code to read.')

export const Figure = z.discriminatedUnion('type', [Bars, Code])
export type Figure = z.infer<typeof Figure>

/** The figure in words, for a screen reader. */
export function figureInWords(figure: Figure): string {
  if (figure.type === 'code') return 'Program code'
  const unit = figure.unit ? ` ${figure.unit}` : ''
  return `Bar chart: ${figure.title}. ${figure.bars.map(b => `${b.label} ${b.value}${unit}`).join(', ')}.`
}
