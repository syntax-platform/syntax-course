// The examples that live with the kind. Every question here is our own writing.
// No example states an answer: the piece works each one out. The last three are mistakes an author
// would make, kept so the messages they get can be seen.
import type { Example } from '../core/example.js'

export const examples: Example[] = [
  {
    id: 'brackets',
    title: 'Brackets',
    shows: 'The plain case: two spaces, five tiles, two named mistakes and a reason for the right answer.',
    input: {
      prompt: 'Multiply out the bracket. Put a tile in each space so both sides are equal.',
      line: '3(x + 4) = ? x + ?',
      tiles: ['3', '4', '7', '12', '1'],
      mistakes: [
        { tiles: ['3', '4'], say: 'The 3 outside multiplies both parts of the bracket: the $x$ and the 4.' },
        { tiles: ['3', '7'], say: 'That adds 3 and 4. The 3 outside multiplies the 4.' },
      ],
      whyRight: '$3 \\times x$ is $3x$, and $3 \\times 4$ is $12$.',
    },
  },
  {
    id: 'signs',
    title: 'Signs as tiles',
    shows: 'Signs are tiles too, so the order of working is the question. Four placings are right, and a line that is not maths cannot be checked.',
    input: {
      prompt: 'Use every tile to build a line worth 14.',
      line: '? ? ? ? ? = 14',
      tiles: ['2', '3', '4', '+', '\\times'],
      mistakes: [
        { tiles: ['2', '\\times', '3', '+', '4'], say: 'That makes 10. Multiplying comes before adding, so choose with care what gets multiplied.' },
        { tiles: ['4', '+', '2', '\\times', '3'], say: 'That makes 10: the multiplying is done first, so it is $4 + 6$.' },
      ],
      whyRight: 'Multiplying comes first: $3 \\times 4$ is 12, and 2 more makes 14.',
    },
  },
  {
    id: 'chart',
    title: 'With a chart',
    shows: 'A figure above the line. The numbers on the tiles are read off the chart.',
    input: {
      prompt: 'A stall sold cups of tea on four days. Build the total for its two busiest days.',
      figure: {
        type: 'bars',
        title: 'Cups of tea sold',
        unit: 'cups',
        bars: [
          { label: 'Mon', value: 12 },
          { label: 'Tue', value: 18 },
          { label: 'Wed', value: 23 },
          { label: 'Thu', value: 9 },
        ],
      },
      line: '? + ? = 41',
      tiles: ['12', '18', '23', '9'],
      mistakes: [{ tiles: ['12', '23'], say: 'Monday was not one of the two busiest days. Look for the two tallest bars.' }],
      whyRight: 'The two tallest bars are Tuesday and Wednesday: $18 + 23 = 41$.',
    },
  },
  {
    id: 'words',
    title: 'From words',
    shows: 'The line has no "=" sign. What it must equal is given as a meaning and never shown, and any placing that means the same is right.',
    input: {
      prompt: 'Build "three more than twice a number $n$".',
      line: '? ? ? ?',
      equalTo: '2n + 3',
      tiles: ['2', 'n', '+', '3', '-'],
      mistakes: [
        { tiles: ['3', 'n', '+', '2'], say: 'That is two more than three times the number. Which number is doubled?' },
        { tiles: ['2', 'n', '-', '3'], say: 'That is three less than twice the number. "More than" adds.' },
      ],
      whyRight: 'Twice the number is $2n$, and three more is $2n + 3$.',
    },
  },
  {
    id: 'copies',
    title: 'A tile used twice',
    shows: 'Tiles stay in the tray, so one can fill two spaces.',
    input: {
      prompt: 'Factor the right side. A tile can be used more than once.',
      line: '(x + ?)(x + ?) = x^2 + 6x + 9',
      tiles: ['2', '3', '6', '9'],
      copies: 'any',
      mistakes: [
        { tiles: ['6', '9'], say: 'Those are the numbers you are aiming for. Look for a pair whose sum is 6 and whose product is 9.' },
        { tiles: ['9', '6'], say: 'Those are the numbers you are aiming for. Look for a pair whose sum is 6 and whose product is 9.' },
      ],
      whyRight: '$3 + 3 = 6$ and $3 \\times 3 = 9$.',
    },
  },
  {
    id: 'hole',
    title: 'Equal but for one value',
    shows: 'The right answer leaves one value of $x$ where a side has no value. That is said, not dropped.',
    input: {
      prompt: 'Which tile makes both sides equal?',
      line: '(x^2 - 9) \\div ? = x + 3',
      tiles: ['x - 3', 'x + 3', 'x', '3'],
      mistakes: [{ tiles: ['x + 3'], say: 'Dividing by $x + 3$ leaves $x - 3$. You want $x + 3$ left over.' }],
      whyRight: '$x^2 - 9$ is $(x - 3)(x + 3)$.',
    },
  },
  {
    id: 'fewest',
    title: 'Fewest',
    shows: 'The fewest a question can have: one space and two tiles. Nothing is named; the wrong tile still gets a sentence.',
    input: {
      prompt: 'Which tile makes this true?',
      line: '7 \\times ? = 56',
      tiles: ['8', '9'],
    },
  },
  {
    id: 'most',
    title: 'Most',
    shows: 'Six spaces, the most a line can have, with every tile used and the right side of the line to be built too.',
    input: {
      prompt: 'Multiply out the brackets. Use every tile.',
      line: '(? x + ?)(x + ?) = ? x^2 + ? x + ?',
      tiles: ['2', '3', '1', '2', '5', '3'],
      mistakes: [{ tiles: ['2', '3', '1', '2', '3', '5'], say: 'The middle part comes from two products: $2x \\times 1$ and $3 \\times x$.' }],
      whyRight: '$2x \\times x$ is $2x^2$, the middle is $2x + 3x$, and $3 \\times 1$ is 3.',
    },
  },
  {
    id: 'typed-answer',
    title: 'A mistake',
    shows: 'The author typed an answer. This kind has no place for one.',
    input: {
      prompt: 'Multiply out the bracket.',
      line: '2(x + 3) = ? x + ?',
      tiles: ['2', '3', '5', '6'],
      answer: ['2', '5'],
    },
  },
  {
    id: 'no-answer',
    title: 'Mistake two',
    shows: 'The tile that makes the line true was left out, and a named mistake is in fact right.',
    input: {
      prompt: 'Multiply out the bracket.',
      line: '2(x + 3) = ? x + ?',
      tiles: ['2', '3', '5'],
      mistakes: [{ tiles: ['2', '6'], say: 'The 2 multiplies the 3 as well.' }],
    },
  },
  {
    id: 'cannot-judge',
    title: 'Mistake three',
    shows: 'One placing can be judged neither right nor wrong, so the question is refused before a learner meets it.',
    input: {
      prompt: 'Which tile is equal to the left side?',
      line: '\\sqrt{x}\\sqrt{x + 1} = ?',
      tiles: ['\\sqrt{x^2 + x}', 'x + 1', 'x'],
    },
  },
]
