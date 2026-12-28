import type { Decision, Round, Study } from "./manuscriptWorkflow";

const severities = ["critical", "major", "minor"] as const;
export type Severity = (typeof severities)[number];
export type Finding = {
  /** Report number, then position in that report. Both only ever grow, so an ID never moves. */
  id: string;
  review: string;
  title: string;
  severity: Severity;
  /** Manuscript text the reviewer pointed at. It is a claim by the model until `locate` finds it. */
  quote: string;
  disputes: string[];
};
export const findingRequest =
  'After the report, add one fenced code block labelled kepler-findings that contains a JSON array with one object per separate criticism: {"title": short name, "severity": "critical", "major" or "minor", "quote": exact manuscript text it concerns or "", "disputes": IDs of earlier findings you disagree with, or []}. Copy quotes character for character. Return [] if you have no criticism. Do not merge different criticisms.';

const block = /^```[ \t]*kepler-findings[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gmu;

export const withoutFindings = (answer: string) => answer.replace(block, "").trimEnd();

/** Null when a report has no readable list. Its criticisms then have to be named by hand. */
export function parseFindings(answer: string, review: string, report: number): Finding[] | null {
  const raw = [...answer.matchAll(block)].at(-1)?.[1];
  if (raw === undefined) return null;
  let items: unknown;
  try {
    items = JSON.parse(raw);
  } catch {
    return null;
  }
  // A list too long to show in full is refused, so no criticism disappears silently.
  if (!Array.isArray(items) || items.length > 200) return null;
  const findings: Finding[] = [];
  for (const [index, item] of items.entries()) {
    if (typeof item?.title !== "string" || !item.title.trim()) return null;
    findings.push({
      id: `R${report}.${index + 1}`,
      review,
      title: item.title.trim().slice(0, 300),
      severity: severities.find((s) => s === item.severity) ?? "major",
      quote: typeof item.quote === "string" ? item.quote.trim() : "",
      disputes: Array.isArray(item.disputes)
        ? item.disputes.filter((id: unknown) => typeof id === "string")
        : [],
    });
  }
  return findings;
}

export const reportedFindings = (rounds: readonly Round[]) =>
  rounds
    .flatMap((round) => round.jobs)
    .flatMap((job, index) => (job.answer && parseFindings(job.answer, job.id, index + 1)) || []);

export type TrackedFinding = Partial<Finding> & {
  key: string;
  title: string;
  decision?: Decision;
};
/** The reviewer's own criticisms first, then the ones a researcher named. */
export function trackedFindings(study: Study, review: string): TrackedFinding[] {
  const latest = new Map<string, Decision>();
  for (const decision of study.decisions)
    if (decision.review === review)
      latest.set(decision.findingId ?? decision.finding?.trim() ?? "", decision);
  const reported = reportedFindings(study.rounds)
    .filter((finding) => finding.review === review)
    .map((finding) => {
      const decision = latest.get(finding.id);
      latest.delete(finding.id);
      return { ...finding, key: finding.id, ...(decision ? { decision } : {}) };
    });
  return [
    ...reported,
    ...[...latest].map(([key, decision]) => ({ key, title: decision.finding ?? "", decision })),
  ];
}

/** Finds a quote although a model straightened its quotation marks or rewrapped its lines. */
export function locate(body: string, quote: string): readonly [number, number] | null {
  const words = quote.trim().split(/\s+/u).filter(Boolean);
  if (!words.length || quote.length > 2000) return null;
  const pattern = words
    .map((word) =>
      word
        .replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")
        .replace(/['‘’]/gu, "['‘’]")
        .replace(/["“”]/gu, '["“”]')
        .replace(/[-–−]/gu, "[-–−]"),
    )
    .join("\\s+");
  const match = new RegExp(pattern, "u").exec(body);
  return match ? [match.index, match.index + match[0].length] : null;
}

/** Findings by other reports on overlapping text. Sharing a passage says nothing about who is right. */
export function samePassage(finding: Finding, all: readonly Finding[], body: string) {
  const own = locate(body, finding.quote);
  if (!own) return [];
  return all.filter((other) => {
    if (other.review === finding.review) return false;
    const range = locate(body, other.quote);
    return range !== null && range[0] < own[1] && own[0] < range[1];
  });
}
