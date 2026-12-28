import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { reviewFile, reviewsFile, type ReviewEntry } from "./studyData";
import { readStudyFile, studyFile, type StudyFileKind } from "./studyFiles";
import type { Study } from "./manuscriptWorkflow";

// A normal background refresh may keep showing cached data when disconnected.
// A new export must not silently fall back to that cache or omit a listed review.
export async function fresh<T>(project: EnvironmentProject, kind: StudyFileKind<T>) {
  const store = studyFile(project, kind);
  if (!(await store.flush()) || store.getSnapshot().problem) return null;
  const data = await readStudyFile(project, store.path);
  if (!data || data.truncated) return null;
  if (data.revision === null) return kind.legacy?.(project) ?? kind.empty;
  try {
    return kind.parse(JSON.parse(data.contents));
  } catch {
    return null;
  }
}

export async function exportHistory(project: EnvironmentProject, entries: readonly ReviewEntry[]) {
  const index = await fresh(project, reviewsFile);
  if (!index || index.items.length !== entries.length) return null;
  const history: Study[] = [];
  const seen = new Set<string>();
  for (const [i, entry] of entries.entries()) {
    if (!entry.id || seen.has(entry.id) || index.items[i]?.id !== entry.id) return null;
    seen.add(entry.id);
    const review = await fresh(project, reviewFile(entry.id));
    if (!review || review.id !== entry.id || review.task !== entry.task || review.at !== entry.at)
      return null;
    history.push(review);
  }
  return history;
}
