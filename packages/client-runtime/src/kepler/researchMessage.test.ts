import { describe, expect, it } from "vite-plus/test";
import {
  applyChange,
  proposedChanges,
  proposedComments,
  proposedLook,
  withoutChanges,
} from "./manuscriptChanges.ts";
import { researchMessage, splitResearchMessage } from "./researchMessage.ts";

describe("research messages", () => {
  const models = [
    { instanceId: "codex", model: "gpt-5" },
    { instanceId: "claudeAgent", model: "claude" },
  ];
  const sources = [{ ref: 7, title: "Trial", text: "HR 0.80" }];

  it("shows only what the researcher wrote, also when a message is sent again", () => {
    const together = {
      sources,
      manuscript: "/other/Kepler/data/draft.json",
      models,
      mode: "synthesize" as const,
    };
    const sent = researchMessage("Does it hold?", together);
    expect(sent).toContain('"id": "S7"');
    expect(sent).toContain("diff manuscript");
    expect(splitResearchMessage(sent)).toMatchObject({
      question: "Does it hold?",
      models,
      sources: [{ title: "Trial", text: "HR 0.80" }],
    });
    expect(researchMessage(sent, together)).toBe(sent);
    for (const mode of ["compare", "discuss", "review"] as const)
      expect(splitResearchMessage(researchMessage("Hi", { ...together, mode }))).toMatchObject({
        question: "Hi",
        models,
        mode,
      });
    const plain = { sources: [], manuscript: null, models: [] };
    expect(researchMessage("Hello", plain)).toBe("Hello");
    expect(researchMessage("/compact", together)).toBe("/compact");
  });

  it("reads proposed changes and makes one only where its place is certain", () => {
    const answer =
      "Shorter:\n\n```diff manuscript\n-We enrolled 40 mice.\n+We used 40 mice.\n```\n\nAnd:\n\n```diff manuscript\n+## Limits\n+\n+One site.\n```\n\n```diff manuscript\n-Half";
    const [edit, addition, ...rest] = proposedChanges(answer);
    expect(rest).toEqual([]);
    const body = "# Methods\n\nWe enrolled 40 mice.\n";
    expect(applyChange(body, edit!)).toBe("# Methods\n\nWe used 40 mice.\n");
    expect(applyChange(body + body, edit!)).toBeNull();
    expect(applyChange("Other", edit!)).toBeNull();
    expect(applyChange(body, addition!)).toBe(body.trimEnd() + "\n\n## Limits\n\nOne site.");
    expect(applyChange("Text\n\\end{document}\n", { before: "", after: "More" })).toBe(
      "Text\n\nMore\n\n\\end{document}\n",
    );
    expect(withoutChanges("Text.\n\n```diff manuscript\n-a\n+b\n```")).toBe("Text.");
  });

  it("reads margin comments and a look, and leaves out what Word could not use", () => {
    const answer =
      '```comment manuscript\n> 40 mice\nWhy this number?\n```\n\n```json manuscript look\n{"font":"Arial","size":400,"columns":2,"citations":"nature"}\n```\n\nDone.';
    expect(proposedComments(answer)).toEqual([{ quote: "40 mice", text: "Why this number?" }]);
    expect(proposedLook(answer)).toEqual({ font: "Arial", columns: 2, citations: "nature" });
    expect(proposedLook("```json manuscript look\n{oops\n```")).toBeNull();
    expect(withoutChanges(answer)).toBe("Done.");
  });

  it("adds text before the references", () => {
    const body = "# Naps\n\n## Results\n\nGood.\n\n### Harms\n\nNone.\n\n## References";
    expect(applyChange(body, { before: "", after: "End." })).toBe(
      body.replace("## References", "End.\n\n## References"),
    );
  });
});
