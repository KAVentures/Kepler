import { withStyleGuide } from "./ownCitations.ts";
import { describe, expect, it } from "vite-plus/test";
import {
  applyChange,
  figuresIn,
  proposedChanges,
  proposedComments,
  proposedLook,
  proposedQuotes,
  proposedSources,
  sourceMatches,
  withoutChanges,
  withSourceNumbers,
} from "./manuscriptChanges.ts";
import { shownReply } from "./nextSteps.ts";
import { researchMessage, splitResearchMessage } from "./researchMessage.ts";
import { findQuote, hasSentence, quotePieces, uncheckedClaims } from "./sourceQuotes.ts";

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
    const guided = researchMessage(withStyleGuide("Use Cell"), { ...together, sources });
    expect(guided).toContain('"reference"');
    expect(splitResearchMessage(guided).question).toBe("Use Cell");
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

  it("finds a paragraph an AI did not copy exactly and keeps what it did not mean to change", () => {
    const body =
      "## Results\n\nThe **mean** score was “4.2” in the nap group and 3.9 at rest [S1].\n\nWe saw no harm in either of the two groups.";
    const copied = 'The mean score was "4.2" in the nap group and 3.9 at rest [S1].';
    const added = "![Scores](figures/a (1).png)\nFigure 1. Scores.";
    expect(applyChange(body, { before: copied, after: copied + "\n" + added })).toBe(
      body.replace("[S1].", "[S1].\n\n![Scores](figures/a (1).png)\n\nFigure 1. Scores."),
    );
    expect(figuresIn(added)).toMatchObject([{ description: "Scores", path: "figures/a (1).png" }]);
    expect(applyChange(body, { before: "We saw some harm in one group.", after: "x" })).toBeNull();
    expect(
      applyChange(body + "\n\n" + body, { before: copied, after: "Two places look like this." }),
    ).toBeNull();
    expect(
      applyChange("**Figure 1. Naps.**", {
        before: "Figure 1. Naps.",
        after: "Figure 1. Naps.\nFigure 2. Rest.",
      }),
    ).toBe("**Figure 1. Naps.**\n\nFigure 2. Rest.");
    const table = "- One\n- Two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |";
    expect(applyChange("", { before: "", after: table })).toBe(table);
  });

  it("reads papers to add and cites them by the number they get", () => {
    const answer =
      '```json manuscript sources\n[{"id":"new1","title":"Short naps","authors":["Mednick, Sara"],"year":2003,"doi":"https://doi.org/10.1/X"},{"title":""}]\n```\nDone.';
    expect(proposedSources(answer)).toEqual([
      {
        id: "new1",
        title: "Short naps",
        authors: ["Mednick, Sara"],
        year: "2003",
        journal: "",
        doi: "10.1/X",
        url: "",
      },
    ]);
    expect(proposedLook(answer)).toBeNull();
    expect(withoutChanges(answer)).toBe("Done.");
    expect(withSourceNumbers("Naps help [new1][S2, new1]; new1 stays.", { new1: "S7" })).toBe(
      "Naps help [S7][S2, S7]; new1 stays.",
    );
  });

  it("adds text before the references", () => {
    const body = "# Naps\n\n## Results\n\nGood.\n\n### Harms\n\nNone.\n\n## References";
    expect(applyChange(body, { before: "", after: "End." })).toBe(
      body.replace("## References", "End.\n\n## References"),
    );
  });
});

describe("sentences beside their sources", () => {
  const answer =
    'Two need work.\n\n```json manuscript matches\n[{"sentence":"Naps cut errors by 20% [S1].","source":"[s1]","quote":"Napping re- duced errors ... by 20%","match":"yes"},{"sentence":"x (Smith, 2020)","source":"Smith A. On naps. 2020.","match":"no","why":"About dogs."},{"sentence":"y","match":"yes"}]\n```';

  it("reads them and finds a quote only where it really stands", () => {
    const matches = sourceMatches(answer)!;
    expect(matches).toEqual([
      {
        sentence: "Naps cut errors by 20% [S1].",
        source: "S1",
        quote: "Napping re- duced errors ... by 20%",
        match: "yes",
        why: "",
      },
      {
        sentence: "x (Smith, 2020)",
        source: "Smith A. On naps. 2020.",
        quote: "",
        match: "no",
        why: "About dogs.",
      },
    ]);
    expect(proposedLook(answer)).toBeNull();
    expect(shownReply(answer)).toBe("Two need work.");
    expect(shownReply(answer.slice(0, -10))).toBe("Two need work.");
    const pages = [
      { text: "Methods", page: 1 },
      { text: "Nap\u00ADping re-\nduced “errors” in all\ngroups by 20%.", page: 2 },
    ];
    expect(findQuote("napping reduced errors ... by 20%", pages)?.page).toBe(2);
    expect(findQuote("napping reduced errors by 20%", pages)).toBeUndefined();
    expect(findQuote("napping reduced errors ... by 2%", pages)).toBeUndefined();
    expect(findQuote("errors", pages)).toBeUndefined();
    expect(findQuote("the change was -0.5 points", [{ text: "The change was 0.5 points" }])).toBe(
      undefined,
    );
  });

  it("reads what new sentences rest on, and marks only the words of the quote", () => {
    const reply =
      'Done.\n\n```json manuscript quotes\n[{"sentence":"Naps cut errors [new1].","source":"new1","quote":"napping reduced errors by 20%"}]\n```';
    expect(proposedQuotes(reply)).toEqual([
      {
        sentence: "Naps cut errors [new1].",
        source: "new1",
        quote: "napping reduced errors by 20%",
      },
    ]);
    expect(sourceMatches(reply)).toBeNull();
    expect(proposedLook(reply)).toBeNull();
    expect(shownReply(reply)).toBe("Done.");
    const line = ["We found that", "napping re-", "\n", "duced errors", "by 20%.", "It is free."];
    expect(quotePieces(line, "napping reduced errors by 20%")).toEqual([1, 5]);
    expect(quotePieces(line, "napping reduced errors by 40%")).toBeNull();
    // Citations look different on the pages than in what an AI writes.
    expect(
      hasSentence("Intro. Naps cut errors¹² (Mednick, 2003).", "Naps cut errors [new1]."),
    ).toBe(true);
    expect(hasSentence("Naps cut costs [1].", "Naps cut errors [new1].")).toBe(false);
  });

  it("names the cited sentences that were left out", () => {
    const body = "Naps cut errors by 20% [S1]. Mood rose in every group [S1][S2].";
    expect(uncheckedClaims(body, sourceMatches(answer)!)).toEqual(["Mood rose in every group"]);
  });
});
