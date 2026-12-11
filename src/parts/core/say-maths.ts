// Maths put into plain words, for the name a screen reader is given for a tile or a slot. This is a
// reader-out, not a maths engine: it knows a few common shapes and spells the rest out as written.

const SIGN_WORDS: Record<string, string> = {
  '+': 'plus',
  '-': 'minus',
  '\\times': 'times',
  '\\cdot': 'times',
  '\\div': 'divided by',
  '(': 'open bracket',
  ')': 'close bracket',
}

/** "x^2 + \frac{1}{2}" becomes "x squared plus 1 over 2". */
export function mathsInWords(latex: string): string {
  const sign = SIGN_WORDS[latex.trim()]
  if (sign) return sign
  let s = latex
  // Inner shapes first, a few times over, so a fraction inside a root is reached.
  for (let i = 0; i < 4; i++) {
    s = s
      .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, ' $1 over $2 ')
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, ' the root of $1 ')
      .replace(/\^\s*(?:\{2\}|2(?!\d))/g, ' squared ')
      .replace(/\^\s*(?:\{3\}|3(?!\d))/g, ' cubed ')
      .replace(/\^\s*\{([^{}]*)\}/g, ' to the power $1 ')
  }
  s = s
    .replace(/\^\s*(\w)/g, ' to the power $1 ')
    .replace(/\\times|\\cdot/g, ' times ')
    .replace(/\\div/g, ' divided by ')
    .replace(/\\ln/g, ' the natural log of ')
    .replace(/\\left|\\right|\\,|\\;|\\!/g, ' ')
    .replace(/\+/g, ' plus ')
    .replace(/-/g, ' minus ')
    .replace(/=/g, ' equals ')
    .replace(/\(/g, ' open bracket ')
    .replace(/\)/g, ' close bracket ')
    .replace(/\\([a-zA-Z]+)/g, ' $1 ')
    .replace(/[{}\\]/g, ' ')
  return s.replace(/\s+/g, ' ').trim()
}
