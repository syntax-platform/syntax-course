// Checks an author's inputs against a kind's declaration, and turns every problem into a sentence
// that says how to fix it. A model that gets the sentence back can succeed on its second try.
import { z } from 'zod'
import type { Kind } from './contract.js'

export type Checked<Input> = { ok: true; input: Input } | { ok: false; fixes: string[] }

type Schema = { description?: string; const?: unknown; properties?: Record<string, Schema>; items?: Schema; oneOf?: Schema[]; anyOf?: Schema[] }

const branches = (s: Schema | undefined) => [...(s?.oneOf ?? []), ...(s?.anyOf ?? [])]

/** The part of the declaration that describes the field at this path. */
function find(schema: Schema, path: readonly PropertyKey[]): Schema | undefined {
  let at: Schema | undefined = schema
  for (const key of path) {
    if (!at) return undefined
    if (typeof key === 'number') at = at.items
    else {
      const name = String(key)
      at = at.properties?.[name] ?? branches(at).map(s => s.properties?.[name]).find(Boolean)
    }
  }
  return at
}

/** The description the declaration gives the field at this path, if it has one. */
const describe = (schema: Schema, path: readonly PropertyKey[]) => find(schema, path)?.description

/** For a field that picks one of several shapes (a figure's "type"): the values it may take. */
function shapes(schema: Schema, path: readonly PropertyKey[]): string[] {
  const name = String(path[path.length - 1])
  return branches(find(schema, path.slice(0, -1))).map(s => s.properties?.[name]?.const).filter(v => typeof v === 'string')
}

const where = (path: readonly PropertyKey[]) =>
  path.length ? path.map((k, i) => (typeof k === 'number' ? `[${k}]` : i ? `.${String(k)}` : String(k))).join('') : 'the inputs'

/** What the author actually wrote at this path, or undefined when there is nothing there. */
function written(raw: unknown, path: readonly PropertyKey[]): unknown {
  let at = raw
  for (const key of path) {
    if (at === null || typeof at !== 'object') return undefined
    at = (at as Record<PropertyKey, unknown>)[key]
  }
  return at
}

const sort = (value: unknown) => (value === null ? 'nothing (null)' : Array.isArray(value) ? 'a list' : typeof value === 'object' ? 'an object' : typeof value === 'string' ? 'text' : `a ${typeof value}`)

export function checkInput<Input, State>(kind: Kind<Input, State>, raw: unknown): Checked<Input> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, fixes: [`The inputs must be one object with named fields, and this is ${sort(raw)}. ${kind.input.description ?? ''}`.trim()] }
  }
  const result = kind.input.safeParse(raw)
  if (result.success) return { ok: true, input: result.data }
  const schema = z.toJSONSchema(kind.input, { io: 'input' }) as Schema
  const fixes = result.error.issues.map(issue => {
    const at = where(issue.path)
    if (issue.code === 'custom' || issue.code === 'too_small' || issue.code === 'too_big' || issue.code === 'invalid_format') {
      // Our own rules already say what to do.
      return /^[A-Z"]/.test(issue.message) && issue.code === 'custom' ? issue.message : `${at}: ${issue.message}`
    }
    if (issue.code === 'unrecognized_keys') {
      // A field left out on purpose gets its own reason, not just "remove it".
      const reasons = issue.path.length ? [] : issue.keys.flatMap(k => (kind.noPlaceFor?.[k] ? [`"${k}": ${kind.noPlaceFor[k]} Remove it.`] : []))
      if (reasons.length === issue.keys.length) return reasons.join(' ')
      const keys = issue.keys.map(k => `"${k}"`).join(', ')
      const known = Object.keys(((issue.path.length ? undefined : schema.properties) ?? {}))
      const one = issue.keys.length === 1
      const who = issue.path.length ? `${at} has` : 'The inputs have'
      return `${who} ${one ? 'a field' : 'fields'} this kind does not take: ${keys}. Remove ${one ? 'it' : 'them'}.${known.length ? ` It takes: ${known.join(', ')}.` : ''}`
    }
    const got = written(raw, issue.path)
    if (issue.code === 'invalid_type' && got === undefined) {
      const about = describe(schema, issue.path)
      return `"${at}" is missing.${about ? ` ${about}` : ''}`
    }
    if (issue.code === 'invalid_type') {
      const about = describe(schema, issue.path)
      return `"${at}" is ${sort(got)}, which is the wrong sort of value.${about ? ` ${about}` : ''}`
    }
    if (issue.code === 'invalid_value') {
      const about = describe(schema, issue.path)
      return `"${at}" has a value that is not allowed.${about ? ` ${about}` : ''}`
    }
    const kinds = shapes(schema, issue.path)
    if (kinds.length) return `"${at}" ${got === undefined ? 'is missing' : `is ${JSON.stringify(got)}, which is not one of its sorts`}. Use one of: ${kinds.map(k => `"${k}"`).join(', ')}.`
    const about = describe(schema, issue.path)
    return `"${at}" cannot be used (${issue.message}).${about ? ` ${about}` : ''}`
  })
  return { ok: false, fixes: [...new Set(fixes)] }
}
