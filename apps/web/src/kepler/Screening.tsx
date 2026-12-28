import * as Schema from "effect/Schema";
import { useState } from "react";
import { T, useGT } from "gt-react";
import {
  castVote,
  screeningFlow,
  screeningQueue,
  votesKey,
  votesOn,
  type ScreenStage,
  type Vote,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { ScreeningCard } from "./ScreeningCard";
import { ScreeningConflict } from "./ScreeningConflict";
import { ScreeningData } from "./ScreeningData";
import { ScreeningFlowPanel } from "./ScreeningFlowPanel";
import { ScreeningRecords } from "./ScreeningRecords";
import { ScreeningSetup } from "./ScreeningSetup";
import { StudyStatus } from "./StudyStatus";
import { ballotFile, papersFile, screeningFile, type Paper, type Screening } from "./screeningData";
import type { Shelf } from "./studyData";
import { useStudyFile, useStudyFiles } from "./studyFiles";

type Tab = "setup" | ScreenStage | "conflicts" | "records" | "flow" | "data";
const Reviewer = Schema.NullOr(Schema.String);

export function ScreeningRoom({
  project,
  shelf,
  saveShelf,
  back,
}: {
  project: EnvironmentProject;
  shelf: Shelf;
  saveShelf: (next: Shelf) => void;
  back: () => void;
}) {
  const gt = useGT();
  const book = useStudyFile(project, screeningFile);
  const plan = book.value;
  const library = useStudyFiles(
    project,
    plan.searches.flatMap((search) => search.files).map(papersFile),
  );
  const votes = useStudyFiles(
    project,
    plan.reviewers.map((_, i) => ballotFile(i)),
  );
  const [me, setMe] = useLocalStorage(
    "kepler:screener:" + project.environmentId + ":" + project.id,
    null,
    Reviewer,
  );
  const [tab, setTab] = useState<Tab>();
  const [name, setName] = useState("");
  const parts = [
    book,
    ...library.files.map((file, i) => ({ file, ...library.states[i]! })),
    ...votes.files.map((file, i) => ({ file, ...votes.states[i]! })),
  ];
  const problems = parts.map(({ file, problem }) => (
    <StudyStatus key={file.path} file={file} problem={problem} />
  ));
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-base">
        <T>Systematic review screening</T>
      </strong>
      <Button variant="ghost" size="sm" onClick={back}>
        <T>Back to sources</T>
      </Button>
    </div>
  );
  if (parts.some(({ status }) => status === "loading"))
    return (
      <section className="space-y-3 rounded-xl border p-4">
        {header}
        {problems}
        {!parts.some(({ problem }) => problem) && (
          <p role="status">
            <T>Opening your study…</T>
          </p>
        )}
      </section>
    );
  const reviewer = me === null ? -1 : plan.reviewers.indexOf(me);
  const save = (next: Partial<Screening>) => book.file.save({ ...plan, ...next }, true);
  function join(who: string) {
    if (!plan.reviewers.includes(who)) void save({ reviewers: [...plan.reviewers, who] });
    setMe(who);
    setName("");
  }
  if (reviewer < 0)
    return (
      <section className="space-y-3 rounded-xl border p-4">
        {header}
        {problems}
        <p className="text-muted-foreground">
          <T>
            Collect search results, decide which papers to keep, and get the counts for a PRISMA
            flow diagram. Every decision is made by a person. Nothing here is sent to AI.
          </T>
        </p>
        <p className="font-medium">
          <T>Who is screening on this computer?</T>
        </p>
        {plan.reviewers.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {plan.reviewers.map((who) => (
              <Button key={who} variant="outline" onClick={() => join(who)}>
                {who}
              </Button>
            ))}
          </div>
        )}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) join(name.trim());
          }}
        >
          <Input
            className="min-w-40 flex-1"
            aria-label={gt`Your name`}
            placeholder={gt`Your name`}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={!name.trim()}>
            <T>Continue</T>
          </Button>
        </form>
      </section>
    );
  const papers: Paper[] = library.states.flatMap((state) => state.value.items);
  const ballots = votes.states.map((state) => state.value);
  const flow = screeningFlow(papers, ballots, plan.needed, plan.settled);
  const queues = {
    title: screeningQueue(flow, ballots, "title", reviewer),
    full: screeningQueue(flow, ballots, "full", reviewer),
  };
  const open = (["title", "full"] as const).flatMap((stage) =>
    flow.rows.filter((row) => row[stage]?.state === "conflict").map((row) => ({ row, stage })),
  );
  const shown = tab ?? (papers.length ? "title" : "setup");
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "setup", label: gt`Searches` },
    { id: "title", label: gt`Titles and abstracts`, count: queues.title.length },
    { id: "full", label: gt`Full texts`, count: queues.full.length },
    { id: "conflicts", label: gt`Disagreements`, count: open.length },
    { id: "records", label: gt`All records` },
    { id: "flow", label: gt`Study flow` },
    { id: "data", label: gt`Data and bias` },
  ];
  function vote(stage: ScreenStage, id: string, next: Omit<Vote, "at"> | null) {
    const cast = next && { ...next, at: new Date().toISOString() };
    void votes.files[reviewer]!.save(castVote(ballots[reviewer]!, stage, id, cast));
  }
  function settle(stage: ScreenStage, id: string, choice: Omit<Vote, "at">, note: string) {
    const settlement = {
      ...choice,
      note,
      by: me!,
      at: new Date().toISOString(),
      over: votesKey(votesOn(ballots, stage, id)),
    };
    void save({
      settled: { ...plan.settled, [stage]: { ...plan.settled[stage], [id]: settlement } },
    });
  }
  return (
    <section className="space-y-4 rounded-xl border p-4">
      {header}
      {problems}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>
          <T>Screening as</T> <strong>{me}</strong>
        </span>
        <button type="button" className="underline" onClick={() => setMe(null)}>
          <T>Change</T>
        </button>
      </div>
      <div className="flex flex-wrap gap-1 border-b pb-2">
        {tabs.map(({ id, label, count }) => (
          <Button
            key={id}
            size="sm"
            variant={shown === id ? "default" : "ghost"}
            aria-pressed={shown === id}
            onClick={() => {
              setTab(id);
              // Another reviewer may have voted on their own computer since this opened.
              for (const file of [book.file, ...votes.files]) void file.load();
            }}
          >
            {label}
            {count ? " · " + count : ""}
          </Button>
        ))}
      </div>
      {shown === "setup" && (
        <ScreeningSetup
          project={project}
          plan={plan}
          papers={papers}
          save={(next) => {
            // The first import would otherwise move the researcher on before it is confirmed.
            setTab("setup");
            return save(next);
          }}
        />
      )}
      {(shown === "title" || shown === "full") && (
        <ScreeningCard
          key={shown}
          stage={shown}
          plan={plan}
          queue={queues[shown]}
          waiting={flow.waiting[shown]}
          total={shown === "title" ? flow.counts.screened : flow.counts.sought}
          vote={(id, next) => vote(shown, id, next)}
        />
      )}
      {shown === "conflicts" &&
        (open.length ? (
          <ul className="space-y-3">
            {open.slice(0, 20).map(({ row, stage }) => (
              <ScreeningConflict
                key={stage + row.item.id}
                paper={row.item}
                stage={stage}
                plan={plan}
                votes={votesOn(ballots, stage, row.item.id)}
                settle={(choice, note) => settle(stage, row.item.id, choice, note)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            <T>
              No disagreements to settle. One appears here once everyone needed has voted and their
              answers differ.
            </T>
          </p>
        ))}
      {shown === "records" && (
        <ScreeningRecords
          plan={plan}
          flow={flow}
          papers={papers}
          ballots={ballots}
          reviewer={reviewer}
          clearVote={(stage, id) => vote(stage, id, null)}
          settle={settle}
          relabel={(id, change) => {
            const index = library.states.findIndex(({ value }) =>
              value.items.some((item) => item.id === id),
            );
            const items = library.states[index]?.value.items;
            if (items) void library.files[index]!.save({ items: items.map(change) }, true);
          }}
        />
      )}
      {shown === "data" && (
        <ScreeningData
          project={project}
          plan={plan}
          included={flow.rows.flatMap(({ item, full }) =>
            full?.state === "decided" && full.choice === "include" ? [item] : [],
          )}
          me={plan.reviewers[reviewer]!}
          save={(next) => void save(next)}
        />
      )}
      {shown === "flow" && (
        <ScreeningFlowPanel
          plan={plan}
          flow={flow}
          papers={papers}
          ballots={ballots}
          shelf={shelf}
          saveShelf={saveShelf}
        />
      )}
    </section>
  );
}
