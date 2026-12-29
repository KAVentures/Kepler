import { auditCitations, evidenceAtSend, roomPrompt } from "@t3tools/client-runtime/research-room";
import { useState } from "react";
import { T, useGT } from "gt-react";
import { CitationRows } from "./CitationAudit";

const subtle = "text-xs leading-relaxed text-muted-foreground";

export function CitationAudit({ prompt, answer }: { prompt: string; answer: string }) {
  const gt = useGT();
  const sources = evidenceAtSend(prompt);
  if (!sources.length) return null;
  const rows = auditCitations(answer, sources);
  return (
    <details className="rounded-lg border p-2 text-xs">
      <summary className="cursor-pointer font-medium">
        <T>Citation review</T> ·{" "}
        {rows.length
          ? rows.filter((row) => row.issues.length).length + " / " + rows.length + " " + gt`flagged`
          : gt`No source markers found`}
      </summary>
      <CitationRows text={answer} sources={sources} />
    </details>
  );
}

export function ExampleStudy() {
  const [choice, setChoice] = useState<number>();
  // Keep the example paper and both quotations in the same language for the literal citation check.
  const [title, text] = [
    "Demo trial · p. 4",
    "At 30 days, readmission was 10% with treatment and 20% with placebo.",
  ] as const;
  const source = { title, text };
  const answers = [
    "Readmission was 20% with treatment and 10% with placebo [S1].",
    "Readmission was 10% with treatment and 20% with placebo [S1].",
  ];
  return (
    <details className="min-w-0 space-y-2 rounded-xl border bg-background p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        <T>Try an example study without an account</T>
      </summary>
      <p className={subtle}>
        <T>
          Fictional data and replies. Nothing is sent or saved. Which answer matches the source?
        </T>
      </p>
      <blockquote className="my-2 border-l-2 pl-3">[S1] {source.text}</blockquote>
      {answers.map((answer, index) => (
        <button
          type="button"
          className="my-1 block w-full rounded-lg border p-3 text-left hover:bg-muted aria-pressed:bg-muted"
          aria-pressed={choice === index}
          key={answer}
          onClick={() => setChoice(index)}
        >
          {index === 0 ? "A" : "B"} · {answer}
        </button>
      ))}
      {choice !== undefined && (
        <div role="status" className="mt-2 space-y-2">
          <strong>
            {choice === 1 ? (
              <T>Correct. B matches both groups.</T>
            ) : (
              <T>A swaps the groups. Compare the percentages again.</T>
            )}
          </strong>
          <CitationAudit
            prompt={roomPrompt("ask", "Compare readmission rates.", [source], [])}
            answer={answers[choice]!}
          />
          <p className={subtle}>
            <T>
              Open citation review to compare the wording. Even an unflagged answer needs a human
              check.
            </T>
          </p>
        </div>
      )}
    </details>
  );
}
