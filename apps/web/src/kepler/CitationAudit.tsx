import {
  auditCitations,
  citationMarkers,
  type RoomExcerpt,
} from "@t3tools/client-runtime/research-room";
import { T, useGT } from "gt-react";
import { useIssueLabels } from "./useIssueLabels";

/** Each citation of a text beside the sentence of its source that is closest to the claim. */
export function CitationRows({ text, sources }: { text: string; sources: readonly RoomExcerpt[] }) {
  const gt = useGT();
  const labels = useIssueLabels();
  const rows = auditCitations(text, sources);
  const unchecked = Array.from(citationMarkers(text)).length - rows.length;
  return (
    <>
      <p className="text-muted-foreground">
        <T>
          First 100 references. Compare the claim with the closest sentence. Wording checks cannot
          establish scientific support.
        </T>
      </p>
      {unchecked > 0 && (
        <p role="status">{gt`${{ unchecked }} further source references were not checked.`}</p>
      )}
      {rows.map((row, i) => (
        <div
          key={row.id + ":" + row.claim + ":" + String(i)}
          className="mt-2 space-y-1 border-t pt-2 break-words"
        >
          <strong>
            [{row.id}] {row.title}
          </strong>
          <p>{row.claim}</p>
          <blockquote className="border-l-2 pl-2 text-muted-foreground">{row.passage}</blockquote>
          <p className="font-medium">
            {row.issues.length
              ? row.issues.map((issue) => labels[issue]).join(" · ")
              : gt`No wording flags`}
          </p>
        </div>
      ))}
    </>
  );
}
