import { expect, it } from "vite-plus/test";
import { assess, checkedFor, checkItem, evidenceRecord, inputChanges } from "./evidenceRecord";
import {
  approvable,
  decide,
  plan,
  emptyDraft,
  makeArchive,
  reviewChecks,
  scan,
  type Study,
  type Draft,
} from "./manuscriptWorkflow";
import { locate, parseFindings, reportedFindings, samePassage, trackedFindings } from "./findings";
import { reviewFile } from "./studyData";

const draft: Draft = {
  ...emptyDraft,
  body: "The mean was 4 [S8].",
  filename: "trial.csv",
  artifact: "x\n4",
  sources: [{ id: "s", ref: 8, title: "Trial", text: "The mean was 4." }],
};
const study: Study = {
  id: "review",
  task: "Audit my study",
  at: "t",
  draft,
  rounds: [
    {
      at: "t",
      stage: "review",
      jobs: [{ key: "a", label: "A", role: "Reviewer", id: "a", answer: "Check mean" }],
    },
  ],
  decisions: [
    { review: "a", reason: "Checked", action: "Resolved", at: "t", quote: "", source: "" },
  ],
  checked: [],
};
function complete(s: Study, d: Draft = draft) {
  return reviewChecks(s, d).reduce((next, item) => checkItem(next, d, item, true), s);
}
it("invalidates checks when a same-name input changes twice and retains valid legacy checks", () => {
  const old = { ...study, checked: reviewChecks(study, draft) };
  expect(approvable(old, draft)).toBe(true);
  const revision = { ...draft, artifact: "x\n5" };
  expect(checkedFor(old, revision)).toEqual([]);
  const checked = complete(old, revision);
  expect(approvable(checked, revision)).toBe(true);
  const later = { ...draft, artifact: "x\n6" };
  expect(approvable(checked, later)).toBe(false);
  expect(checkedFor(checkItem(checked, later, "review input", true), later)).toEqual([
    "review input",
  ]);
  expect(inputChanges(revision, later).analysis).toBe(true);
});
it("compares source snapshots by stable number even after reorder", () => {
  const added = { id: "q", ref: 7, title: "Protocol", text: "Test" };
  const after = { ...draft, sources: [added, ...draft.sources] };
  expect(inputChanges(draft, after)).toMatchObject({ added: ["S7"], removed: [], changed: [] });
  expect(
    inputChanges(after, { ...draft, sources: [{ ...draft.sources[0]!, text: "Changed" }] }),
  ).toMatchObject({ changed: ["S8"], removed: ["S7"] });
});
it("separates grouped and repeated citations and checks missing ids past the wording limit", () => {
  const long = { ...draft, body: "Trial [S8, s8]. " + "Data [S8]. ".repeat(98) + "Unknown [S99]." };
  const record = evidenceRecord(long, scan(long), study);
  expect(record.entries).toHaveLength(100);
  expect(record.markerCount).toBe(101);
  expect(record.entries[0]?.offset).toBe(record.entries[1]?.offset);
  expect(record.unscanned).toEqual([{ id: "S99", offset: long.body.indexOf("[S99]") }]);
  expect(record.missing).toEqual(["S99"]);
  expect(approvable(complete(study, long), long)).toBe(false);
});
it("requires a real source, a reason and a matching study for an assessment", () => {
  const missing = { ...draft, sources: [] };
  const record = evidenceRecord(draft, scan(draft), study);
  expect(
    assess(study, evidenceRecord(missing, scan(missing), study), 1, "supported", "Read", "t"),
  ).toBeUndefined();
  expect(assess(study, record, 1, "supported", " ", "t")).toBeUndefined();
  expect(assess({ ...study, id: "other" }, record, 1, "supported", "Read", "t")).toBeUndefined();
  expect(assess(study, record, 2, "supported", "Read", "t")).toBeUndefined();
});
it("keeps a verdict through edits elsewhere and asks again when its own text or evidence changes", () => {
  const claim = draft.body;
  const judged = assess(
    study,
    evidenceRecord(draft, scan(draft), study),
    1,
    "contradicted",
    "Wrong column",
    "t1",
  )!;
  const view = (next: Draft, record = judged) => evidenceRecord(next, scan(next), record);
  const elsewhere = { ...draft, title: "New title", body: "A new opening [S9].\n\n" + claim };
  expect(view(elsewhere).entries[1]?.assessment?.reason).toBe("Wrong column");
  expect(view(elsewhere)).toMatchObject({ outdated: 0, unresolved: 1 });
  expect(approvable(complete(judged, elsewhere), elsewhere)).toBe(false);
  for (const next of [
    { ...draft, body: claim.replace("[S8]", "again [S8]") },
    { ...draft, body: claim + " That did not hold later." },
    { ...draft, sources: draft.sources.map((s) => ({ ...s, text: s.text + " Corrected." })) },
  ]) {
    const changed = view(next);
    expect(changed.entries[0]).toMatchObject({ assessment: null, earlier: { at: "t1" } });
    expect(changed.outdated).toBe(1);
    const again = assess(judged, changed, 1, "supported", "Read again", "t2")!;
    expect(view(next, again)).toMatchObject({ outdated: 0, unresolved: 0 });
  }
  expect(view({ ...draft, body: "Entirely different words here [S8]." }).outdated).toBe(0);
});
it("keeps an assessment trail, blocks unresolved findings, and never carries verdicts to a changed input", async () => {
  const rows = scan(draft);
  const start = evidenceRecord(draft, rows, study);
  const conflict = assess(study, start, 1, "contradicted", "Wrong column", "t1")!;
  expect(approvable(complete(conflict), draft)).toBe(false);
  const corrected = assess(
    conflict,
    evidenceRecord(draft, rows, conflict),
    1,
    "supported",
    "Confirmed against table 3",
    "t2",
  )!;
  expect(approvable(corrected, draft)).toBe(false);
  expect(approvable(complete(corrected), draft)).toBe(true);
  expect(reviewFile(study.id).parse(corrected)).toEqual(corrected);
  expect(reviewFile(study.id).parse({ ...corrected, assessments: [{}] })).toBeNull();
  const revision = { ...draft, artifact: "x\n8" };
  const record = evidenceRecord(revision, scan(revision), corrected);
  expect(record.outdated).toBe(1);
  expect(record.entries[0]?.assessment).toBeNull();
  const { default: Zip } = await import("jszip");
  const zip = await Zip.loadAsync(await (await makeArchive(draft, [corrected])).arrayBuffer());
  expect(
    JSON.parse(await zip.file("evidence-record.json")!.async("text")).entries[0],
  ).toMatchObject({
    id: "S8",
    sourceKey: "s",
    assessment: { verdict: "supported", reason: "Confirmed against table 3" },
  });
  expect(await zip.file("SHA256SUMS")!.async("text")).toContain("evidence-record.json");
  expect(await zip.file("history.json")!.async("text")).toContain("Wrong column");
});

const report = (items: unknown) =>
  "The design is weak.\n\n```kepler-findings\n" + JSON.stringify(items) + "\n```\n";
const job = (id: string, role: string, answer: string) => ({
  key: id,
  label: id,
  role,
  id,
  answer,
});
it("keeps each reported criticism under its own ID until a person settles it", () => {
  const reviewed: Study = {
    ...study,
    decisions: [],
    rounds: [
      {
        at: "t",
        stage: "review",
        jobs: [
          job(
            "a",
            "Methods",
            report([
              { title: "No control group", severity: "critical", quote: "The mean was 4" },
              { title: "Small sample" },
            ]),
          ),
          job(
            "b",
            "Statistics",
            report([
              {
                title: "No spread given",
                severity: "minor",
                quote: "mean was 4 [S8]",
                disputes: ["R1.1"],
              },
            ]),
          ),
        ],
      },
    ],
  };
  const all = reportedFindings(reviewed.rounds);
  expect(all.map((f) => [f.id, f.severity])).toEqual([
    ["R1.1", "critical"],
    ["R1.2", "major"],
    ["R2.1", "minor"],
  ]);
  expect(samePassage(all[0]!, all, draft.body).map((f) => f.id)).toEqual(["R2.1"]);
  const answer = (s: Study, id: string, review: string, action: string) =>
    decide(s, {
      review,
      findingId: id,
      finding: "Any wording",
      action,
      reason: "Checked",
      at: "t",
      quote: "",
      source: "",
    })!;
  const partly = complete(
    answer(answer(reviewed, "R1.1", "a", "Resolved"), "R2.1", "b", "Declined"),
  );
  expect(trackedFindings(partly, "a").map((f) => f.decision?.action)).toEqual([
    "Resolved",
    undefined,
  ]);
  expect(approvable(partly, draft)).toBe(false);
  expect(approvable(complete(answer(partly, "R1.2", "a", "Resolved")), draft)).toBe(true);
  const next = plan(
    "Audit my study",
    draft,
    [{ key: "a", label: "A" } as never],
    "synthesis",
    reviewed.rounds,
  )[0]!;
  expect(next.prompt).toContain("R2.1");
  expect(next.prompt).not.toContain("```kepler-findings");
});
it("refuses a list it cannot show in full and finds quotes that a model retyped", () => {
  expect(parseFindings("No list", "a", 1)).toBeNull();
  expect(parseFindings("```kepler-findings\n[{]\n```", "a", 1)).toBeNull();
  expect(parseFindings(report([{ title: "Kept" }, { severity: "major" }]), "a", 1)).toBeNull();
  expect(
    parseFindings(report(Array.from({ length: 201 }, () => ({ title: "x" }))), "a", 1),
  ).toBeNull();
  expect(parseFindings(report([]), "a", 1)).toEqual([]);
  expect(
    locate("It\u2019s a \u201cbig\u201d\nrisk (p < .05).", 'It\'s a "big" risk (p < .05)'),
  ).toEqual([0, 27]);
  expect(locate("Nothing here", "missing text")).toBeNull();
});
