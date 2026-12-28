import { useState } from "react";
import { T, useGT } from "gt-react";
import type { ScreenStage, ScreeningFlow, Vote } from "@t3tools/client-runtime/research-room";
import { Button } from "../components/ui/button";
import type { Paper, Screening } from "./screeningData";

type Choice = Omit<Vote, "at">;

export function PaperDetails({ paper }: { paper: Paper }) {
  const { record } = paper;
  const link = record.doi ? "https://doi.org/" + encodeURI(record.doi) : record.url;
  return (
    <div className="space-y-1 break-words">
      <p className="text-xs text-muted-foreground">
        {[
          paper.id,
          record.authors.slice(0, 3).join(", ") + (record.authors.length > 3 ? " …" : ""),
          record.date,
          record.journal,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <h3 className="text-base font-medium">{record.title}</h3>
      {/^https?:\/\//iu.test(link) && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="text-xs underline">
          <T>Open the paper’s page</T>
        </a>
      )}
      {record.abstract ? (
        <p className="max-h-96 overflow-auto leading-relaxed whitespace-pre-wrap">
          {record.abstract}
        </p>
      ) : (
        <p className="text-muted-foreground">
          <T>This record has no abstract. Look it up, or keep it if you are unsure.</T>
        </p>
      )}
    </div>
  );
}

export function ChoiceButtons({
  stage,
  reasons,
  choose,
  unsure = true,
}: {
  stage: ScreenStage;
  reasons: readonly string[];
  choose: (choice: Choice) => void;
  unsure?: boolean;
}) {
  if (stage === "title")
    return (
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => choose({ choice: "include" })}>
          <T>Keep</T>
        </Button>
        {unsure && (
          <Button variant="outline" onClick={() => choose({ choice: "maybe" })}>
            <T>Not sure</T>
          </Button>
        )}
        <Button variant="outline" onClick={() => choose({ choice: "exclude" })}>
          <T>Exclude</T>
        </Button>
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => choose({ choice: "include" })}>
          <T>Include in the review</T>
        </Button>
        <Button variant="outline" onClick={() => choose({ choice: "missing" })}>
          <T>Full text not available</T>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        <T>Or exclude it. Pick the first reason that applies:</T>
      </p>
      <div className="flex flex-wrap gap-2">
        {reasons.map((reason) => (
          <Button
            key={reason}
            size="sm"
            variant="outline"
            onClick={() => choose({ choice: "exclude", reason })}
          >
            {reason}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ScreeningCard({
  stage,
  plan,
  queue,
  waiting,
  total,
  vote,
}: {
  stage: ScreenStage;
  plan: Screening;
  queue: ScreeningFlow<Paper>["rows"];
  waiting: number;
  total: number;
  vote: (id: string, choice: Choice | null) => void;
}) {
  const gt = useGT();
  const [last, setLast] = useState<string>();
  const paper = queue[0]?.item;
  const undo = last && (
    <Button
      variant="ghost"
      onClick={() => {
        vote(last, null);
        setLast(undefined);
      }}
    >
      <T>Undo last decision</T> · {last}
    </Button>
  );
  if (!paper)
    return (
      <div className="space-y-2">
        <p role="status">
          {!total
            ? stage === "title"
              ? gt`Import search results first.`
              : gt`Papers appear here once their title and abstract are kept.`
            : waiting
              ? gt`You are done here. Other reviewers still have papers to judge.`
              : gt`Everything here has been judged.`}
        </p>
        {undo}
      </div>
    );
  return (
    <div className="space-y-3">
      <p role="status" className="text-xs text-muted-foreground">
        {queue.length} <T>left for you</T>
      </p>
      {plan.criteria && (
        <details>
          <summary className="cursor-pointer text-xs">
            <T>Eligibility criteria</T>
          </summary>
          <p className="mt-1 whitespace-pre-wrap">{plan.criteria}</p>
        </details>
      )}
      {/* Above the abstract, so the buttons stay in one place however long it is. */}
      <ChoiceButtons
        stage={stage}
        reasons={plan.reasons}
        choose={(choice) => {
          vote(paper.id, choice);
          setLast(paper.id);
        }}
      />
      <PaperDetails paper={paper} />
      {undo}
    </div>
  );
}
