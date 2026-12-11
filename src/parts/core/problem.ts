// The player's rules for one problem, as plain functions: standing, tries, the feedback sentence,
// and which actions are open. No page is needed to run them.
//
// What belongs here and not in a kind: nothing is judged until a check is asked for; a wrong answer
// leads to another try or to a final standing depending on how many tries the lesson allows; once a
// problem is final nothing changes it; and a shown answer never counts as right.
import type { ActionCall, ActionOffer, Kind, Outcome, Standing, Undo } from './contract.js'
import { isSettled } from './contract.js'

/** How many tries a wrong answer leaves: the lesson decides, never the component. */
export type TriesAllowed = 'many' | 'one'

export interface Problem<State> {
  standing: Standing
  /** Checks that came back with a verdict. */
  tries: number
  /** The sentence that came with the last check, if any. */
  note: string | null
  /** How the last check came back, or null when the answer has changed since, or was never checked. */
  lastCheck: LastCheck
  state: State
}

export type LastCheck = 'right' | 'wrong' | 'undecided' | null

/** One readable object per problem: the kind's half and the player's half together. */
export interface ProblemReading {
  id: string
  kind: string
  standing: Standing
  tries: number
  triesAllowed: TriesAllowed
  /** true once a check has come back or the answer was shown. */
  answered: boolean
  /** true, false, or null while nothing final is known. A shown answer is false. */
  correct: boolean | null
  feedback: string | null
  /** How the last check came back. "undecided" means it could not be judged: no try was counted. */
  lastCheck: LastCheck
  value: unknown
  canCheck: boolean
  undo: Undo
  inPlay: unknown
  /** Every action open right now, the kind's and the player's, in one list. */
  actions: ActionOffer[]
}

export function begin<I, S>(kind: Kind<I, S>, input: I): Problem<S> {
  return { standing: 'working', tries: 0, note: null, lastCheck: null, state: kind.begin(input) }
}

const NO_ARGS = {}

/** The answer may be asked for after a wrong check, or after a check that could not be judged. */
const mayShow = <S>(p: Problem<S>) => p.standing === 'wrong-retry' || p.standing === 'wrong-final' || (p.standing === 'working' && p.lastCheck === 'undecided')

/** The player's own actions that are open in this standing. */
export function playerOffers<I, S>(kind: Kind<I, S>, input: I, p: Problem<S>): ActionOffer[] {
  const offers: ActionOffer[] = []
  if (p.standing === 'working' && kind.read(input, p.state).canCheck) {
    offers.push({ action: 'check', purpose: 'Judge the answer as it stands. Nothing is judged before this.', args: NO_ARGS })
  }
  if (p.standing === 'wrong-retry') {
    offers.push({ action: 'another-try', purpose: 'Put the wrong answer aside and go back to work.', args: NO_ARGS })
  }
  if (mayShow(p)) {
    offers.push({ action: 'show-answer', purpose: 'Give up and see the answer. The problem then counts as not solved.', args: NO_ARGS })
  }
  if (isSettled(p.standing)) {
    offers.push({ action: 'continue', purpose: 'Leave this problem and move on.', args: NO_ARGS })
  }
  return offers
}

/** The kind's actions that are open in this standing: none once the problem is final. */
export function kindOffers<I, S>(kind: Kind<I, S>, input: I, p: Problem<S>): ActionOffer[] {
  if (p.standing !== 'working' && p.standing !== 'wrong-retry') return []
  const state = p.standing === 'wrong-retry' ? kind.afterWrong(input, p.state) : p.state
  return kind.offers(input, state)
}

const names = (offers: ActionOffer[]) => offers.map(o => o.action).join(', ')

/** Take one action, the kind's or the player's. A refusal says what is open instead. */
export function step<I, S>(kind: Kind<I, S>, input: I, allowed: TriesAllowed, p: Problem<S>, call: ActionCall): Outcome<Problem<S>> {
  const open = [...kindOffers(kind, input, p), ...playerOffers(kind, input, p)]
  const refuse = (why: string): Outcome<Problem<S>> => ({ ok: false, fix: `${why} Open now: ${names(open) || 'nothing'}.` })

  if (typeof call?.action !== 'string') return refuse('A call is an object with an "action", like {"action":"check"}.')

  switch (call.action) {
    case 'check': {
      if (p.standing !== 'working') return refuse(`"check" is not open while the standing is "${p.standing}".`)
      const verdict = kind.judge(input, p.state)
      if (!verdict) return { ok: false, fix: kind.whyNoCheck(input, p.state) }
      // Not judged: the learner stays at work, keeps every try, and is told why.
      if (verdict.outcome === 'undecided') return { ok: true, value: { standing: 'working', tries: p.tries, note: verdict.note, lastCheck: 'undecided', state: p.state } }
      const tries = p.tries + 1
      if (verdict.outcome === 'right') return { ok: true, value: { standing: 'right', tries, note: verdict.note ?? null, lastCheck: 'right', state: p.state } }
      const standing: Standing = allowed === 'many' ? 'wrong-retry' : 'wrong-final'
      return { ok: true, value: { standing, tries, note: verdict.note ?? null, lastCheck: 'wrong', state: p.state } }
    }
    case 'another-try': {
      if (p.standing !== 'wrong-retry') return refuse(`"another-try" is open only after a wrong answer that may be retried. The standing is "${p.standing}".`)
      return { ok: true, value: { standing: 'working', tries: p.tries, note: null, lastCheck: null, state: kind.afterWrong(input, p.state) } }
    }
    case 'show-answer': {
      if (!mayShow(p)) return refuse(`"show-answer" is open only after a wrong answer, or after a check that could not be judged. The standing is "${p.standing}".`)
      return { ok: true, value: { standing: 'shown', tries: p.tries, note: null, lastCheck: p.lastCheck, state: kind.reveal(input, p.state) } }
    }
    case 'continue': {
      if (!isSettled(p.standing)) return refuse(`"continue" is open once the problem is finished. The standing is "${p.standing}".`)
      return { ok: true, value: p }
    }
  }

  // Not the player's: it is the kind's, or it is unknown.
  if (isSettled(p.standing)) return refuse(`This problem is finished (standing "${p.standing}"), so its answer can no longer change.`)
  if (p.standing === 'checking') return refuse('A check is running.')
  // Acting on the component after a wrong answer is the same as asking to try again first.
  const state = p.standing === 'wrong-retry' ? kind.afterWrong(input, p.state) : p.state
  const done = kind.act(input, state, call)
  if (!done.ok) return done
  return { ok: true, value: { standing: 'working', tries: p.tries, note: null, lastCheck: null, state: done.value } }
}

export function reading<I, S>(kind: Kind<I, S>, input: I, allowed: TriesAllowed, p: Problem<S>, id: string): ProblemReading {
  const r = kind.read(input, p.state)
  const working = p.standing === 'working'
  return {
    id,
    kind: kind.id,
    standing: p.standing,
    tries: p.tries,
    triesAllowed: allowed,
    answered: p.tries > 0 || p.standing === 'shown',
    correct: p.standing === 'right' ? true : p.standing === 'wrong-final' || p.standing === 'shown' ? false : null,
    feedback: p.note,
    lastCheck: p.lastCheck,
    value: r.value,
    canCheck: working && r.canCheck,
    undo: p.standing === 'wrong-retry' ? 'retry' : working ? r.undo : 'nothing',
    inPlay: isSettled(p.standing) ? [] : r.inPlay,
    actions: [...kindOffers(kind, input, p), ...playerOffers(kind, input, p)],
  }
}
