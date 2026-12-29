import { it, expect } from "vite-plus/test";
import { roomPrompt, evidenceAtSend, auditCitations, uncitedClaims } from "./researchRoom.ts";

const sources = [
  { title: "Survey p. 2", text: "The sky is clear. Average attendance increased by 13%." },
];
it("checks the original round and distinguishes peer replies from references", () => {
  const prompt = roomPrompt("group", "Compare these", sources, [
    { title: "Peer", text: "Average attendance decreased by 23%." },
  ]);
  const sent = evidenceAtSend(prompt);
  expect(sent).toHaveLength(1);
  const rows = auditCitations(
    "Average attendance increased by 13% [S1]. Average attendance decreased by 23% [S1, S2].",
    sent,
  );
  expect(rows[0]?.issues).toEqual([]);
  expect(rows[1]?.issues).toEqual(["number", "direction"]);
  expect(rows[1]?.passage).toBe("Average attendance increased by 13%.");
  expect(rows[2]?.issues).toEqual(["unknown"]);
  expect(evidenceAtSend(prompt.slice(0, -2))).toEqual([]);
  expect(evidenceAtSend("No data")).toEqual([]);
});
it("keeps a source's own number whichever sources are sent", () => {
  const numbered = [{ title: "B", text: "Attendance rose by 13%.", ref: 7 }];
  const sent = evidenceAtSend(roomPrompt("ask", "Check", numbered, []));
  expect(sent[0]?.ref).toBe(7);
  const rows = auditCitations("Attendance rose by 13% [S7]. Attendance rose by 13% [S1].", sent);
  expect(rows.map((row) => row.issues)).toEqual([[], ["unknown"]]);
});
it("flags misleading quotes and negation and limits review size", () => {
  expect(
    auditCitations('Average attendance did not increase by "half" [S1]', sources)[0]?.issues,
  ).toEqual(expect.arrayContaining(["direction", "quote"]));
  expect(auditCitations("Plants grow faster [S1]", sources)[0]?.issues).toContain("weak");
  expect(auditCitations("[S1] ".repeat(120), sources)).toHaveLength(100);
});

it("flags possible group swaps, causal overreach and population changes", () => {
  const check = (text: string, claim: string) =>
    auditCitations(claim + " [S1]", [{ title: "Study", text }])[0]?.issues;
  const trial = "Mortality was 10% with treatment and 20% with placebo";
  expect(check(trial, trial)).toEqual([]);
  expect(check(trial, "Mortality was 20% with treatment and 10% with placebo")).toContain("arm");
  expect(
    check("Exposure was associated with higher mortality", "Exposure caused higher mortality"),
  ).toContain("causal");
  expect(
    check("Treatment reduced mortality in mice", "Treatment reduced mortality in humans"),
  ).toContain("population");
  expect(
    check(
      "Treatment reduced mortality in mice and humans",
      "Treatment reduced mortality in humans",
    ),
  ).toEqual([]);
});

it.each([
  // The source, a claim about it, and the flag it should raise. Correct paraphrases raise none.
  [
    "Risk was 10% with treatment and 20% with placebo.",
    "Risk was 20% with placebo and 10% with treatment",
    undefined,
  ],
  [
    "Risk was 10% with treatment and 20% with placebo.",
    "Risk was lower with treatment than placebo (10% vs 20%)",
    undefined,
  ],
  [
    "The treatment and placebo groups had risk of 10% and 20%, respectively.",
    "Risk was 10% with treatment and 20% with placebo",
    undefined,
  ],
  [
    "Relapse occurred in 12 of 48 treated patients and 9 of 40 controls.",
    "Relapse occurred in 12 of 40 treated patients",
    "denominator",
  ],
  [
    "Relapse occurred in 12 of 48 treated patients.",
    "Relapse occurred in 25% of treated patients",
    undefined,
  ],
  [
    "Relapse occurred in 12 of 48 treated patients.",
    "Relapse occurred in 30% of treated patients",
    "number",
  ],
  [
    "The mean score was 4.2 points at 6 weeks.",
    "At 6 weeks the mean score was 4.2 points",
    undefined,
  ],
  [
    "The drug improved sleep quality in 60 adults.",
    "The drug improved sleep quality in children",
    "subgroup",
  ],
  [
    "The drug improved sleep quality in adults and children.",
    "The drug improved sleep quality in children",
    undefined,
  ],
])("compares groups, group sizes and people: %s / %s", (text, claim, expected) => {
  const issues = auditCitations(claim + " [S1].", [{ title: "Study", text }])[0]?.issues;
  expect(issues).toEqual(expected ? [expected] : []);
});

it("lists statements that need a citation and leaves out the author's own results", () => {
  const body =
    "## Introduction\nSleep loss raises risk of error. Poor sleep is common in 30% [S1]. Risk doubles after 24 hours. [S2]\n## Results\nThe mean score was 4 points.\n## Discussion\nThis reduced errors by 20%.";
  const found = uncitedClaims(body);
  expect(found.map((c) => c.text)).toEqual([
    "Sleep loss raises risk of error.",
    "This reduced errors by 20%.",
  ]);
  for (const { text, offset } of found) expect(body.slice(offset, offset + text.length)).toBe(text);
});

it.each([
  ["25% of treated patients", undefined],
  ["30% of controls", undefined],
  ["30% of treated patients", "arm"],
  ["25% of controls", "arm"],
  ["12 of 40 treated patients", "arm"],
  ["12/40 controls and 12/48 treated patients", undefined],
  ["30% of controls and 25% of treated patients", undefined],
  ["30% of treated patients and 25% of controls", "arm"],
  ["12 of 42 treated patients", "number"],
])("checks rates against the group that supplied the counts: %s", (result, expected) => {
  const text = "Relapse occurred in 12 of 48 treated patients and 12 of 40 controls.";
  const row = auditCitations("Relapse occurred in " + result + " [S1]", [
    { title: "Trial", text },
  ])[0];
  expect(row?.issues).toEqual(expected ? [expected] : []);
});

it.each([
  ["12 of 48 treated patients and 10 of 40 controls", "25% of controls", undefined],
  ["12 of 48 treated patients and 30% of controls", "25% of controls", "arm"],
  ["12 of 48 treated patients and 30% of controls", "30% of treated patients", "arm"],
  ["29 out of 2000 controls", "1.5% of controls", undefined],
  ["1/2/2024", "50% of controls", "number"],
  ["10 of 0 controls", "0% of controls", "number"],
  ["20 of 10 controls", "200% of controls", "number"],
  ["1 of 8 controls", "13% of controls", undefined],
  ["1 of 3 controls", "33.3% of controls", undefined],
  ["1.5 of 10 controls", "50% of controls", "number"],
  ["1 of 10.5 controls", "10% of controls", "number"],
  ["1 of 3 controls", "33." + "3".repeat(110) + "% of controls", "number"],
  [
    "treated patients and controls (12/48 and 12/40, respectively)",
    "30% of treated patients",
    undefined,
  ],
])("handles rounding and ambiguous groups conservatively: %s / %s", (counts, result, expected) => {
  const row = auditCitations("Relapse occurred in " + result + " [S1]", [
    { title: "Trial", text: "Relapse occurred in " + counts + "." },
  ])[0];
  expect(row?.issues).toEqual(expected ? [expected] : []);
});

it("checks time units, summary statistics, endpoint labels and Swedish direction", () => {
  const check = (text: string, claim: string) =>
    auditCitations(claim + " [S1].", [{ title: "Trial", text }])[0]!.issues;
  expect(
    check("Recall improved by 12% after 30 days.", "Recall improved by 12% after 30 months"),
  ).toContain("duration");
  expect(check("At the 30-day visit recall improved.", "Recall improved at 30 days")).not.toContain(
    "duration",
  );
  expect(check("Median survival was 12 months.", "Mean survival was 12 months")).toContain(
    "statistic",
  );
  expect(
    check("Mean and median survival were similar.", "Mean survival was similar"),
  ).not.toContain("statistic");
  const trial = "The primary endpoint was readmission. Mortality was a secondary endpoint.";
  expect(check(trial, "The primary endpoint was mortality")).toContain("endpoint");
  expect(check(trial, "The secondary outcome was mortality")).not.toContain("endpoint");
  expect(
    check("Sömnen förbättrade minnet med 12 procent.", "Sömnen försämrade minnet med 12 procent"),
  ).toContain("direction");
  expect(check("Behandlingen minskade smärtan.", "Behandlingen ökade smärtan")).toEqual([
    "direction",
  ]);
  expect(check("Pain fell at 28 days.", "Pain fell at 4 weeks")).toEqual([]);
  expect(check("Pain fell at 12 months.", "Pain fell after 1 year")).toEqual([]);
  expect(check("Pain fell at 30 days.", "Pain fell at 90 days")).toEqual(["duration"]);
});
