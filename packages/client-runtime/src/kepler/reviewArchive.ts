import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { sourceId } from "./researchEvidence.ts";

export function analysis(text: string) {
  const lines = text.trim().split(/\r?\n/u);
  if (lines.length < 2 || /["']/u.test(text)) return null;
  const split = (line: string) => line.split(",").map((x) => x.trim());
  const headers = split(lines[0]!);
  const rows = lines.slice(1).map(split);
  if (
    headers.some((h) => !h) ||
    new Set(headers).size !== headers.length ||
    rows.some((r) => r.length !== headers.length)
  )
    return null;
  const columns = headers.flatMap((name, i) => {
    const raw = rows.map((r) => r[i]!).filter((x) => x !== "");
    if (
      !raw.length ||
      raw.some(
        (x) =>
          !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(x) || !Number.isFinite(Number(x)),
      )
    )
      return [];
    const values = raw.map(Number);
    const mean = values.reduce((sum, n) => sum + n / values.length, 0);
    if (!Number.isFinite(mean)) return [];
    return [
      {
        name,
        n: values.length,
        missing: rows.length - values.length,
        mean,
        min: values.reduce((a, b) => Math.min(a, b)),
        max: values.reduce((a, b) => Math.max(a, b)),
      },
    ];
  });
  return columns.length ? { rows: rows.length, columns } : null;
}

export async function archiveChecksum(bytes: Uint8Array<ArrayBuffer>) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
}

const required = [
  "manuscript.md",
  "revision.json",
  "sources.json",
  "references.txt",
  "citation-scan.json",
  "evidence-record.json",
  "history.json",
  "report.md",
];
const allowed = new Set([
  ...required,
  "analysis/input.txt",
  "analysis/summary.json",
  "review-progress.json",
  "findings.json",
  "manuscript.tex",
  "zenodo-version-plan.json",
]);
const screeningFiles =
  /^screening(?:\.json|\/(?:(?:records|votes)-\d+\.json|data-R\d+\.json|(?:flow|decisions|extracted-data)\.csv))$/u;
const isAllowed = (name: string) => allowed.has(name) || screeningFiles.test(name);
const manifest = "SHA256SUMS";

export type ArchiveCheck =
  | { ok: false; problem: "unreadable" | "manifest" | "contents" | "summary" }
  | { ok: false; problem: "checksum"; files: string[] }
  | {
      ok: true;
      files: number;
      fingerprint: string;
      revision: string;
      reviews: string[];
      latestRevision: string | null;
      analysis: ReturnType<typeof analysis> | "absent";
    };

// Read only Kepler's own ZIP layout. Nothing is extracted to disk or evaluated.
// The manifest travels with the files, so it cannot establish authorship.
export async function checkReviewArchive(file: Blob): Promise<ArchiveCheck> {
  try {
    const {
      boundedZip,
      ARCHIVE_MAX_BYTES,
      ARCHIVE_ENTRY_MAX_BYTES,
      ARCHIVE_MAX_ENTRIES: maxEntries,
    } = await import("../zip/boundedZip.ts");
    if (file.size > ARCHIVE_MAX_BYTES) return { ok: false, problem: "unreadable" };
    const { checkZipDirectory } = await import("../zip/zipDirectory.ts");
    const buffer = await file.arrayBuffer();
    const directory = checkZipDirectory(buffer, maxEntries);
    if (!directory.entries) return { ok: false, problem: "unreadable" };
    const entries = await boundedZip(buffer, ARCHIVE_ENTRY_MAX_BYTES, { maxEntries });
    // JSZip can collapse duplicate paths. Never verify the surviving copy alone.
    if (entries.size !== directory.entries.length) return { ok: false, problem: "manifest" };
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const text = (name: string) => decoder.decode(entries.get(name)!.bytes);
    const list = entries.get(manifest);
    if (!list || list.directory || list.bytes.length > 256 * 1024)
      return { ok: false, problem: "manifest" };
    const expected = new Map<string, string>();
    for (const line of text(manifest).replace(/\n$/u, "").split("\n")) {
      const match = /^([a-f0-9]{64})  (.+)$/u.exec(line);
      if (!match || !isAllowed(match[2]!) || expected.has(match[2]!))
        return { ok: false, problem: "manifest" };
      expected.set(match[2]!, match[1]!);
    }
    for (const [name, entry] of entries) {
      if (
        entry.directory
          ? (name !== "analysis/" && name !== "screening/") || entry.bytes.length !== 0
          : name !== manifest && !expected.has(name)
      )
        return { ok: false, problem: "manifest" };
    }
    if (required.some((name) => !expected.has(name))) return { ok: false, problem: "manifest" };
    const changed: string[] = [];
    for (const [name, hash] of expected) {
      const entry = entries.get(name);
      if (!entry || entry.directory || (await archiveChecksum(entry.bytes)) !== hash)
        changed.push(name);
    }
    if (changed.length) return { ok: false, problem: "checksum", files: changed };
    const revision = text("revision.json");
    const draft = JSON.parse(revision);
    const history = JSON.parse(text("history.json"));
    if (
      typeof draft?.body !== "string" ||
      draft.body !== text("manuscript.md") ||
      typeof draft.artifact !== "string" ||
      draft.artifact.length > 500000 ||
      !Array.isArray(draft.sources) ||
      !Array.isArray(history) ||
      history.some((r) => typeof r?.id !== "string" || !r.id) ||
      Boolean(history.length) !== expected.has("review-progress.json")
    )
      return { ok: false, problem: "contents" };
    const reviews: string[] = history.map((r) => r.id);
    const sources = draft.sources.map(
      (s: { title: string; text: string; ref?: number }, i: number) => ({
        ...s,
        citation: sourceId(s, i),
      }),
    );
    if (
      new Set(reviews).size !== reviews.length ||
      JSON.stringify(sources, null, 2) + "\n" !== text("sources.json")
    )
      return { ok: false, problem: "contents" };
    const hasInput = Boolean(draft.artifact);
    if (
      hasInput !== expected.has("analysis/input.txt") ||
      hasInput !== expected.has("analysis/summary.json") ||
      (hasInput && draft.artifact !== text("analysis/input.txt"))
    )
      return { ok: false, problem: "contents" };
    const summary = hasInput ? analysis(draft.artifact) : "absent";
    if (hasInput && JSON.stringify(summary, null, 2) + "\n" !== text("analysis/summary.json"))
      return { ok: false, problem: "summary" };
    return {
      ok: true,
      files: expected.size,
      fingerprint: await archiveChecksum(new Uint8Array(buffer)),
      revision: fileContentRevision(revision),
      reviews,
      latestRevision: history.length ? fileContentRevision(JSON.stringify(history[0])) : null,
      analysis: summary,
    };
  } catch {
    return { ok: false, problem: "unreadable" };
  }
}
