import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConfig } from "../plugin/cli/config.ts";
import {
  appendToSection,
  isTicked,
  latestRound,
  openRound,
  scenarios,
  section,
  verdict,
} from "../plugin/cli/sections.ts";
import { parseStory, serializeStory, slugify } from "../plugin/cli/story.ts";
import { GHERKIN } from "./helpers.ts";

const TEXT = `---
id: SF-0001
title: "Greet: the user"
type: user-story
status: draft
priority: 3
forecast_tokens: null
actual_tokens: 0
branch: null
pr: null
review_retries: 0
qa_retries: 0
created: 2026-12-10
updated: 2026-12-10
---

## Story

<!-- hint -->

## Acceptance Criteria

${GHERKIN}

## Technical Notes

\`\`\`\`markdown
## Plan
- [ ] not a real task
\`\`\`\`

## Plan

- [x] T1: real

## Log
`;
const parse = (text = TEXT) => parseStory(text, "SF-0001-greet.md");

test("a story survives parsing and writing unchanged", () => {
  assert.equal(serializeStory(parse()), TEXT);
});

test("Windows line endings are accepted", () => {
  const story = parse(TEXT.replaceAll("\n", "\r\n"));
  assert.equal(scenarios(story).length, 2);
  assert.equal(section(story, "Plan"), "- [x] T1: real");
});

test("broken story files are refused with their name", () => {
  for (const [text, message] of [
    ["no frontmatter", /no frontmatter/],
    [TEXT.replace("status: draft", "status: nope"), /unknown status "nope"/],
    [TEXT.replace("type: user-story", "type: epic"), /unknown type "epic"/],
    [TEXT.replace("id: SF-0001", "id: SF-0002"), /does not start with its id/],
    [TEXT.replace('user"', "user"), /not a valid quoted text/],
    [TEXT.replace("title: ", "title:\nnope: "), /cannot read the line "nope: /],
    [TEXT.replace("title: ", "title:\n#"), /cannot read the line/],
    [TEXT.replace(/title: .*/, "title:"), /title is missing/],
    [TEXT.replace("priority: 3", "priority: null"), /"priority" must be a whole number/],
    [TEXT.replace("priority: 3", "priority: high"), /"priority" must be a whole number/],
  ] as const) {
    assert.throws(
      () => parse(text),
      (error: Error) => {
        assert.match(error.message, /^SF-0001-greet\.md/);
        assert.match(error.message, message);
        return true;
      },
    );
  }
});

test("hand-written frontmatter may be plain or incomplete", () => {
  const plain = parse(
    TEXT.replace(/title: .*/, "title: Greet: the user").replace(/pr: null\n/, ""),
  );
  assert.equal(plain.meta.title, "Greet: the user");
  assert.equal(plain.meta.pr, null);
  assert.equal(parse(TEXT.replace(/title: .*/, "title: 2026")).meta.title, "2026");
  assert.equal(
    parse(TEXT.replace("pr: null", "pr: https://x.y/pull/1")).meta.pr,
    "https://x.y/pull/1",
  );
});

test("any title survives writing", () => {
  for (const title of ['Say "hi": a #test', "null", "C:\\temp — ä"]) {
    const story = parse();
    story.meta.title = title;
    assert.equal(parse(serializeStory(story)).meta.title, title);
  }
});

test("headings in code blocks and template hints are not content", () => {
  const story = parse();
  assert.equal(section(story, "Story"), "");
  assert.equal(section(story, "Plan"), "- [x] T1: real");
  assert.equal(section(story, "Missing"), "");
});

test("appending keeps the other sections and creates missing ones", () => {
  const story = parse();
  appendToSection(story, "Log", "- one");
  appendToSection(story, "Log", "- two");
  appendToSection(story, "Plan", "- [ ] T2: more");
  appendToSection(story, "New", "text");
  assert.equal(section(story, "Log"), "- one\n- two");
  assert.equal(section(story, "Plan"), "- [x] T1: real\n- [ ] T2: more");
  assert.equal(section(story, "New"), "text");
  assert.equal(scenarios(story).length, 2);
});

test("scenarios know whether they have the needed steps", () => {
  const story = parse(TEXT.replace("  When the app stops\n", ""));
  assert.deepEqual(scenarios(story), [
    { name: "Say hello", complete: true },
    { name: "Say goodbye", complete: false },
  ]);
});

test("a tick counts only for the exact label", () => {
  assert.ok(isTicked("- [x] Login — test/login.ts", "Login"));
  assert.ok(isTicked("- [x] **Login**: seen", "Login"));
  assert.ok(!isTicked("- [x] Login fails — seen", "Login"));
  assert.ok(!isTicked("- [ ] Login", "Login"));
});

test("only the latest round carries the verdict", () => {
  const story = parse();
  openRound(story, "Review");
  appendToSection(story, "Review", "**Verdict:** approved");
  assert.equal(verdict(latestRound(story, "Review")), "approved");
  openRound(story, "Review");
  assert.equal(verdict(latestRound(story, "Review")), null);
  assert.match(section(story, "Review"), /### Round 1[\s\S]*### Round 2$/);
});

test("titles become safe file names", () => {
  assert.equal(slugify("Größe & Maß: prüfen!"), "grosse-mass-prufen");
  assert.equal(slugify("???"), "story");
});

test("configuration mistakes are named", () => {
  assert.equal(parseConfig({}).idPrefix, "SF");
  assert.equal(parseConfig({ commands: { test: null } }).commands.test, null);
  for (const [raw, message] of [
    [{ typo: 1 }, /unknown key "typo"/],
    [{ limits: { reviewRetries: -1 } }, /limits.reviewRetries/],
    [{ limits: { other: 1 } }, /unknown key "limits.other"/],
    [{ limits: { maxScenarios: "many" } }, /"limits.maxScenarios" must be a whole number/],
    [{ git: { baseBranch: "" } }, /git.baseBranch/],
    [{ commands: { test: "" } }, /commands.test/],
    [{ definitionOfDone: "x" }, /definitionOfDone/],
    [{ idPrefix: "s-f" }, /idPrefix/],
  ] as const) {
    assert.throws(() => parseConfig(raw as Record<string, unknown>), message);
  }
});
