import { expect, it } from "vite-plus/test";
import { askTogether, splitAskTogether } from "./askTogether.ts";
import { nextSteps, shownReply } from "./nextSteps.ts";
import type { Billing } from "./roomBilling.ts";
import { type ModelChoice, suggestModels } from "./suggestModels.ts";

const models = [
  { instanceId: "claudeAgent", model: "claude-opus-5-6[1m]" },
  { instanceId: "opencode", model: "opencode/anthropic/opus" },
];

it("sends the question unchanged and takes the message apart again", () => {
  const question = "Do naps help?\n\nAnswer for adults.";
  const sent = askTogether(question, models);
  expect(sent.startsWith(`${question}\n\n`)).toBe(true);
  expect(splitAskTogether(sent)).toMatchObject({ question, models });
  // Chats from before a reply could offer next steps still show only the question.
  expect(splitAskTogether(sent.replace(/\n- If your answer calls[^\n]*/u, ""))).toMatchObject({
    question,
    models,
  });
  // Sending an edited copy must not stack the instructions.
  expect(askTogether(sent, models)).toBe(sent);
});

it("asks each AI at the effort chosen for it", () => {
  const [first, second] = models as [(typeof models)[0], (typeof models)[0]];
  const chosen = [{ ...first, effort: { id: "reasoningEffort", value: "high" } }, second];
  const sent = askTogether("Do naps help?", chosen, "compare");
  expect(sent).toContain('claude-opus-5-6[1m] with options {"reasoningEffort":"high"}, model:');
  expect(splitAskTogether(sent)).toEqual({
    question: "Do naps help?",
    models: chosen,
    mode: "compare",
  });
});

it("leaves ordinary messages alone", () => {
  expect(splitAskTogether("Ask these AIs separately")).toEqual({
    question: "Ask these AIs separately",
    models: [],
  });
});

const choice = (company: string, billing: Billing, more: Partial<ModelChoice> = {}) => ({
  instanceId: company,
  model: "best",
  company,
  usual: true,
  billing,
  remaining: null,
  ...more,
});
const picked = (...args: Parameters<typeof suggestModels>) =>
  suggestModels(...args).map(({ instanceId, model }) => `${instanceId}/${model}`);

it("suggests AIs of different companies, without extra cost where it can", () => {
  const writer = { instanceId: "claude", model: "best" };
  const choices = [
    choice("claude", "plan"),
    choice("claude", "plan", { model: "small", usual: false }),
    choice("mistral", "perUse"),
    choice("openai", "plan"),
    choice("google", "plan", { remaining: 2 }),
  ];
  expect(picked("synthesize", choices, writer)).toEqual([
    "claude/best",
    "openai/best",
    "google/best",
  ]);
  expect(picked("review", choices, writer)).toEqual(["openai/best", "google/best"]);
  expect(picked("compare", choices.slice(0, 3), writer)).toEqual(["claude/best", "mistral/best"]);
  expect(picked("review", choices.slice(0, 2), writer)).toEqual(["claude/small"]);
  expect(picked("discuss", choices.slice(0, 1), writer)).toEqual([]);
});

it("reads the next steps of a reply and leaves them out of the text", () => {
  const steps =
    '```json next\n[{"label":"Settle the dose","message":"Which dose is right?","mode":"discuss"},{"label":"Go on","message":"Go on","mode":"else"},{"label":""}]\n```';
  const answer = "They differ on the dose.\n\n" + steps;
  expect(nextSteps(answer)).toEqual([
    { label: "Settle the dose", message: "Which dose is right?", mode: "discuss" },
    { label: "Go on", message: "Go on", mode: "chat" },
  ]);
  expect(nextSteps("```json next\n[oops\n```")).toEqual([]);
  // Nothing of the block may flash by while the reply is being written.
  for (let end = answer.indexOf("```json") + 7; end <= answer.length; end++)
    expect(shownReply(answer.slice(0, end))).toBe("They differ on the dose.");
  const code = 'Use this:\n\n```json\n{"a": 1}\n```\n\nDone.';
  expect(shownReply(code)).toBe(code);
});
