// The shape every kind of component shares, and the line between a kind and the player.
//
// A kind knows its own answer: what the learner has entered, whether that can be checked, what is
// still in play, and whether it is right. It does not know how many tries there were, what a wrong
// answer leads to, or what the screen says about it. The player knows those. One readable object
// per problem (ProblemReading in problem.ts) holds both halves.
import type { z } from 'zod'

/** Where a problem stands. The player keeps this; a kind is only told it, to draw itself. */
export type Standing =
  | 'working' //      nothing judged yet, or back at work after a wrong answer
  | 'checking' //     a check was asked for and no verdict has come back (kinds that judge by running)
  | 'wrong-retry' //  judged wrong, and the learner may go again
  | 'right' //        judged right
  | 'wrong-final' //  judged wrong with no try left
  | 'shown' //        the learner asked for the answer

export const isSettled = (standing: Standing): boolean => standing === 'right' || standing === 'wrong-final' || standing === 'shown'

/** How the learner can take work back, as the kind sees it. The player adds 'retry' after a wrong answer. */
export type Undo = 'nothing' | 'clear' | 'retry'

export type Verdict =
  /** One sentence for the learner may come with it, when the kind has one. */
  | { outcome: 'right' | 'wrong'; note?: string }
  /**
   * The kind could not tell. This is its own outcome: it is never counted as right and never as
   * wrong, it costs no try, and the learner is told plainly why. It always carries its sentence.
   */
  | { outcome: 'undecided'; note: string }

/** One argument of an offered action, with the values allowed right now. */
export interface ArgOffer {
  purpose: string
  oneOf: readonly string[]
  /** true when the argument is any text the purpose describes, not one of a list: oneOf is then empty. */
  text?: true
}

/** An action that can be taken right now. The list is live: it changes after every action. */
export interface ActionOffer {
  action: string
  purpose: string
  args: Record<string, ArgOffer>
}

export type ActionCall = { action: string; [arg: string]: unknown }

/** Every action answers. A refusal says how to fix the call. */
export type Outcome<T> = { ok: true; value: T } | { ok: false; fix: string }

export interface KindReading<Value, InPlay> {
  /** The answer as it stands. */
  value: Value
  /** Whether a check makes sense right now. Not the same as "answered". */
  canCheck: boolean
  undo: Undo
  /** What can still be acted on. */
  inPlay: InPlay
}

/**
 * A kind of component, without its looks: its declaration and the rules of its answer.
 * Everything here is plain data in and plain data out, so it runs in a test with no page.
 */
export interface Kind<Input, State, Value = unknown, InPlay = unknown> {
  id: string
  name: string
  /** One line a model can choose by. */
  purpose: string
  /** The inputs, with a description on every field. JSON Schema is emitted from this. */
  input: z.ZodType<Input>
  notes: { use: readonly string[]; avoid: readonly string[] }
  /**
   * Fields an author is likely to reach for that this kind has on purpose not got, each with the
   * sentence that says why. A kind that works its answer out lists "answer" here.
   */
  noPlaceFor?: Readonly<Record<string, string>>

  begin(input: Input): State
  read(input: Input, state: State): KindReading<Value, InPlay>
  offers(input: Input, state: State): ActionOffer[]
  act(input: Input, state: State, call: ActionCall): Outcome<State>

  /** The verdict on the answer as it stands, or null when there is nothing to judge yet. */
  judge(input: Input, state: State): Verdict | null
  /** Said to the learner, or to a program, when a check is asked for and there is nothing to judge. */
  whyNoCheck(input: Input, state: State): string
  /** What stays after a wrong answer when the learner goes again. */
  afterWrong(input: Input, state: State): State
  /** The state that shows the answer. */
  reveal(input: Input, state: State): State
  /** The answer in words, as rich text, for the sentence under a shown answer. */
  answerInWords(input: Input): string
  /** What to do next, in a few words, while the learner is working. One short line. */
  nextStep(input: Input, state: State): string
  /** Every sentence a verdict could carry, so the player can keep room for the longest. */
  everyNote(input: Input): string[]
}
