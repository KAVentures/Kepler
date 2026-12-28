import { expect, it } from "vite-plus/test";
import {
  markDuplicates,
  screeningFlow,
  screeningQueue,
  uniqueRecords,
  votesKey,
  votesOn,
  type Ballot,
  type Choice,
  type ScreenRecord,
  type Settled,
} from "./screening.ts";

const paper = (id: number, title = "Paper " + id, doi = "", date = "2020"): ScreenRecord => ({
  id: "R" + id,
  search: "a",
  record: { title, doi, date },
});
const nothing: Settled = { title: {}, full: {} };
const ballot = (
  title: Record<string, Choice>,
  full: Record<string, Choice | [Choice, string]> = {},
): Ballot => {
  const votes = (input: Record<string, Choice | [Choice, string]>) =>
    Object.fromEntries(
      Object.entries(input).map(([id, value]) => [
        id,
        typeof value === "string"
          ? { choice: value, at: "t" }
          : { choice: value[0], reason: value[1], at: "t" },
      ]),
    );
  return { title: votes(title), full: votes(full) };
};

it("keeps different papers apart and names the record each duplicate repeats", () => {
  const first = [
    paper(1, "Sleep and memory in older adults", "10.1/A"),
    paper(2, "Editorial", "", "2019"),
    paper(3, "Naps improve recall in children at school", "", ""),
  ];
  const next = [
    paper(4, "Another title", "10.1/a"),
    paper(5, "Sleep and memory in older adults", "10.1/b"),
    paper(6, "Sleep & Memory in Older Adults."),
    paper(7, "Sleep and memory in older adults:", "", "2020 Mar"),
    paper(8, "Editorial", "", "2021"),
    paper(9, "editorial.", "", "2019 Jan"),
    paper(10, "Naps improve recall in children at school", "", "2022"),
    paper(11, "Editorial", "", ""),
  ];
  expect(markDuplicates(first, next).map((r) => r.duplicateOf)).toEqual([
    "R1",
    undefined,
    undefined,
    "R1",
    undefined,
    "R2",
    "R3",
    undefined,
  ]);
});
it("promotes one repeat when the search holding the original is removed", () => {
  const left = [{ ...paper(4), duplicateOf: "R1" }, { ...paper(6), duplicateOf: "R1" }, paper(7)];
  const { unique, duplicates } = uniqueRecords(left);
  expect(unique.map((r) => r.id)).toEqual(["R4", "R7"]);
  expect(duplicates.map((d) => [d.item.id, d.of])).toEqual([["R6", "R4"]]);
});

// The PRISMA 2020 boxes worked out by hand for eleven records and two reviewers.
it("reproduces a hand-counted study flow and its totals add up", () => {
  const records = [
    ...Array.from({ length: 10 }, (_, i) => paper(i + 1)),
    { ...paper(11), duplicateOf: "R1" },
  ];
  const all = (choice: Choice, ids: number[]) =>
    Object.fromEntries(ids.map((id) => ["R" + id, choice]));
  const a = ballot(
    { ...all("exclude", [1, 2, 3]), ...all("include", [4, 5, 6, 7, 8, 9]), ...all("maybe", [10]) },
    {
      R4: ["exclude", "Wrong population"],
      R5: ["exclude", "Wrong population"],
      R6: ["exclude", "No outcome"],
      R7: "missing",
      R8: "include",
      R9: "include",
      R10: "include",
    },
  );
  const b = ballot(
    { ...all("exclude", [1, 2, 3, 4]), ...all("include", [5, 6, 7, 8, 9, 10]) },
    {
      R4: ["exclude", "Wrong population"],
      R5: ["exclude", "No outcome"],
      R6: ["exclude", "No outcome"],
      R7: "missing",
      R8: "include",
      R9: "include",
      R10: ["exclude", "Wrong population"],
    },
  );
  const open = screeningFlow(records, [a, b], 2, nothing);
  expect(open.complete).toBe(false);
  expect(open.conflicts).toEqual({ title: 1, full: 2 });

  const settle = (stage: "title" | "full", id: string, choice: Choice, reason?: string) => ({
    [id]: {
      choice,
      ...(reason ? { reason } : {}),
      at: "t",
      by: "Lead",
      note: "",
      over: votesKey(votesOn([a, b], stage, id)),
    },
  });
  const settled: Settled = {
    title: settle("title", "R4", "include"),
    full: {
      ...settle("full", "R5", "exclude", "No outcome"),
      ...settle("full", "R10", "include"),
    },
  };
  const { counts, complete } = screeningFlow(records, [a, b], 2, settled);
  expect(complete).toBe(true);
  expect(counts).toEqual({
    identified: 11,
    duplicates: 1,
    screened: 10,
    excluded: 3,
    sought: 7,
    missing: 1,
    assessed: 6,
    reasons: [
      { reason: "Wrong population", total: 1 },
      { reason: "No outcome", total: 2 },
    ],
    included: 3,
  });
  const excluded = counts.reasons.reduce((sum, { total }) => sum + total, 0);
  expect(counts.identified - counts.duplicates).toBe(counts.excluded + counts.sought);
  expect(counts.assessed).toBe(excluded + counts.included);

  // A vote changed after the decision reopens it rather than silently keeping the old answer.
  const changed: Ballot = { ...b, full: { ...b.full, R10: { choice: "missing", at: "u" } } };
  expect(screeningFlow(records, [a, changed], 2, settled).conflicts.full).toBe(1);
});
it("offers each reviewer only unjudged records and waits for the second vote", () => {
  const records = [paper(1), paper(2)];
  const ballots = [ballot({ R1: "include", R2: "exclude" }), ballot({ R1: "exclude" }), ballot({})];
  const flow = screeningFlow(records, ballots, 2, nothing);
  expect(flow.rows.map((row) => row.title.state)).toEqual(["conflict", "waiting"]);
  const queue = (who: number) => screeningQueue(flow, ballots, "title", who).map((r) => r.item.id);
  expect([queue(0), queue(1), queue(2)]).toEqual([[], ["R2"], ["R2"]]);
  expect(screeningFlow(records, ballots.slice(0, 1), 1, nothing).counts.excluded).toBe(1);
});
