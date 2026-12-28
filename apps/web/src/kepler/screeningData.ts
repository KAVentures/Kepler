import {
  biasTools,
  emptyExtraction,
  markDuplicates,
  uniqueRecords,
  votesOn,
  type Ballot,
  type BiasTool,
  type Extraction,
  type Measure,
  type ScreenRecord,
  type ScreeningFlow,
  type Settled,
} from "@t3tools/client-runtime/research-room";
import type { Citation } from "./researchPlatforms";
import type { StudyFileKind } from "./studyFiles";

export type Paper = ScreenRecord & { record: Citation };
export type Search = {
  id: string;
  source: string;
  query: string;
  /** The day the search was run, as the researcher typed it. */
  date: string;
  /** How many results the database reported, which can differ from what its export holds. */
  found: number | null;
  files: number[];
  skipped: number;
};
export type Screening = {
  nextRecord: number;
  nextFile: number;
  criteria: string;
  reasons: string[];
  needed: 1 | 2;
  reviewers: string[];
  searches: Search[];
  settled: Settled;
  /** What to collect from included papers. Absent until somebody changes the defaults. */
  fields?: string[];
  tool?: BiasTool;
  /** Set when the results are combined. `outcome` names the one result every paper gives. */
  pooling?: { measure: Measure; outcome: string } | undefined;
};
export const defaultFields = [
  "Country and setting",
  "Study design",
  "Participants",
  "Sample size per group",
  "Intervention",
  "Comparison",
  "Outcome and time point",
  "Result with uncertainty",
  "Funding and conflicts",
];
type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isVotes = (value: unknown) =>
  isObject(value) &&
  Object.values(value).every(
    (vote) =>
      isObject(vote) &&
      ["include", "maybe", "exclude", "missing"].includes(String(vote.choice)) &&
      (vote.reason === undefined || typeof vote.reason === "string"),
  );
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export const screeningFile: StudyFileKind<Screening> = {
  name: "screening.json",
  empty: {
    nextRecord: 1,
    nextFile: 1,
    criteria: "",
    reasons: ["Wrong population", "Wrong intervention", "Wrong outcome", "Wrong study design"],
    needed: 2,
    reviewers: [],
    searches: [],
    settled: { title: {}, full: {} },
  },
  parse: (data) =>
    isObject(data) &&
    typeof data.nextRecord === "number" &&
    typeof data.nextFile === "number" &&
    typeof data.criteria === "string" &&
    (data.needed === 1 || data.needed === 2) &&
    strings(data.reasons) &&
    strings(data.reviewers) &&
    (data.fields === undefined || strings(data.fields)) &&
    (data.tool === undefined ||
      (typeof data.tool === "string" && Object.hasOwn(biasTools, data.tool))) &&
    (data.pooling === undefined ||
      (isObject(data.pooling) &&
        (data.pooling.measure === "ratio" || data.pooling.measure === "difference") &&
        typeof data.pooling.outcome === "string")) &&
    Array.isArray(data.searches) &&
    data.searches.every(
      (item) =>
        isObject(item) &&
        (["id", "source", "query", "date"] as const).every(
          (key) => typeof item[key] === "string",
        ) &&
        Array.isArray(item.files),
    ) &&
    isObject(data.settled) &&
    isVotes(data.settled.title) &&
    isVotes(data.settled.full)
      ? (data as Screening)
      : null,
};

const kinds = new Map<string, unknown>();
function kind<T>(name: string, empty: T, parse: (data: unknown) => T | null) {
  const known = kinds.get(name) as StudyFileKind<T> | undefined;
  if (known) return known;
  const made: StudyFileKind<T> = { name, empty, parse };
  kinds.set(name, made);
  return made;
}
export const papersFile = (number: number) =>
  kind<{ items: Paper[] }>("screening/records-" + number + ".json", { items: [] }, (data) =>
    isObject(data) &&
    Array.isArray(data.items) &&
    data.items.every(
      (item) =>
        isObject(item) &&
        typeof item.id === "string" &&
        isObject(item.record) &&
        (["title", "doi", "date", "abstract", "url"] as const).every(
          (key) => typeof (item.record as Loose)[key] === "string",
        ) &&
        strings(item.record.authors),
    )
      ? { items: data.items as Paper[] }
      : null,
  );
/** One file per reviewer, so two people screening at once never overwrite each other. */
export const ballotFile = (reviewer: number) =>
  kind<Ballot>("screening/votes-" + (reviewer + 1) + ".json", { title: {}, full: {} }, (data) =>
    isObject(data) && isVotes(data.title) && isVotes(data.full) ? (data as Ballot) : null,
  );

const isEntries = (value: unknown, keys: readonly string[]) =>
  isObject(value) &&
  Object.values(value).every(
    (entry) => isObject(entry) && keys.every((key) => typeof entry[key] === "string"),
  );
/** One file per paper, so two people can work on different papers at once. */
export const extractionFile = (record: string) =>
  kind<Extraction>("screening/data-" + record + ".json", emptyExtraction, (data) =>
    isObject(data) &&
    typeof data.by === "string" &&
    typeof data.at === "string" &&
    isEntries(data.values, ["value", "quote"]) &&
    isObject(data.bias) &&
    Object.values(data.bias).every((tool) => isEntries(tool, ["level", "reason"])) &&
    (data.effect === undefined ||
      (isObject(data.effect) &&
        ["estimate", "low", "high"].every(
          (key) => typeof (data.effect as Loose)[key] === "string",
        ))) &&
    (data.checked === undefined || (isObject(data.checked) && typeof data.checked.by === "string"))
      ? (data as Extraction)
      : null,
  );

const fileBytes = 900_000;
/** Splits an import over files that each stay below what a study folder can read back. */
export function splitPapers(papers: readonly Paper[]) {
  const encoder = new TextEncoder();
  const files: Paper[][] = [[]];
  let size = 0;
  for (const paper of papers) {
    const bytes = encoder.encode(JSON.stringify({ items: [paper] }, null, 2)).length;
    if (size + bytes > fileBytes && files.at(-1)!.length) {
      files.push([]);
      size = 0;
    }
    files.at(-1)!.push(paper);
    size += bytes;
  }
  return files;
}
export function numberPapers(
  plan: Pick<Screening, "nextRecord">,
  search: string,
  existing: readonly Paper[],
  records: readonly Citation[],
) {
  return markDuplicates(
    existing,
    records.map((record, i): Paper => ({ id: "R" + (plan.nextRecord + i), search, record })),
  );
}
/** Changes which record this one repeats, or none. A repeat of a repeat points at the original. */
export function relabel(papers: readonly Paper[], id: string, target: string | null) {
  const { unique } = uniqueRecords(papers);
  if (target !== null && (target === id || !unique.some((item) => item.id === target))) return null;
  // Others that repeat this record would be left pointing at a duplicate.
  if (target !== null && papers.some((item) => item.duplicateOf === id)) return null;
  return (item: Paper): Paper => {
    if (item.id !== id) return item;
    const { duplicateOf: _, ...rest } = item;
    return target === null ? rest : { ...rest, duplicateOf: target };
  };
}

// A cell that starts like a formula would run when a spreadsheet opens the file.
const cell = (value: string | number) => {
  const text = String(value).replace(/\s+/gu, " ").trim();
  return '"' + (/^[=+\-@]/u.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
};
const csv = (rows: readonly (readonly (string | number)[])[]) =>
  "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";

export function decisionsCsv(
  plan: Screening,
  flow: ScreeningFlow<Paper>,
  papers: readonly Paper[],
  ballots: readonly Ballot[],
) {
  const rows = new Map(flow.rows.map((row) => [row.item.id, row]));
  const repeats = new Map(flow.duplicates.map(({ item, of }) => [item.id, of]));
  const sources = new Map(plan.searches.map((search) => [search.id, search.source]));
  const stages = ["title", "full"] as const;
  return csv([
    [
      "Record",
      "Database",
      "Title",
      "Authors",
      "Date",
      "DOI",
      "Duplicate of",
      ...stages.flatMap((stage) => [
        ...plan.reviewers.map((name) => name + " (" + stage + ")"),
        "Outcome (" + stage + ")",
        "Reason (" + stage + ")",
        "Settled by (" + stage + ")",
      ]),
    ],
    ...papers.map((paper) => {
      const row = rows.get(paper.id);
      return [
        paper.id,
        sources.get(paper.search) ?? "",
        paper.record.title,
        paper.record.authors.join("; "),
        paper.record.date,
        paper.record.doi,
        repeats.get(paper.id) ?? "",
        ...stages.flatMap((stage) => {
          const result = row?.[stage];
          const votes = votesOn(ballots, stage, paper.id);
          const settled = plan.settled[stage][paper.id];
          return [
            ...plan.reviewers.map((_, i) => {
              const vote = votes.find((item) => item.reviewer === i);
              return vote ? [vote.choice, vote.reason].filter(Boolean).join(": ") : "";
            }),
            result?.state === "decided" ? result.choice : (result?.state ?? ""),
            result?.state === "decided" ? result.reason : "",
            settled ? settled.by + (settled.note ? ": " + settled.note : "") : "",
          ];
        }),
      ];
    }),
  ]);
}
export function flowCsv(plan: Screening, flow: ScreeningFlow, papers: readonly Paper[]) {
  const { counts } = flow;
  return csv([
    ["PRISMA 2020 flow", flow.complete ? "Complete" : "In progress, counts will change"],
    ...plan.searches.map((search) => [
      "Records identified from " + search.source,
      papers.filter((paper) => paper.search === search.id).length,
      search.date,
      search.query,
      search.found === null ? "" : "Database reported " + search.found,
    ]),
    ["Records identified", counts.identified],
    ["Duplicate records removed", counts.duplicates],
    ["Records screened", counts.screened],
    ["Records excluded", counts.excluded],
    ["Reports sought for retrieval", counts.sought],
    ["Reports not retrieved", counts.missing],
    ["Reports assessed for eligibility", counts.assessed],
    ...counts.reasons.map(({ reason, total }) => ["Reports excluded: " + reason, total]),
    ["Reports included", counts.included],
    ["Eligibility criteria", plan.criteria],
  ]);
}

export function extractionCsv(
  rows: readonly { paper: Paper; extraction: Extraction; state: { done: boolean } }[],
  fields: readonly string[],
  tool: BiasTool,
) {
  const { domains } = biasTools[tool];
  return csv([
    [
      "Record",
      "Title",
      "Authors",
      "Date",
      "DOI",
      ...fields.flatMap((field) => [field, field + " (quote)"]),
      ...domains.flatMap((domain) => [tool + ": " + domain, tool + ": " + domain + " (reason)"]),
      "Estimate",
      "95% CI low",
      "95% CI high",
      "Last edited by",
      "Checked by",
      "Finished",
    ],
    ...rows.map(({ paper, extraction, state }) => [
      paper.id,
      paper.record.title,
      paper.record.authors.join("; "),
      paper.record.date,
      paper.record.doi,
      ...fields.flatMap((field) => [
        extraction.values[field]?.value ?? "",
        extraction.values[field]?.quote ?? "",
      ]),
      ...domains.flatMap((domain) => [
        extraction.bias[tool]?.[domain]?.level ?? "",
        extraction.bias[tool]?.[domain]?.reason ?? "",
      ]),
      extraction.effect?.estimate ?? "",
      extraction.effect?.low ?? "",
      extraction.effect?.high ?? "",
      extraction.by,
      extraction.checked?.by ?? "",
      state.done ? "Yes" : "No",
    ]),
  ]);
}
