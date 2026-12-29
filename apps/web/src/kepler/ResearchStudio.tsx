import { AbstractCheck } from "./AbstractCheck";
import { EvidencePanel, RevisionNotice } from "./EvidencePanel";
import { checkItem, checkedFor, evidenceRecord } from "./evidenceRecord";
import { FindingRow } from "./FindingRow";
import {
  locate,
  parseFindings,
  reportedFindings,
  trackedFindings,
  withoutFindings,
} from "./findings";
import { PaidSending, usePaidSending } from "./PaidSending";
import { useRunStatus } from "./useRunStatus";
import { CommandLogView, readCommandLog, RunConsent } from "./CommandLogView";
import { Recipients } from "./Recipients";
import { ReviewHistory } from "./ReviewHistory";
import { StudyDashboard } from "./StudyDashboard";
import { ResultNotice } from "./ResultChecks";
import { ScriptRuns } from "./ScriptRuns";
import { Suggestions } from "./StudyInvites";
import { TeamPicker } from "./TeamPicker";
import { ArchiveCheckPanel } from "./ArchiveCheckPanel";
import { exportHistory } from "./exportHistory";
import { exportScreening } from "./exportScreening";
import { Link } from "@tanstack/react-router";
import { buildThreadRouteParams } from "../threadRoutes";
import { useState, useRef } from "react";
import { T, useGT } from "gt-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  firstGroupAnswer,
  isLatex,
  maxRoomCharacters,
  modelName,
  sourceId,
} from "@t3tools/client-runtime/research-room";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import ChatMarkdown from "../components/ChatMarkdown";
import { primaryServerProvidersAtom } from "../state/server";
import { FileButton, StudyStatus, useTime } from "./StudyStatus";
import { draftFile, reviewFile, reviewsFile, wordCount } from "./studyData";
import { studyFile, useStudyFile } from "./studyFiles";
import { VersionsPanel } from "./VersionsPanel";
import { LatexEquations } from "./LatexEquations";
import { LatexDownload } from "./LatexDownload";
import { ManuscriptImport } from "./ManuscriptImport";
import { readPlainText } from "./readManuscript";
import { useThreadHistory, useThreadProjection } from "../state/entities";
import { newThreadId } from "../lib/utils";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Textarea } from "../components/ui/textarea";
import { DataCheck } from "./DataCheck";
import { LibraryPicker } from "./LibraryPicker";
import {
  analysis,
  approvable,
  checks,
  decide,
  editedSinceReview,
  isApproved,
  makeArchive,
  outlineFrom,
  outlines,
  plan,
  reviewChecks,
  reviewProgress,
  scaffold,
  scan,
  tasks,
  type Destination,
  type Draft,
  type Job,
  type Stage,
  type StudioSource,
  type Study,
  type Task,
} from "./manuscriptWorkflow";

const box = "space-y-3 rounded-xl border p-3 min-w-0";
const field = "w-full rounded-lg border bg-background p-2";
const note = "text-xs text-muted-foreground break-words";
const now = () => new Date().toISOString();
type Props = {
  /** In chat the existing page editor owns the document. */
  embedded?: boolean;
  active: boolean;
  openSources: (() => void) | undefined;
  scope: string;
  project: EnvironmentProject;
  sources: StudioSource[];
  choices: Destination[];
  threads: EnvironmentThreadShell[];
  launch: (
    choice: Destination,
    id: ReturnType<typeof newThreadId>,
    message: string,
    name: string,
  ) => Promise<boolean>;
};
function Report({
  job,
  thread,
  study,
  current,
  locked,
  update,
  record,
  show,
}: {
  job: Job;
  current: string;
  show: (quote: string) => void;
  locked: boolean;
  thread?: EnvironmentThreadShell | undefined;
  study: Study;
  update: (study: Study) => void;
  record: (report: Partial<Job>) => void;
}) {
  const gt = useGT();
  const time = useTime();
  const runStatus = useRunStatus();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const ref = thread ? scopeThreadRef(thread.environmentId, thread.id) : null;
  const detail = useThreadProjection(ref);
  const history = useThreadHistory(ref);
  const projection = detail?.projection;
  // A re-run usually needs a few turns to agree on packages, so its last report counts.
  const reruns = study.task === "Re-run my analysis";
  const run = reruns
    ? projection?.runs.findLast(() => true)
    : projection?.runs.find((r) => r.ordinal === 1);
  const reply = reruns
    ? projection?.messages.findLast((m) => m.role === "assistant" && m.runId === run?.id)
    : firstGroupAnswer(projection?.runs ?? [], projection?.messages ?? []);
  const [recording, setRecording] = useState(false);
  const [reason, setReason] = useState("");
  const [source, setSource] = useState("");
  const [quote, setQuote] = useState("");
  const entry = study.draft.sources.find((s) => s.id === source);
  const labels: Record<string, string> = {
    Resolved: gt`Fixed`,
    Declined: gt`No change needed`,
    Open: gt`Still open`,
  };
  const responsePanel = useRef<HTMLDetailsElement>(null);
  const reasonBox = useRef<HTMLTextAreaElement>(null);
  const [finding, setFinding] = useState("");
  const [findingId, setFindingId] = useState<string>();
  const findings = trackedFindings(study, job.id);
  const reported = reportedFindings(study.rounds);
  const jobs = study.rounds.flatMap((r) => r.jobs);
  const listed = job.answer ? parseFindings(job.answer, job.id, 1) : null;
  const resolution = {
    ...(finding.trim() ? { finding: finding.trim() } : {}),
    ...(findingId ? { findingId } : {}),
    review: job.id,
    source,
    quote,
    reason,
  };
  return (
    <article id={"kepler-report-" + job.id} tabIndex={-1} className={box}>
      <strong>{job.role}</strong>
      {thread && (
        <Link
          className="ml-3 text-xs underline"
          to="/$environmentId/$threadId"
          params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
        >
          <T>Open chat</T>
        </Link>
      )}
      <p className={note}>
        {job.actual ?? job.label} · {job.collected ? time(job.collected) : runStatus(thread, run)}
      </p>
      {job.unconfirmed && !run && (
        <p>
          <T>Launch unconfirmed. Check chats before retrying.</T>
        </p>
      )}
      {thread?.hasPendingApprovals && (
        <p>
          <T>Open this chat to review a tool request.</T>
        </p>
      )}
      <div className="max-h-96 overflow-auto pr-1">
        <ChatMarkdown
          text={withoutFindings(job.answer ?? reply?.text ?? "")}
          cwd={undefined}
          isStreaming={!job.answer && Boolean(reply?.streaming)}
          className="text-sm"
        />
      </div>
      {!job.answer && (
        <Button
          disabled={recording || run?.status !== "completed" || !reply?.text || reply.streaming}
          onClick={async () => {
            if (!run || !reply || !ref || !detail) return;
            setRecording(true);
            const log = await readCommandLog(ref, detail, !history?.hasMoreHistory);
            setRecording(false);
            record({
              answer: reply.text,
              actual: modelName(providers, run.modelSelection),
              collected: now(),
              ...(reruns || log.total ? { commands: log } : {}),
            });
          }}
        >
          <T>Record completed report</T>
        </Button>
      )}
      {job.commands && <CommandLogView log={job.commands} />}
      {listed && listed.length > 0 && (
        <p className={note}>
          <T>
            The reviewer listed these criticisms and set their severity. Decide each one yourself.
            Agreement between reviewers is not evidence.
          </T>
        </p>
      )}
      {job.answer && listed === null && job.answer.includes("kepler-findings") && (
        <p role="status">
          <T>
            Kepler could not read this reviewer’s list of criticisms. Read the report and name them
            below.
          </T>
        </p>
      )}
      {findings.length > 0 && (
        <div className="space-y-2">
          {findings.map((f) => (
            <FindingRow
              key={f.key}
              finding={f}
              all={reported}
              jobs={jobs}
              reviewed={study.draft.body}
              current={current}
              status={
                f.decision ? (labels[f.decision.action] ?? f.decision.action) : gt`No response yet`
              }
              show={show}
              respond={
                locked || reason.trim() || quote.trim()
                  ? undefined
                  : () => {
                      if (responsePanel.current) responsePanel.current.open = true;
                      setFinding(f.title);
                      setFindingId(f.id);
                      setReason("");
                      setQuote("");
                      setSource("");
                      requestAnimationFrame(() => reasonBox.current?.focus());
                    }
              }
            />
          ))}
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-xs">
          <T>Response history</T> · {study.decisions.filter((d) => d.review === job.id).length}
        </summary>
        {study.decisions
          .filter((d) => d.review === job.id)
          .map((d) => (
            <p key={d.at} className="rounded-lg bg-muted p-2 text-sm break-words">
              <strong>
                {d.findingId} {d.finding} {labels[d.action] ?? d.action}
              </strong>{" "}
              · {d.reason}
              {d.quote && <q className="block text-xs text-muted-foreground">{d.quote}</q>}
            </p>
          ))}
      </details>
      {job.answer && !locked && (
        <details ref={responsePanel} className="space-y-2">
          <summary className="cursor-pointer font-medium">
            <T>Respond to this report</T>
          </summary>
          <p className={note}>
            <T>
              Name each criticism to track it separately. Leave blank for the whole report. Every
              open item blocks sign-off.
            </T>
          </p>
          {findingId ? (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-muted px-2 text-sm">
              <span className="min-w-0 break-words">
                {findingId} · {finding}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFindingId(undefined);
                  setFinding("");
                }}
              >
                <T>Respond to something else</T>
              </Button>
            </div>
          ) : (
            <Input
              aria-label={gt`Finding`}
              placeholder={gt`Finding, e.g. Missing control group`}
              value={finding}
              onChange={(e) => setFinding(e.target.value)}
            />
          )}
          <Textarea
            ref={reasonBox}
            aria-label={gt`Your response`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={gt`What did you change, or why not?`}
          />
          {study.draft.sources.length > 0 && (
            <details className="space-y-2">
              <summary className="cursor-pointer text-xs">
                <T>Back it up with a quote (optional)</T>
              </summary>
              <select
                className={field}
                aria-label={gt`Supporting source`}
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setQuote("");
                }}
              >
                <option value="">{gt`Choose a source`}</option>
                {study.draft.sources.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {sourceId(s, i)} · {s.title}
                  </option>
                ))}
              </select>
              <p className="max-h-36 overflow-auto whitespace-pre-wrap">{entry?.text}</p>
              <Input
                aria-label={gt`Exact quote`}
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder={gt`Exact quote, at least eight characters`}
              />
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            {(["Resolved", "Declined", "Open"] as const).map((action) => (
              <Button
                key={action}
                variant="outline"
                disabled={!decide(study, { ...resolution, action, at: "" })}
                onClick={() => {
                  const next = decide(study, { ...resolution, action, at: now() });
                  if (!next) return;
                  update(next);
                  setFinding("");
                  setFindingId(undefined);
                  setReason("");
                  setQuote("");
                }}
              >
                {labels[action]}
              </Button>
            ))}
          </div>
        </details>
      )}
    </article>
  );
}
export function ResearchStudio({
  embedded = false,
  active,
  openSources,
  scope,
  project,
  sources,
  choices,
  threads,
  launch,
}: Props) {
  const gt = useGT();
  const time = useTime();
  const root = project.workspaceRoot;
  const book = useStudyFile(project, draftFile);
  const reviews = useStudyFile(project, reviewsFile);
  const [openReview, setOpenReview] = useState<string>();
  const newest = reviews.value.items[0]?.id;
  const opened = reviews.value.items.find((item) => item.id === openReview)?.id ?? newest;
  const earlier = opened !== newest;
  // Named for the usual case: it holds an earlier review only while one is open.
  const latest = useStudyFile(project, reviewFile(opened ?? "none"));
  const [notice, setNotice] = useState("");
  const [outline, setOutline] = useState("");
  const [step, setStep] = useState<"draft" | "review" | "export">(embedded ? "review" : "draft");
  const [passage, setPassage] = useState("");
  const panel = useRef<HTMLFieldSetElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [chosenTask, setTask] = useState<Task>();
  // A swarm needs two providers, so one subscription starts on a review it can run.
  const task =
    chosenTask ??
    (new Set(choices.map((c) => c.provider.driver)).size === 1 ? "Audit my study" : "Review swarm");
  const [stage, setStage] = useState<Stage>("review");
  const [preview, setPreview] = useState("");
  const [trusted, setTrusted] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const payFor = usePaidSending(project.environmentId);
  const [by, setBy] = useState("");
  if (!active) return null;
  if ([book, reviews, latest].some((file) => file.status === "loading"))
    return (
      <div className="space-y-3">
        {[book, reviews, latest].map((item) => (
          <StudyStatus key={item.file.path} file={item.file} problem={item.problem} />
        ))}
        {!book.problem && !reviews.problem && !latest.problem && (
          <p role="status">
            <T>Opening your study…</T>
          </p>
        )}
      </div>
    );
  const draft = book.value;
  const study = latest.value;
  const approved = Boolean(study && isApproved(study, draft));
  const edited = Boolean(study && editedSinceReview(study, draft));
  const team = selected.flatMap((k) => choices.filter((c) => c.key === k));
  // Later stages judge the reports against the text their reviewers read.
  const sent = stage === "review" ? draft : (study?.draft ?? draft);
  const jobs = plan(
    stage === "review" ? task : (study?.task ?? task),
    sent,
    team,
    stage,
    study && stage !== "review" ? study.rounds : [],
  );
  const paying = payFor(team.slice(0, jobs.length));
  const fingerprint = JSON.stringify([stage, root, jobs]);
  const runsCode = stage === "review" && task === "Re-run my analysis";
  const ready = paying.ready && (!runsCode || trusted);
  const valid =
    jobs.length > 0 &&
    team.length === selected.length &&
    jobs.every((j) => j.prompt.length <= maxRoomCharacters) &&
    (stage === "review" ||
      Boolean(study && study.rounds.length === (stage === "synthesis" ? 1 : 2)));
  function edit(patch: Partial<Draft>) {
    setStage("review");
    setPreview("");
    void book.file.save({ ...draft, ...patch });
  }
  function update(next: Study) {
    void latest.file.save(next, true);
  }
  // Reading the command log takes a moment, so this starts from what is saved by then.
  function recordReport(id: string, report: Partial<Job>) {
    const now = latest.file.getSnapshot().value;
    if (now)
      update({
        ...now,
        rounds: now.rounds.map((r) => ({
          ...r,
          jobs: r.jobs.map((j) => (j.id === id ? { ...j, ...report } : j)),
        })),
      });
  }
  function openPast(id: string | undefined) {
    setOpenReview(id);
    setStage("review");
    setPreview("");
    setStep("review");
  }
  async function send() {
    if (lock.current || !valid || preview !== fingerprint || !ready) return;
    lock.current = true;
    setBusy(true);
    if (!(await paying.confirm())) {
      lock.current = false;
      setBusy(false);
      setNotice(gt`Not sent. Your spending changed or could not be read. Check it below.`);
      return;
    }
    const ids = jobs.map(() => newThreadId());
    const round = {
      at: now(),
      stage,
      jobs: jobs.map(({ prompt: _, ...j }, i) => ({ ...j, id: ids[i]! })),
    };
    const next: Study =
      stage === "review"
        ? { id: ids[0]!, at: round.at, task, draft, rounds: [round], checked: [], decisions: [] }
        : { ...study!, checked: [], rounds: [...study!.rounds, round] };
    // Recorded before any chat starts, so a launched review is never missing from the study.
    const recorded =
      (await studyFile(project, reviewFile(next.id)).save(next, true)) &&
      (stage !== "review" ||
        (await reviews.file.save(
          { items: [{ id: next.id, at: next.at, task: next.task }, ...reviews.value.items] },
          true,
        )));
    if (!recorded) {
      lock.current = false;
      setBusy(false);
      setNotice(gt`Not sent, because the review could not be saved in the study folder.`);
      return;
    }
    setPreview("");
    if (stage === "review") setOpenReview(undefined);
    const results = await Promise.allSettled(
      jobs.map(async (j, i) =>
        launch(
          team[i]!,
          ids[i]!,
          j.prompt,
          (j.label.split(" · ")[1] ?? j.label) +
            ": " +
            j.role +
            " · " +
            (draft.title || gt`Untitled study`),
        ),
      ),
    ).finally(() => {
      setBusy(false);
      lock.current = false;
      setStage("review");
    });
    if (results.some((r) => r.status === "rejected" || !r.value))
      setNotice(gt`One or more launches were not confirmed. Inspect chats before retrying.`);
  }
  async function analysisFile(f: File) {
    setBusy(true);
    try {
      const text = await readPlainText(f);
      edit({ filename: f.name, artifact: text });
    } catch {
      setNotice(gt`Cannot read file. Use Word, a searchable PDF or text up to 500,000 characters.`);
    }
    setBusy(false);
  }
  async function download() {
    try {
      setBusy(true);
      setNotice("");
      const [history, screening] = await Promise.all([
        exportHistory(project, reviews.value.items),
        exportScreening(project),
      ]);
      if (!screening) {
        setNotice(
          gt`Export stopped. The systematic review files are missing, have changed or could not be read. Check the study folder and try again.`,
        );
      } else if (!history) {
        setNotice(
          gt`Export stopped. A review is missing, has changed or could not be read. Check the study folder and try again.`,
        );
      } else {
        const blob = await makeArchive(draft, history, screening);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "Kepler-private-review.zip";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
    } catch {
      setNotice(gt`Export failed. Try a secure local browser.`);
    }
    setBusy(false);
  }
  const rows = scan(draft);
  function reveal(target: string) {
    requestAnimationFrame(() => {
      const element = panel.current?.querySelector<HTMLElement>(
        "#" + CSS.escape("kepler-report-" + target),
      );
      if (element instanceof HTMLDetailsElement) element.open = true;
      element?.focus();
      element?.scrollIntoView({ block: "start" });
    });
  }
  function show(quote: string) {
    const range = locate(draft.body, quote);
    if (!range) return;
    if (embedded) {
      setPassage(quote);
      return;
    }
    setStep("draft");
    requestAnimationFrame(() => {
      const editor = panel.current?.querySelector("#kepler-manuscript");
      if (!(editor instanceof HTMLTextAreaElement)) return;
      // Browsers scroll a text box to its caret only while it takes focus.
      editor.setSelectionRange(range[0], range[0]);
      editor.blur();
      editor.focus();
      editor.setSelectionRange(...range);
    });
  }
  const context = passage ? locate(draft.body, passage) : null;
  const summary = analysis(draft.artifact);
  const attachable = sources.filter((s) => !draft.sources.some((item) => item.id === s.id));
  const record = evidenceRecord(draft, rows, study);
  const checked = study ? checkedFor(study, draft) : [];
  const reason = !draft.body.trim()
    ? embedded
      ? gt`Return to the manuscript to add or open a paper first.`
      : gt`Add a manuscript or outline in Draft first.`
    : !team.length
      ? gt`Choose a reviewer to see a preview.`
      : team.length !== selected.length
        ? gt`Remove any unavailable reviewers.`
        : stage === "review" &&
            task === "Review swarm" &&
            new Set(team.map((t) => t.provider.driver)).size < 2
          ? gt`Choose models from two different providers, or use Audit my study for one reviewer.`
          : (stage === "verification" || task === "Verify all citations") &&
              !draft.sources.some((item) => item.text.trim())
            ? embedded
              ? gt`Attach a passage or abstract in Evidence and data.`
              : gt`Attach a passage or abstract in Draft. A citation alone has no text to check.`
            : task === "Reproduce my analysis" && !draft.artifact.trim()
              ? embedded
                ? gt`In Evidence and data, add a CSV or script under Analysis data.`
                : gt`In Draft, open Analysis data and add a CSV or script.`
              : task === "Respond to reviewers" && !draft.notes.trim()
                ? embedded
                  ? gt`Add reviewer comments under Evidence and data.`
                  : gt`Paste the reviewer comments into the notes field in Draft.`
                : jobs.some((j) => j.prompt.length > maxRoomCharacters)
                  ? gt`Shorten your inputs to fit 80,000 characters per reviewer.`
                  : gt`Record all completed reports below before continuing.`;
  const headings = (outlines[draft.template as keyof typeof outlines] ?? "").split("|").join("\n");
  const words = wordCount(draft.body);
  const taskNames: Record<Task, string> = {
    "Review swarm": gt`Review swarm: several reviewers, one job each`,
    "Draft manuscript": gt`Draft manuscript from my notes`,
    "Audit my study": gt`Audit my study design`,
    "Verify all citations": gt`Verify all citations`,
    "Reproduce my analysis": gt`Check my analysis without running it`,
    "Re-run my analysis": gt`Re-run my analysis with my scripts`,
    "Prepare for submission": gt`Prepare for submission`,
    "Respond to reviewers": gt`Respond to reviewers`,
  };
  const stageNames: Record<Stage, string> = {
    review: gt`Review`,
    synthesis: gt`Combine the reports`,
    verification: gt`Check the disagreements`,
  };
  return (
    <fieldset ref={panel} disabled={busy} className="min-w-0 space-y-4">
      {embedded && passage && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setPassage("");
          }}
        >
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>
                <T>Passage in the current manuscript</T>
              </DialogTitle>
            </DialogHeader>
            <DialogPanel>
              {context ? (
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {context[0] > 280 && "…"}
                  {draft.body.slice(Math.max(0, context[0] - 280), context[0])}
                  <mark>{draft.body.slice(context[0], context[1])}</mark>
                  {draft.body.slice(context[1], context[1] + 280)}
                  {context[1] + 280 < draft.body.length && "…"}
                </p>
              ) : (
                <T>The passage changed. Check the latest manuscript.</T>
              )}
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex flex-wrap gap-1">
          {(["draft", "review", "export"] as const).map((id, i) => (
            <Button
              key={id}
              aria-pressed={step === id}
              variant={step === id ? "default" : "ghost"}
              onClick={() => {
                // The export describes the latest review, so its status line must too.
                if (id === "export") setOpenReview(undefined);
                setStep(id);
              }}
            >
              {embedded ? (
                [gt`Evidence and data`, gt`Review`, gt`Export`][i]
              ) : (
                <>
                  {i + 1} · {[gt`Draft`, gt`Review`, gt`Export`][i]}
                </>
              )}
            </Button>
          ))}
        </div>
        <span className={note}>
          {words} <T>words</T> · {draft.sources.length} <T>sources</T> ·{" "}
          {book.problem
            ? gt`Not saved`
            : book.saving
              ? gt`Saving…`
              : gt`Saved in your study folder`}
        </span>
      </div>
      {notice && <p role="alert">{notice}</p>}
      {[book, reviews, latest].map((item) => (
        <StudyStatus key={item.file.path} file={item.file} problem={item.problem} />
      ))}
      <RevisionNotice record={record} />
      <ResultNotice
        project={project}
        manuscript={draft.body}
        inspect={() => {
          setStep("review");
          reveal("results");
        }}
      />
      {study && (
        <StudyDashboard
          progress={reviewProgress(study, draft, rows, record)}
          backToLatest={earlier ? () => openPast(undefined) : undefined}
          resume={(target) => {
            setStep("review");
            if (target === "synthesis" || target === "verification") {
              setTask(study.task);
              setStage(target);
              setPreview("");
              reveal("team");
            } else reveal(target);
          }}
          inspect={() => {
            setStep("draft");
            reveal("citations");
          }}
        />
      )}
      {step === "draft" && (
        <>
          {!embedded && <Suggestions project={project} draft={draft} apply={edit} />}
          <div
            className={
              embedded ? "space-y-4" : "grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]"
            }
          >
            <div className="min-w-0 space-y-3">
              {!embedded && (
                <>
                  <Input
                    aria-label={gt`Study title`}
                    value={draft.title}
                    placeholder={gt`Study title`}
                    onChange={(e) => edit({ title: e.target.value })}
                  />
                  <Textarea
                    style={{ minHeight: "24rem", maxHeight: "70vh" }}
                    id="kepler-manuscript"
                    aria-label={gt`Manuscript text`}
                    value={draft.body}
                    onChange={(e) => edit({ body: e.target.value })}
                    placeholder={gt`Write or paste your manuscript. Cite sources by their number, like [S1].`}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={() => setStep("review")}>
                      <T>Continue to review</T>
                    </Button>
                    <ManuscriptImport key={scope} project={project} draft={draft} apply={edit} />
                  </div>
                  {isLatex(draft.body) ? (
                    <LatexEquations key={scope} body={draft.body} />
                  ) : (
                    <details className={box}>
                      <summary className="cursor-pointer font-medium">
                        <T>Start from a template</T>
                      </summary>
                      <select
                        className={field}
                        aria-label={gt`Manuscript template`}
                        value={draft.template}
                        onChange={(e) => {
                          edit({ template: e.target.value });
                          setOutline("");
                        }}
                      >
                        {Object.keys(outlines).map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <Textarea
                        aria-label={gt`Headings`}
                        rows={6}
                        value={outline || headings}
                        onChange={(e) => setOutline(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          disabled={!outline.trim() && !headings}
                          onClick={() => {
                            if (
                              !draft.body ||
                              window.confirm(gt`Replace draft with these headings?`)
                            )
                              edit({ body: scaffold(outline.trim() || headings) });
                          }}
                        >
                          <T>Use template</T>
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setOutline(outlineFrom(outline || draft.body))}
                        >
                          <T>Take headings from pasted text</T>
                        </Button>
                      </div>
                      <p className={note}>
                        <T>
                          Paste a paper you like above to copy its structure. Check the journal's
                          current instructions yourself.
                        </T>
                      </p>
                    </details>
                  )}
                </>
              )}
              <details className={box}>
                <summary className="cursor-pointer font-medium">
                  <T>Notes and reviewer comments</T>
                </summary>
                <Textarea
                  aria-label={gt`Notes and reviewer comments`}
                  value={draft.notes}
                  onChange={(e) => edit({ notes: e.target.value })}
                  placeholder={gt`Author notes, journal requirements or reviewer comments`}
                />
                <label className={note}>
                  <T>Reporting checklist</T>
                  <select
                    className={field}
                    aria-label={gt`Reporting checklist`}
                    value={draft.guide}
                    onChange={(e) => edit({ guide: e.target.value as Draft["guide"] })}
                  >
                    {Object.keys(checks).map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </label>
              </details>
              <details className={box}>
                <summary className="cursor-pointer font-medium">
                  <T>Analysis data</T>
                  {draft.filename && " · " + draft.filename}
                </summary>
                <div className="flex flex-wrap gap-2">
                  <FileButton
                    accept=".csv,.txt,.py,.R"
                    label={gt`Analysis file`}
                    choose={([f]) => f && void analysisFile(f)}
                  >
                    <T>Add a CSV or script</T>
                  </FileButton>
                  {draft.artifact && (
                    <Button variant="ghost" onClick={() => edit({ artifact: "", filename: "" })}>
                      <T>Remove</T>
                    </Button>
                  )}
                </div>
                <p className={note}>
                  <T>
                    Kepler summarizes simple CSV files. Reviewers read scripts as text. To run one,
                    use the locked space in Review.
                  </T>
                </p>
                {draft.artifact && /\.csv$/iu.test(draft.filename) && (
                  <DataCheck text={draft.artifact} />
                )}
                {summary && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr>
                          {[
                            gt`Column`,
                            gt`Values`,
                            gt`Missing`,
                            gt`Mean`,
                            gt`Lowest`,
                            gt`Highest`,
                          ].map((label) => (
                            <th key={label} className="py-1 pr-2">
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {summary.columns.map((c) => (
                          <tr key={c.name} className="border-t">
                            <td className="py-1 pr-2">{c.name}</td>
                            <td>{c.n}</td>
                            <td>{c.missing}</td>
                            <td>{Number(c.mean.toPrecision(6))}</td>
                            <td>{c.min}</td>
                            <td>{c.max}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </details>
              <AbstractCheck body={draft.body} show={show} />
              <EvidencePanel
                record={record}
                study={study}
                locked={approved}
                update={update}
                show={show}
              />
            </div>
            <div className="min-w-0 space-y-4">
              {!embedded && (
                <div className={box}>
                  <VersionsPanel
                    reviewed={study?.draft}
                    project={project}
                    draft={draft}
                    replace={(next) => edit(next)}
                  />
                </div>
              )}
              <div className={box}>
                <strong>
                  <T>Sources for this manuscript</T>
                </strong>
                {draft.sources.map((s, i) => (
                  <div key={s.id} className="flex items-start justify-between gap-2 text-xs">
                    <span className="min-w-0 break-words">
                      <span className="font-medium">[{sourceId(s, i)}]</span> {s.title}
                    </span>
                    <button
                      type="button"
                      className="shrink-0 underline"
                      onClick={() => {
                        if (window.confirm(gt`Remove this source from the manuscript?`))
                          edit({ sources: draft.sources.filter((item) => item.id !== s.id) });
                      }}
                    >
                      <T>Remove</T>
                    </button>
                  </div>
                ))}
                {attachable.length > 0 && (
                  <LibraryPicker
                    key={scope}
                    sources={attachable}
                    attach={(source) => edit({ sources: [...draft.sources, source] })}
                  />
                )}
                {openSources && (
                  <Button variant="outline" onClick={openSources}>
                    <T>Find or import sources</T>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
      {step === "review" && (
        <>
          <div id="kepler-report-team" tabIndex={-1} className={box}>
            <label className="block space-y-1 font-medium">
              <T>What do you need?</T>
              <select
                className={field}
                aria-label={gt`Review type`}
                value={task}
                onChange={(e) => {
                  setTask(e.target.value as Task);
                  setStage("review");
                  setPreview("");
                }}
              >
                {(Object.keys(tasks) as Task[]).map((t) => (
                  <option key={t} value={t}>
                    {taskNames[t]}
                  </option>
                ))}
              </select>
            </label>
            <TeamPicker review choices={choices} picks={selected} change={setSelected} />
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!valid}
                onClick={() => {
                  setPreview(fingerprint);
                  setTrusted(false);
                  paying.ask();
                }}
              >
                <T>Check before sending</T>
                {stage !== "review" && " · " + stageNames[stage]}
              </Button>
              {study && study.rounds.length < 3 && stage === "review" && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setTask(study.task);
                    setStage(study.rounds.length === 1 ? "synthesis" : "verification");
                    setPreview("");
                  }}
                >
                  {stageNames[study.rounds.length === 1 ? "synthesis" : "verification"]}
                </Button>
              )}
              {stage !== "review" && (
                <Button variant="ghost" onClick={() => setStage("review")}>
                  <T>Start a new review instead</T>
                </Button>
              )}
            </div>
            {!valid && (
              <p role="status" className={note}>
                {reason}
              </p>
            )}
            {valid && preview === fingerprint && (
              <div className="space-y-3">
                <Recipients team={jobs.map((j, i) => ({ ...team[i]!, role: j.role }))} />
                <p className="text-sm">
                  <T>Included</T> ·{" "}
                  {[
                    gt`manuscript (words: ${{ count: wordCount(sent.body) }})`,
                    sent.notes.trim() && gt`your notes`,
                    sent.sources.length > 0 && gt`sources (${{ count: sent.sources.length }})`,
                    sent.artifact && gt`analysis input ${{ name: sent.filename }}`,
                    stage !== "review" && gt`the recorded reports`,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                {sent.artifact && /\.csv$/iu.test(sent.filename) && (
                  <details>
                    <summary className="cursor-pointer text-sm font-medium">{gt`CSV data check`}</summary>
                    <DataCheck text={sent.artifact} />
                  </details>
                )}
                {jobs.map((j) => (
                  <details key={j.key}>
                    <summary className="cursor-pointer text-xs">
                      <T>Exact message</T> · {j.label}
                    </summary>
                    <pre className="max-h-52 overflow-auto whitespace-pre-wrap">{j.prompt}</pre>
                  </details>
                ))}
                {runsCode && <RunConsent agreed={trusted} change={setTrusted} />}
                <PaidSending
                  sending={paying}
                  names={Object.fromEntries(
                    jobs.map((j, i) => [team[i]!.provider.driver, j.label.split(" · ")[0]!]),
                  )}
                />
                <Button disabled={!ready} onClick={() => void send()}>
                  <T>Send to reviewers</T>
                </Button>
              </div>
            )}
          </div>
          <ScriptRuns key={scope} project={project} manuscript={draft.body} />
          {study && (
            <div className={box}>
              <strong>
                {taskNames[study.task]} · {time(study.at)}
              </strong>
              {edited && !approved && (
                <p className="rounded-lg bg-muted p-2 text-sm">
                  <T>
                    You have edited the draft since this review. The reports still count. Reread
                    your changes before you sign off, or start a new review for big ones.
                  </T>
                </p>
              )}
              {study.rounds.flatMap((r) =>
                r.jobs.map((j) => (
                  <Report
                    current={draft.body}
                    show={show}
                    key={j.id}
                    job={j}
                    thread={threads.find((t) => t.id === j.id)}
                    study={study}
                    locked={approved}
                    update={update}
                    record={(report) => recordReport(j.id, report)}
                  />
                )),
              )}
              {!approved && !earlier && (
                <details id="kepler-report-signoff" tabIndex={-1} className="space-y-2">
                  <summary className="cursor-pointer">
                    <T>Human sign-off</T>
                  </summary>
                  <p className={note}>
                    <T>
                      Respond to every report first. A review swarm also needs its reports combined
                      and checked. Your sign-off covers the draft exactly as it is now.
                    </T>
                  </p>
                  {reviewChecks(study, draft, rows).map((c) => (
                    <label key={c} className="block">
                      <input
                        type="checkbox"
                        checked={checked.includes(c)}
                        onChange={(e) => update(checkItem(study, draft, c, e.target.checked))}
                      />{" "}
                      {c}
                    </label>
                  ))}
                  <Input
                    value={by}
                    onChange={(e) => setBy(e.target.value)}
                    placeholder={gt`Reviewer name`}
                  />
                  <Button
                    disabled={
                      !by.trim() ||
                      Boolean(
                        book.problem ||
                        latest.problem ||
                        reviews.problem ||
                        book.saving ||
                        latest.saving,
                      ) ||
                      !approvable(study, draft)
                    }
                    onClick={() =>
                      update({ ...study, approval: { by: by.trim(), at: now(), draft } })
                    }
                  >
                    <T>Approve this revision locally</T>
                  </Button>
                </details>
              )}
              {approved && study.approval && (
                <p className="font-medium">
                  <T>Signed off</T> · {study.approval.by} · {time(study.approval.at)}
                </p>
              )}
            </div>
          )}
          {reviews.value.items.length > 1 && (
            <ReviewHistory
              project={project}
              items={reviews.value.items}
              names={taskNames}
              current={opened}
              open={openPast}
            />
          )}
          <Button
            variant="outline"
            onClick={() => {
              setOpenReview(undefined);
              setStep("export");
            }}
          >
            <T>Continue to export</T>
          </Button>
        </>
      )}
      {step === "export" && (
        <>
          <p className={box}>
            {approved
              ? gt`You have signed off this exact draft.`
              : gt`This draft has no sign-off yet.`}
          </p>
          {reviews.value.items.length > 0 && (
            <ReviewHistory
              project={project}
              items={reviews.value.items}
              names={taskNames}
              current={undefined}
              open={openPast}
            />
          )}
          <Button onClick={() => void download()}>
            <T>Export private review ZIP</T>
          </Button>
          {isLatex(draft.body) && <LatexDownload draft={draft} />}
          <p className={note}>
            {!isLatex(draft.body) && (
              <>
                <T>For a Word copy use Versions in Draft.</T>{" "}
              </>
            )}
            <T>
              The ZIP holds everything for your records: notes, reviews, sources and data. Check it
              before sharing. Nothing is published.
            </T>
          </p>
          <ArchiveCheckPanel
            key={scope}
            draft={draft}
            latest={study}
            reviews={reviews.value.items}
          />
        </>
      )}
    </fieldset>
  );
}
