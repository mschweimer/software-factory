import type { Config } from "./config.ts";
import { Refusal, type State } from "./model.ts";
import { appendToSection, openRound } from "./sections.ts";
import type { Story } from "./story.ts";

/** Sets the new state and logs the move. The caller saves the story. */
export function recordMove(story: Story, to: State, by: string, note?: string): void {
  const from = story.meta.status;
  story.meta.status = to;
  logEvent(story, `${from} → ${to}`, by, note);
}

export function logEvent(story: Story, event: string, by: string, note?: string): void {
  const time = `${new Date().toISOString().slice(0, 16)}Z`;
  const suffix = note ? `: ${note.replace(/\s*\n\s*/g, " ")}` : "";
  appendToSection(story, "Log", `- ${time} ${event} (${by})${suffix}`);
}

export function expectState(story: Story, ...states: State[]): void {
  if (states.includes(story.meta.status)) return;
  const expected = states.map((state) => `"${state}"`).join(" or ");
  throw new Refusal(`${story.meta.id} is in state "${story.meta.status}", expected ${expected}.`);
}

/** What entering a state brings with it: a fresh review or QA round, or one more retry. */
export function prepareEntry(story: Story, to: State, config: Config): void {
  const from = story.meta.status;
  if (to === "in-progress" && from === "review") countRetry(story, "review", config);
  if (to === "in-progress" && from === "qa") countRetry(story, "qa", config);
  if (to === "review") openRound(story, "Review");
  if (to === "qa") openRound(story, "QA Report");
}

/** Counts one more trip back to in-progress, or refuses when the limit is used up. */
function countRetry(story: Story, kind: "review" | "qa", config: Config): void {
  const limit = kind === "review" ? config.limits.reviewRetries : config.limits.qaRetries;
  const field = `${kind}_retries` as const;
  if (story.meta[field] >= limit) {
    throw new Refusal(
      `${story.meta.id} already used all ${limit} ${kind} retries. Move it to "blocked" with a note.`,
    );
  }
  story.meta[field] += 1;
}

/** A fresh approval gives the story all its retries back. */
export function resetRetries(story: Story): void {
  story.meta.review_retries = 0;
  story.meta.qa_retries = 0;
}
