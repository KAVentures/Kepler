import { expect, it } from "vite-plus/test";
import { askTogether, splitAskTogether } from "./askTogether.ts";

const models = [
  { instanceId: "claudeAgent", model: "claude-opus-5-6[1m]" },
  { instanceId: "opencode", model: "opencode/anthropic/opus" },
];

it("sends the question unchanged and takes the message apart again", () => {
  const question = "Do naps help?\n\nAnswer for adults.";
  const sent = askTogether(question, models);
  expect(sent.startsWith(`${question}\n\n`)).toBe(true);
  expect(splitAskTogether(sent)).toMatchObject({ question, models });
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
