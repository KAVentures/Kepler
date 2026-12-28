import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { citationMarkers, sourceId, uncitedClaims } from "@t3tools/client-runtime/research-room";
import { type Draft, draftJson, type Study, type scan } from "./manuscriptWorkflow";

export type Verdict = "supported" | "unclear" | "contradicted";
export type Assessment = {
  revision: string;
  citation: string;
  position: number;
  verdict: Verdict;
  reason: string;
  at: string;
  /** Its paragraph, source and analysis file. Missing in studies saved by earlier versions. */
  evidence?: string;
  claim?: string;
  /** The earlier assessment this one answers again. */
  replaces?: string;
};
type Rows = ReturnType<typeof scan>;

// Reuse the same revision primitive as study files. Never infer that two files
// with the same display name, size or citation number contain the same evidence.
export function draftRevision(draft: Draft) {
  return fileContentRevision(draftJson(draft));
}

export function checkedFor(study: Study, draft: Draft) {
  if (!study.checked.length) return [];
  // Legacy checklists have no snapshot of later edits. Only carry them forward
  // on the exact draft the reviewer received.
  return (study.checkedRevision ?? draftRevision(study.draft)) === draftRevision(draft)
    ? study.checked
    : [];
}

export function checkItem(study: Study, draft: Draft, item: string, value: boolean): Study {
  const checked = new Set(checkedFor(study, draft));
  if (value) checked.add(item);
  else checked.delete(item);
  return { ...study, checked: [...checked], checkedRevision: draftRevision(draft) };
}

export function inputChanges(before: Draft, after: Draft) {
  const sources = (d: Draft) => new Map(d.sources.map((s, i) => [sourceId(s, i), s]));
  const old = sources(before);
  const current = sources(after);
  return {
    manuscript: before.body !== after.body || before.title !== after.title,
    analysis: before.filename !== after.filename || before.artifact !== after.artifact,
    added: [...current.keys()].filter((id) => !old.has(id)),
    removed: [...old.keys()].filter((id) => !current.has(id)),
    changed: [...current.keys()].filter(
      (id) => old.has(id) && JSON.stringify(old.get(id)) !== JSON.stringify(current.get(id)),
    ),
  };
}

const paragraphAt = (body: string, offset: number) => {
  let from = 0;
  for (const gap of body.matchAll(/\n[^\S\n]*\n/gu)) {
    if (gap.index >= offset) return body.slice(from, gap.index).trim();
    from = gap.index + gap[0].length;
  }
  return body.slice(from).trim();
};
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu));
/** The share of words two claims have in common, from 0 to 1. */
function likeness(a: string, b: string) {
  if (a === b) return 1;
  const [left, right] = [wordsOf(a), wordsOf(b)];
  return [...left].filter((word) => right.has(word)).length / Math.max(left.size, right.size, 1);
}

export function evidenceRecord(draft: Draft, rows: Rows, study?: Study | null) {
  const revision = draftRevision(draft);
  const attachments = new Map(draft.sources.map((s, i) => [sourceId(s, i), s]));
  const markers = Array.from(citationMarkers(draft.body));
  const missing = [
    ...new Set(markers.filter((m) => !attachments.get(m.id)?.text.trim()).map((m) => m.id)),
  ];
  const analysisRevision = draft.artifact ? fileContentRevision(draft.artifact) : null;
  const sources = draft.sources.map((s, i) => ({
    citation: sourceId(s, i),
    key: s.id,
    version: s.record?.version ?? null,
    revision: fileContentRevision(JSON.stringify(s)),
  }));
  const sourceRevisions = new Map(sources.map((s) => [s.citation, s.revision]));
  const repeats = new Map<string, number>();
  const keys = rows.map((row) => {
    const paragraph = paragraphAt(draft.body, markers[row.position - 1]?.offset ?? 0);
    const place = row.id + "\n" + paragraph;
    const repeat = (repeats.get(place) ?? 0) + 1;
    repeats.set(place, repeat);
    return fileContentRevision(
      JSON.stringify([
        place,
        repeat,
        row.claim,
        sourceRevisions.get(row.id),
        draft.filename,
        analysisRevision,
      ]),
    );
  });
  const latest = new Map<string, Assessment>();
  for (const entry of study?.assessments ?? []) {
    if (entry.replaces) latest.delete(entry.replaces);
    latest.set(entry.evidence ?? entry.revision + ":" + String(entry.position), entry);
  }
  const assessments = rows.map((row, i) => {
    const old = latest.get(revision + ":" + String(row.position));
    return latest.get(keys[i]!) ?? (old?.citation === row.id ? old : null);
  });
  const current = new Set(assessments);
  const stale = new Set([...latest.values()].filter((entry) => !current.has(entry)));
  // An edited claim keeps its citation and most of its words.
  const earlier = rows.map((row, i) => {
    if (assessments[i]) return null;
    let best: Assessment | null = null;
    let score = 0.5;
    for (const entry of stale) {
      if (entry.citation !== row.id || !entry.claim || !row.claim) continue;
      const next = likeness(entry.claim, row.claim);
      // Of two equal matches, the later assessment counts.
      if (next >= score) [best, score] = [entry, next];
    }
    if (best) stale.delete(best);
    return best;
  });
  const entries = rows.map((row, i) => {
    const source = attachments.get(row.id);
    return {
      ...row,
      offset: markers[row.position - 1]?.offset,
      sourceKey: source?.id ?? null,
      doi: source?.record?.doi ?? null,
      version: source?.record?.version ?? null,
      hasText: Boolean(source?.text.trim()),
      evidence: keys[i]!,
      assessment: assessments[i] ?? null,
      /** What was decided before this claim or its evidence changed. */
      earlier: earlier[i] ?? null,
    };
  });
  const unresolved = entries.filter(
    (e) => e.assessment && e.assessment.verdict !== "supported",
  ).length;
  return {
    revision,
    reviewId: study?.id ?? null,
    reviewedRevision: study ? draftRevision(study.draft) : null,
    analysisRevision,
    changes: study ? inputChanges(study.draft, draft) : null,
    outdated: entries.filter((e) => e.earlier).length + [...stale].filter((e) => !e.claim).length,
    unresolved,
    entries,
    missing,
    markerCount: markers.length,
    unscanned: markers.slice(rows.length),
    uncited: uncitedClaims(draft.body),
    sources,
  };
}

export function assess(
  study: Study,
  record: ReturnType<typeof evidenceRecord>,
  position: number,
  verdict: Verdict,
  note: string,
  at: string,
): Study | undefined {
  const row = record.entries[position - 1];
  const reason = note.trim();
  if (
    record.reviewId !== study.id ||
    !row?.hasText ||
    !row.claim ||
    !reason ||
    reason.length > 1000
  )
    return;
  const entry: Assessment = {
    revision: record.revision,
    citation: row.id,
    position,
    verdict,
    reason,
    at,
    evidence: row.evidence,
    claim: row.claim,
    ...(row.earlier?.evidence && { replaces: row.earlier.evidence }),
  };
  return { ...study, assessments: [...(study.assessments ?? []), entry], checked: [] };
}
