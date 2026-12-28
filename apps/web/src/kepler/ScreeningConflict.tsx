import { useState } from "react";
import { T, useGT } from "gt-react";
import type { ScreenStage, Vote, votesOn } from "@t3tools/client-runtime/research-room";
import { Input } from "../components/ui/input";
import { ChoiceButtons, PaperDetails } from "./ScreeningCard";
import type { Paper, Screening } from "./screeningData";

export function useChoiceNames() {
  const gt = useGT();
  return {
    include: gt`Keep`,
    maybe: gt`Not sure`,
    exclude: gt`Exclude`,
    missing: gt`Full text not available`,
  };
}

export function ScreeningConflict({
  paper,
  stage,
  plan,
  votes,
  settle,
}: {
  paper: Paper;
  stage: ScreenStage;
  plan: Screening;
  votes: ReturnType<typeof votesOn>;
  settle: (choice: Omit<Vote, "at">, note: string) => void;
}) {
  const gt = useGT();
  const names = useChoiceNames();
  const [note, setNote] = useState("");
  return (
    <li className="space-y-3 rounded-lg border p-3">
      <PaperDetails paper={paper} />
      <ul className="space-y-1">
        {votes.map((vote) => (
          <li key={vote.reviewer}>
            <strong>{plan.reviewers[vote.reviewer]}</strong> · {names[vote.choice]}
            {vote.reason && " · " + vote.reason}
          </li>
        ))}
      </ul>
      <Input
        aria-label={gt`Why you decided this (optional)`}
        placeholder={gt`Why you decided this (optional)`}
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        <T>Your name is saved with the final decision.</T>
      </p>
      <ChoiceButtons
        stage={stage}
        reasons={plan.reasons}
        unsure={false}
        choose={(choice) => settle(choice, note.trim())}
      />
    </li>
  );
}
