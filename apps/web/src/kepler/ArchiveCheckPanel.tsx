import { checkReviewArchive, type ArchiveCheck } from "@t3tools/client-runtime/research-room";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { T, useGT } from "gt-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { FileButton } from "./StudyStatus";
import { type Draft, draftJson, type Study } from "./manuscriptWorkflow";
import type { ReviewEntry } from "./studyData";

type Props = { draft: Draft; latest: Study | null; reviews: readonly ReviewEntry[] };

function Result({ result, draft, reviews, latest }: { result: ArchiveCheck } & Props) {
  const gt = useGT();
  if (!result.ok) {
    const reason = {
      unreadable: gt`Cannot read this ZIP. Choose a Kepler export up to 50 MiB, with up to 10 MiB per file and 50 MiB unpacked.`,
      manifest: gt`Missing, extra or duplicate entries. Check the original export and its SHA256SUMS file.`,
      checksum: gt`Missing files or checksum mismatches`,
      contents: gt`The archived draft, sources, review list or analysis input are inconsistent.`,
      summary: gt`The recalculated CSV summary differs from the archived result.`,
    };
    return (
      <p role="alert" className="rounded-lg border border-warning/50 bg-warning/10 p-3 break-words">
        {reason[result.problem]}
        {result.problem === "checksum" && " · " + result.files.join(", ")}
      </p>
    );
  }
  const sameDraft = fileContentRevision(draftJson(draft, 2) + "\n") === result.revision;
  const sameReviews =
    reviews.length === result.reviews.length &&
    reviews.every((review, i) => review.id === result.reviews[i]);
  return (
    <div className="space-y-2 break-words">
      <strong role="status">
        <T>File checksums match</T> · {result.files}
      </strong>
      <p>
        {sameDraft
          ? gt`Matches the current draft and its inputs.`
          : gt`The current draft or its inputs differ from this ZIP.`}
      </p>
      <p>
        {sameReviews ? gt`Same review IDs as this study` : gt`Review IDs differ from this study`} ·{" "}
        {result.reviews.length}
      </p>
      {sameReviews && result.latestRevision && (
        <p>
          {latest && result.latestRevision === fileContentRevision(JSON.stringify(latest))
            ? gt`Latest review contents match.`
            : gt`The latest review has different contents or is unavailable.`}
        </p>
      )}
      {result.analysis === "absent" ? (
        <p>
          <T>No analysis input in this ZIP.</T>
        </p>
      ) : result.analysis === null ? (
        <p>
          <T>No simple CSV summary to recalculate. No script was run.</T>
        </p>
      ) : (
        <p>
          <T>Recalculated CSV summary matches</T> · {result.analysis.rows} <T>rows</T> ·{" "}
          {result.analysis.columns.length} <T>numeric columns</T>
        </p>
      )}
      <details>
        <summary className="cursor-pointer">
          <T>ZIP fingerprint · SHA-256</T>
        </summary>
        <code className="block select-all font-mono text-xs break-all">{result.fingerprint}</code>
      </details>
    </div>
  );
}

export function ArchiveCheckPanel({ draft, reviews, latest }: Props) {
  const gt = useGT();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ name: string; result: ArchiveCheck } | null>(null);
  async function check(file: File) {
    setReport(null);
    setBusy(true);
    setReport({ name: file.name, result: await checkReviewArchive(file) });
    setBusy(false);
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border p-4 text-sm">
      <strong>
        <T>Check a saved review ZIP</T>
      </strong>
      <p className="text-xs leading-relaxed text-muted-foreground">
        <T>
          Check files against the enclosed checksums and recalculate simple CSV summaries locally.
          No upload, restore or script execution. A match does not establish authorship or
          scientific validity.
        </T>
      </p>
      <div className="flex flex-wrap gap-2">
        <FileButton
          accept=".zip"
          label={gt`Choose review ZIP`}
          choose={([file]) => file && void check(file)}
        >
          <T>Choose review ZIP</T>
        </FileButton>
        {report && (
          <Button variant="ghost" onClick={() => setReport(null)}>
            <T>Clear result</T>
          </Button>
        )}
      </div>
      {busy && (
        <p role="status">
          <T>Checking archive…</T>
        </p>
      )}
      {report && (
        <div className="space-y-2 rounded-lg bg-muted p-3">
          <p className="break-all text-xs text-muted-foreground">{report.name}</p>
          <Result result={report.result} draft={draft} reviews={reviews} latest={latest} />
        </div>
      )}
    </fieldset>
  );
}
