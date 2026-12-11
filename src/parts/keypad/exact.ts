// Exact numbers for judging a typed answer on the learner's page, where the maths library is not
// loaded. A value is held exactly as a sum of rational numbers times square roots of whole numbers:
// 3/2 + 5 root 2 - root 6. Adding, taking away, multiplying, dividing, whole powers and the square
// root of a fraction all stay exact, so 1/root 2 and root 2 / 2 come out as the same number, and
// 0.1 + 0.2 is 3/10. Anything beyond that (a root of a root, a power that is not whole or a half)
// is said to be "not exact", and the judge works from decimals instead and never claims a proof.
//
// This is arithmetic, not a maths engine: it reads no text and knows no rules of algebra.

/** A fraction in lowest terms. The bottom is always above zero. */
export interface Ratio { n: bigint; d: bigint }

const abs = (a: bigint) => (a < 0n ? -a : a)
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a)
  b = abs(b)
  while (b) [a, b] = [b, a % b]
  return a
}

export function ratio(n: bigint, d = 1n): Ratio {
  if (d === 0n) throw new RangeError('A fraction cannot have 0 as its bottom.')
  if (d < 0n) { n = -n; d = -d }
  const g = gcd(n, d) || 1n
  return { n: n / g, d: d / g }
}
const rAdd = (a: Ratio, b: Ratio) => ratio(a.n * b.d + b.n * a.d, a.d * b.d)
const rMul = (a: Ratio, b: Ratio) => ratio(a.n * b.n, a.d * b.d)
const rNeg = (a: Ratio): Ratio => ({ n: -a.n, d: a.d })

/** A decimal written in digits ("12", "0.25", ".5") as an exact fraction. */
export function ratioOfDecimal(text: string): Ratio {
  const [whole = '', part = ''] = text.split('.')
  return ratio(BigInt((whole || '0') + part), 10n ** BigInt(part.length))
}

/** Raised when a value cannot be held exactly. The judge then falls back to decimals. */
export class NotExact extends Error {}

/**
 * An exact value: each square-free whole number m (1 for the plain part) with its rational
 * coefficient. No coefficient is zero, so zero is the empty map.
 */
export type Exact = ReadonlyMap<bigint, Ratio>

export const exactOf = (r: Ratio): Exact => (r.n === 0n ? new Map() : new Map([[1n, r]]))
export const isNought = (a: Exact) => a.size === 0
/** The value as a fraction, when it has no root in it. */
export const asRatio = (a: Exact): Ratio | null => (a.size === 0 ? ratio(0n) : a.size === 1 && a.has(1n) ? a.get(1n)! : null)

function put(out: Map<bigint, Ratio>, m: bigint, r: Ratio) {
  const had = out.get(m)
  const sum = had ? rAdd(had, r) : r
  if (sum.n === 0n) out.delete(m)
  else out.set(m, sum)
}

export function add(a: Exact, b: Exact): Exact {
  const out = new Map(a)
  for (const [m, r] of b) put(out, m, r)
  return out
}
export const neg = (a: Exact): Exact => new Map([...a].map(([m, r]) => [m, rNeg(r)]))
export const sub = (a: Exact, b: Exact) => add(a, neg(b))

export function mul(a: Exact, b: Exact): Exact {
  const out = new Map<bigint, Ratio>()
  for (const [m1, r1] of a) {
    for (const [m2, r2] of b) {
      // root m1 times root m2, both square-free: g squared times (m1/g)(m2/g), and that is square-free again.
      const g = gcd(m1, m2)
      put(out, (m1 / g) * (m2 / g), rMul(rMul(r1, r2), ratio(g)))
    }
  }
  return out
}

// ---- Square roots ----------------------------------------------------------------------------

const SMALL = 100_000n
/** Past this, a number with no small factor might hide the square of a large prime. */
const SURELY_PRIME_BELOW = SMALL * SMALL

function isqrt(n: bigint): bigint {
  if (n < 2n) return n
  let x = BigInt(Math.floor(Math.sqrt(Number(n))))
  while (x * x > n) x--
  while ((x + 1n) * (x + 1n) <= n) x++
  return x
}

/** The prime factors of a whole number, each once. Throws NotExact when it cannot be sure. */
function primesOf(n: bigint): bigint[] {
  const out: bigint[] = []
  for (let p = 2n; p * p <= n && p < SMALL; p += p === 2n ? 1n : 2n) {
    if (n % p) continue
    out.push(p)
    while (n % p === 0n) n /= p
  }
  if (n > 1n) {
    if (n >= SURELY_PRIME_BELOW && isqrt(n) ** 2n !== n) throw new NotExact('A number too large to split into primes.')
    out.push(isqrt(n) ** 2n === n ? isqrt(n) : n)
  }
  return out
}

/** n = s squared times m, with m square-free. Throws NotExact when it cannot be sure. */
function splitSquare(n: bigint): { s: bigint; m: bigint } {
  let s = 1n
  let m = 1n
  for (let p = 2n; p * p <= n && p < SMALL; p += p === 2n ? 1n : 2n) {
    let k = 0
    while (n % p === 0n) { n /= p; k++ }
    if (k >= 2) s *= p ** BigInt(Math.floor(k / 2))
    if (k % 2) m *= p
  }
  if (n > 1n) {
    const r = isqrt(n)
    if (r * r === n) s *= r
    else if (n < SURELY_PRIME_BELOW) m *= n
    else throw new NotExact('A number too large to split into primes.')
  }
  return { s, m }
}

/**
 * The square root of an exact value: null when the value is below zero (no real root). Only the
 * root of a plain fraction is held exactly; the root of a value that has a root in it throws NotExact.
 */
export function sqrt(a: Exact): Exact | null {
  const r = asRatio(a)
  if (!r) throw new NotExact('A root of a value that already holds a root.')
  if (r.n < 0n) return null
  if (r.n === 0n) return new Map()
  // root(n/d) = root(n d) / d
  const { s, m } = splitSquare(r.n * r.d)
  return new Map([[m, ratio(s, r.d)]])
}

/** One over an exact value, or null for one over zero. */
export function inv(a: Exact): Exact | null {
  if (isNought(a)) return null
  const r = asRatio(a)
  if (r) return exactOf(ratio(r.d, r.n))
  // Multiply top and bottom by the value with the sign of each prime's root turned over, one prime
  // at a time. Each round clears that prime's root from the bottom; at the end the bottom is a
  // plain fraction.
  const primes = [...new Set([...a.keys()].flatMap(primesOf))]
  let top: Exact = exactOf(ratio(1n))
  let bottom: Exact = a
  for (const p of primes) {
    const turned: Exact = new Map([...bottom].map(([m, q]) => [m, m % p === 0n ? rNeg(q) : q]))
    top = mul(top, turned)
    bottom = mul(bottom, turned)
  }
  const plain = asRatio(bottom)
  if (!plain || plain.n === 0n) throw new NotExact('A bottom that would not clear.')
  return mul(top, exactOf(ratio(plain.d, plain.n)))
}

/** A whole power. Null where there is no value (zero to a power below one). */
export function pow(a: Exact, k: number): Exact | null {
  if (k === 0) return isNought(a) ? null : exactOf(ratio(1n))
  let base: Exact | null = a
  if (k < 0) {
    base = inv(a)
    if (!base) return null
    k = -k
  }
  let out: Exact = exactOf(ratio(1n))
  let b: Exact = base
  while (k > 0) {
    if (k & 1) out = mul(out, b)
    b = mul(b, b)
    k >>= 1
  }
  return out
}

export const equal = (a: Exact, b: Exact) => isNought(sub(a, b))

/** The value as a decimal, for showing and for the fallback. */
export function decimalOfExact(a: Exact): number {
  let sum = 0
  for (const [m, r] of a) sum += (Number(r.n) / Number(r.d)) * Math.sqrt(Number(m))
  return sum
}

/** The value written as LaTeX: "\frac{3}{2}", "-2\sqrt{2}", "1 + \sqrt{3}". */
export function exactLatex(a: Exact): string {
  if (isNought(a)) return '0'
  const terms = [...a].sort(([m1], [m2]) => (m1 < m2 ? -1 : 1)).map(([m, r], i) => {
    const sign = r.n < 0n ? '-' : i ? '+' : ''
    const n = abs(r.n)
    const root = m === 1n ? '' : `\\sqrt{${m}}`
    if (!root) return `${sign}${r.d === 1n ? n : `\\frac{${n}}{${r.d}}`}`
    if (r.d === 1n) return `${sign}${n === 1n ? '' : n}${root}`
    return `${sign}\\frac{${n === 1n ? '' : n}${root}}{${r.d}}`
  })
  return terms.join(' ').replace(/ ([+-])/g, ' $1 ')
}

/** A fraction written as LaTeX, as a whole number where it is one. */
export const ratioLatex = (r: Ratio): string => (r.d === 1n ? String(r.n) : `${r.n < 0n ? '-' : ''}\\frac{${abs(r.n)}}{${r.d}}`)
