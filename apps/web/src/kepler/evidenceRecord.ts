import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { citationMarkers, sourceId, uncitedClaims } from "@t3tools/client-runtime/research-room";
import type { Draft, Study, scan } from "./manuscriptWorkflow";

export type Verdict = "supported" | "unclear" | "contradicted";
export type Assessment = {
  revision: string;
  citation: string;
  position: number;
  verdict: Verdict;
  reason: string;
  at: string;
};
type Rows = ReturnType<typeof scan>;

// Reuse the same revision primitive as study files. Never infer that two files
// with the same display name, size or citation number contain the same evidence.
export function draftRevision(draft: Draft) {
  return fileContentRevision(JSON.stringify(draft));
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

export function evidenceRecord(draft: Draft, rows: Rows, study?: Study | null) {
  const revision = draftRevision(draft);
  const attachments = new Map(draft.sources.map((s, i) => [sourceId(s, i), s]));
  const markers = Array.from(citationMarkers(draft.body));
  const missing = [
    ...new Set(markers.filter((m) => !attachments.get(m.id)?.text.trim()).map((m) => m.id)),
  ];
  const assessments = new Map<number, Assessment>();
  let outdated = 0;
  for (const entry of study?.assessments ?? []) {
    if (entry.revision !== revision) {
      outdated++;
      continue;
    }
    if (rows[entry.position - 1]?.id === entry.citation) assessments.set(entry.position, entry);
  }
  const entries = rows.map((row) => {
    const source = attachments.get(row.id);
    return {
      ...row,
      offset: markers[row.position - 1]?.offset,
      sourceKey: source?.id ?? null,
      doi: source?.record?.doi ?? null,
      version: source?.record?.version ?? null,
      hasText: Boolean(source?.text.trim()),
      assessment: assessments.get(row.position) ?? null,
    };
  });
  const unresolved = entries.filter(
    (e) => e.assessment && e.assessment.verdict !== "supported",
  ).length;
  return {
    revision,
    reviewId: study?.id ?? null,
    reviewedRevision: study ? draftRevision(study.draft) : null,
    analysisRevision: draft.artifact ? fileContentRevision(draft.artifact) : null,
    changes: study ? inputChanges(study.draft, draft) : null,
    outdated,
    unresolved,
    entries,
    missing,
    markerCount: markers.length,
    unscanned: markers.slice(rows.length),
    uncited: uncitedClaims(draft.body),
    sources: draft.sources.map((s, i) => ({
      citation: sourceId(s, i),
      key: s.id,
      version: s.record?.version ?? null,
      revision: fileContentRevision(JSON.stringify(s)),
    })),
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
  };
  return { ...study, assessments: [...(study.assessments ?? []), entry], checked: [] };
}
