import { expect, it } from "vite-plus/test";
import { assess, checkedFor, checkItem, evidenceRecord, inputChanges } from "./evidenceRecord";
import {
  approvable,
  emptyDraft,
  makeArchive,
  reviewChecks,
  scan,
  type Study,
  type Draft,
} from "./manuscriptWorkflow";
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
  expect(record.outdated).toBe(2);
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
