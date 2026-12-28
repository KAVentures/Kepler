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

it("leaves ordinary messages alone", () => {
  expect(splitAskTogether("Ask these AIs separately")).toEqual({
    question: "Ask these AIs separately",
    models: [],
  });
});
