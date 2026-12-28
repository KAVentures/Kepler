export type ScreenStage = "title" | "full";
export type Choice = "include" | "maybe" | "exclude" | "missing";
export type Vote = { choice: Choice; reason?: string; at: string };
export type Ballot = { title: Record<string, Vote>; full: Record<string, Vote> };
/** A named person's final word. `over` names the votes it was made on, so a later vote reopens it. */
export type Settlement = Vote & { by: string; note: string; over: string };
export type Settled = Record<ScreenStage, Record<string, Settlement>>;
export type ScreenRecord = {
  id: string;
  search: string;
  record: { title: string; doi: string; date: string };
  duplicateOf?: string;
};
export type Outcome =
  | { state: "waiting" | "conflict" }
  | { state: "decided"; choice: Exclude<Choice, "maybe">; reason: string };

const words = (title: string) =>
  title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const year = (date: string) => /\b\d{4}\b/u.exec(date)?.[0] ?? "";

/**
 * Names the earlier record each new one repeats. Two different DOIs are two papers whatever their
 * titles, and a short title such as "Editorial" proves nothing without a matching year.
 */
export function markDuplicates<R extends ScreenRecord>(
  existing: readonly R[],
  added: readonly R[],
): R[] {
  const byDoi = new Map<string, string>();
  const byTitle = new Map<string, { id: string; doi: string; year: string }[]>();
  const find = ({ record }: R) => {
    const doi = record.doi.toLowerCase();
    const same = doi && byDoi.get(doi);
    if (same) return same;
    const title = words(record.title);
    const date = year(record.date);
    return byTitle.get(title.join(" "))?.find((other) => {
      if (doi && other.doi) return false;
      return date && other.year ? date === other.year : title.length >= 5;
    })?.id;
  };
  const remember = ({ id, record }: R) => {
    const doi = record.doi.toLowerCase();
    if (doi && !byDoi.has(doi)) byDoi.set(doi, id);
    const title = words(record.title).join(" ");
    if (!title) return;
    const entry = { id, doi, year: year(record.date) };
    const known = byTitle.get(title);
    if (known) known.push(entry);
    else byTitle.set(title, [entry]);
  };
  for (const item of uniqueRecords(existing).unique) remember(item);
  return added.map((item) => {
    const duplicateOf = find(item);
    if (duplicateOf) return { ...item, duplicateOf };
    remember(item);
    return item;
  });
}

/** When the record that others repeat is removed with its search, the first of them takes its place. */
export function uniqueRecords<R extends ScreenRecord>(records: readonly R[]) {
  const ids = new Set(records.map((item) => item.id));
  const heirs = new Map<string, string>();
  const unique: R[] = [];
  const duplicates: { item: R; of: string }[] = [];
  for (const item of records) {
    const target = item.duplicateOf;
    const of = target && (ids.has(target) ? target : heirs.get(target));
    if (of) duplicates.push({ item, of });
    else {
      if (target) heirs.set(target, item.id);
      unique.push(item);
    }
  }
  return { unique, duplicates };
}

export function votesOn(ballots: readonly Ballot[], stage: ScreenStage, id: string) {
  return ballots.flatMap((ballot, reviewer) => {
    const vote = Object.hasOwn(ballot[stage], id) ? ballot[stage][id] : undefined;
    return vote ? [{ reviewer, ...vote }] : [];
  });
}
export const votesKey = (votes: ReturnType<typeof votesOn>) =>
  JSON.stringify(votes.map((vote) => [vote.reviewer, vote.choice, vote.reason ?? ""]));

function outcome(
  votes: ReturnType<typeof votesOn>,
  needed: number,
  settlement: Settlement | undefined,
): Outcome {
  if (votes.length < needed) return { state: "waiting" };
  const settle = ({ choice, reason }: Vote): Outcome => ({
    state: "decided",
    // An unsure reviewer sends the paper on to be read in full.
    choice: choice === "maybe" ? "include" : choice,
    reason: choice === "exclude" ? (reason ?? "") : "",
  });
  if (settlement && settlement.over === votesKey(votes)) return settle(settlement);
  const results = votes.map(settle);
  const [first] = results;
  // Each excluded report is counted under one reason, so reviewers have to agree on that too.
  return first && results.every((other) => JSON.stringify(other) === JSON.stringify(first))
    ? first
    : { state: "conflict" };
}

export function screeningFlow<R extends ScreenRecord>(
  records: readonly R[],
  ballots: readonly Ballot[],
  needed: number,
  settled: Settled,
) {
  const { unique, duplicates } = uniqueRecords(records);
  const rows = unique.map((item) => {
    const judge = (stage: ScreenStage) =>
      outcome(
        votesOn(ballots, stage, item.id),
        needed,
        Object.hasOwn(settled[stage], item.id) ? settled[stage][item.id] : undefined,
      );
    const title = judge("title");
    const eligible = title.state === "decided" && title.choice === "include";
    return { item, title, full: eligible ? judge("full") : null };
  });
  const count = (test: (row: (typeof rows)[number]) => boolean) => rows.filter(test).length;
  const decided = (result: Outcome | null, choice: Choice) =>
    result?.state === "decided" && result.choice === choice;
  const reasons = new Map<string, number>();
  for (const { full } of rows)
    if (full?.state === "decided" && full.choice === "exclude")
      reasons.set(full.reason, (reasons.get(full.reason) ?? 0) + 1);
  const sought = count((row) => row.full !== null);
  const missing = count((row) => decided(row.full, "missing"));
  const waiting = {
    title: count((row) => row.title.state === "waiting"),
    full: count((row) => row.full?.state === "waiting"),
  };
  const conflicts = {
    title: count((row) => row.title.state === "conflict"),
    full: count((row) => row.full?.state === "conflict"),
  };
  return {
    rows,
    duplicates,
    waiting,
    conflicts,
    /** The boxes of the PRISMA 2020 flow diagram. They add up once `complete` is true. */
    counts: {
      identified: records.length,
      duplicates: duplicates.length,
      screened: unique.length,
      excluded: count((row) => decided(row.title, "exclude")),
      sought,
      missing,
      assessed: sought - missing,
      reasons: [...reasons].map(([reason, total]) => ({ reason, total })),
      included: count((row) => decided(row.full, "include")),
    },
    complete:
      unique.length > 0 && !waiting.title && !waiting.full && !conflicts.title && !conflicts.full,
  };
}
export type ScreeningFlow<R extends ScreenRecord = ScreenRecord> = ReturnType<
  typeof screeningFlow<R>
>;

/** What this reviewer still has to judge, without revealing what anyone else chose. */
export function screeningQueue<R extends ScreenRecord>(
  flow: ScreeningFlow<R>,
  ballots: readonly Ballot[],
  stage: ScreenStage,
  reviewer: number,
) {
  return flow.rows.filter(
    (row) =>
      row[stage]?.state === "waiting" &&
      !votesOn(ballots, stage, row.item.id).some((vote) => vote.reviewer === reviewer),
  );
}

export function castVote(
  ballot: Ballot,
  stage: ScreenStage,
  id: string,
  vote: Vote | null,
): Ballot {
  const { [id]: _, ...others } = ballot[stage];
  return { ...ballot, [stage]: vote ? { ...others, [id]: vote } : others };
}

export const includedRecords = <R extends ScreenRecord>(flow: ScreeningFlow<R>): R[] =>
  flow.rows.flatMap(({ item, full }) =>
    full?.state === "decided" && full.choice === "include" ? [item] : [],
  );
