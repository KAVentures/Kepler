import {
  extractionState,
  includedRecords,
  screeningFlow,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { fresh } from "./exportHistory";
import {
  ballotFile,
  decisionsCsv,
  defaultFields,
  extractionCsv,
  extractionFile,
  flowCsv,
  papersFile,
  screeningFile,
} from "./screeningData";
import type { StudyFileKind } from "./studyFiles";

const json = (data: unknown) => JSON.stringify(data, null, 2) + "\n";

/** The review's files by their names in the study folder, plus its tables. Null if any is unreadable. */
export async function exportScreening(
  project: EnvironmentProject,
): Promise<Record<string, string> | null> {
  const all = async <T>(kinds: readonly StudyFileKind<T>[]) => {
    const values = await Promise.all(kinds.map((kind) => fresh(project, kind)));
    return values.every((value) => value !== null) ? (values as T[]) : null;
  };
  const plan = await fresh(project, screeningFile);
  if (!plan) return null;
  const numbers = plan.searches.flatMap((search) => search.files);
  if (!numbers.length) return {};
  const [library, ballots] = await Promise.all([
    all(numbers.map(papersFile)),
    all(plan.reviewers.map((_, i) => ballotFile(i))),
  ]);
  // An imported file always holds papers, so an empty one means it is gone.
  if (!library || !ballots || library.some((file) => !file.items.length)) return null;
  const papers = library.flatMap((file) => file.items);
  const flow = screeningFlow(papers, ballots, plan.needed, plan.settled);
  const included = includedRecords(flow);
  const extractions = await all(included.map((paper) => extractionFile(paper.id)));
  if (!extractions) return null;
  const fields = plan.fields ?? defaultFields;
  const tool = plan.tool ?? "RoB 2";
  const rows = included.map((paper, i) => ({
    paper,
    extraction: extractions[i]!,
    state: extractionState(extractions[i]!, fields, tool, plan.needed),
  }));
  return {
    [screeningFile.name]: json(plan),
    ...Object.fromEntries(numbers.map((n, i) => [papersFile(n).name, json(library[i])])),
    ...Object.fromEntries(ballots.map((ballot, i) => [ballotFile(i).name, json(ballot)])),
    ...Object.fromEntries(
      rows
        .filter(({ state }) => state.started)
        .map(({ paper, extraction }) => [extractionFile(paper.id).name, json(extraction)]),
    ),
    "screening/flow.csv": flowCsv(plan, flow, papers),
    "screening/decisions.csv": decisionsCsv(plan, flow, papers, ballots),
    ...(included.length && { "screening/extracted-data.csv": extractionCsv(rows, fields, tool) }),
  };
}
