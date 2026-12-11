// An example that lives with a kind: inputs exactly as an author would write them, and what the
// example is there to show. Some are mistakes on purpose, kept so their messages can be seen.
export interface Example {
  id: string
  title: string
  /** What this example is here to show. */
  shows: string
  /** The inputs exactly as an author would write them. Not checked until used. */
  input: unknown
}
