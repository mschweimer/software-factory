export const STATES = [
  "draft",
  "refinement",
  "awaiting-approval",
  "ready",
  "planning",
  "in-progress",
  "review",
  "qa",
  "awaiting-merge",
  "done",
  "blocked",
] as const;
export type State = (typeof STATES)[number];

export const TYPES = ["user-story", "tech-story", "bug"] as const;
export type StoryType = (typeof TYPES)[number];

/**
 * Transitions available through `factory transition`.
 * Three moves are deliberately missing because they have their own command:
 * `approve` (-> ready, human gate), `start` (ready -> planning) and `sync` (-> done).
 */
export const TRANSITIONS: Record<State, readonly State[]> = {
  draft: ["refinement"],
  refinement: ["awaiting-approval"],
  "awaiting-approval": ["refinement"],
  ready: ["refinement"],
  planning: ["in-progress", "blocked"],
  "in-progress": ["review", "blocked"],
  review: ["qa", "in-progress", "blocked"],
  qa: ["awaiting-merge", "in-progress", "blocked"],
  "awaiting-merge": ["in-progress"],
  done: [],
  blocked: ["refinement"],
};

/** An expected refusal (gate not met, wrong state, bad input). Shown without a stack trace. */
export class Refusal extends Error {}

export function isState(value: unknown): value is State {
  return STATES.includes(value as State);
}

export function isType(value: unknown): value is StoryType {
  return TYPES.includes(value as StoryType);
}

/** The prefix of story ids, such as SF in SF-0001. */
export function isIdPrefix(value: string): boolean {
  return /^[A-Z][A-Z0-9]*$/.test(value);
}
