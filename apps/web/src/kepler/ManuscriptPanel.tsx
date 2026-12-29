import { useAtomValue } from "@effect/atom-react";
import {
  isLatex,
  type ManuscriptLook,
  modelName,
  proposedChanges,
  proposedComments,
  proposedLook,
  proposedQuotes,
  type ProposedSource,
  proposedSources,
  type SourceQuote,
  splitResearchMessage,
  withSourceNumbers,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import { T, useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { toastManager } from "../components/ui/toast";
import { useThreadProjection } from "../state/entities";
import { primaryServerProvidersAtom } from "../state/server";
import { type Passage, questionAbout } from "./AskAbout";
import { AskForFormat } from "./AskForFormat";
import { setTogetherMode, useChatMaterial } from "./chatMaterial";
import { LatexManuscript, Proposal } from "./LatexManuscript";
import type { Lost } from "./lostReason";
import { ManuscriptPages, type Proposed } from "./ManuscriptPages";
import { CitationPreview } from "./CitationPreview";
import { chatFolders, draftPath } from "./manuscriptTarget";
import { manuscriptSession, saveForReview } from "./manuscriptSession";
import { FilesDialog } from "./ManuscriptTools";
import { useLookSummary } from "./MatchPaper";
import { addNewSources, type NewSources } from "./newSources";
import { StudyStatus } from "./StudyStatus";
import { type Origin, type Settled, withSettled } from "./manuscriptWorkflow";
import { draftFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

const NONE: readonly string[] = [];
const NO_SOURCES: readonly ProposedSource[] = [];
const NO_QUOTES: readonly SourceQuote[] = [];

/** Remembers which reply a suggestion on the pages came from. */
function withMark(origins: readonly Origin[], reply: Omit<Origin, "marks">, mark: string) {
  if (!origins.some(({ id }) => id === reply.id))
    return [...origins, { ...reply, marks: [mark] }].slice(-30);
  return origins.map((origin) =>
    origin.id === reply.id ? { ...origin, marks: [...origin.marks, mark].slice(-200) } : origin,
  );
}

/** What the newest reply with suggestions holds. Older ones were written for older text. */
function useProposals(threadRef: ScopedThreadRef) {
  const messages = useThreadProjection(threadRef)?.projection.messages ?? [];
  for (let at = messages.length - 1; at >= 0; at--) {
    const { id, role, streaming, text } = messages[at]!;
    if (role !== "assistant" || streaming) continue;
    const items: Proposed[] = [
      // Comments point at words that a change may replace, so they come first.
      ...proposedComments(text).map((comment, i) => ({
        kind: "comment" as const,
        comment,
        id: id + ":c" + String(i),
      })),
      ...proposedChanges(text).map((change, i) => ({
        kind: "change" as const,
        change,
        id: id + ":" + String(i),
      })),
    ];
    const look = proposedLook(text);
    const sources = proposedSources(text);
    if (items.length || look || sources.length) {
      const asked = messages.slice(0, at).findLast((message) => message.role === "user");
      return {
        items,
        origin: {
          id,
          question: splitResearchMessage(asked?.text ?? "")
            .question.replaceAll(/\s+/gu, " ")
            .trim()
            .slice(0, 160),
          at: DateTime.formatIso(messages[at]!.createdAt),
        },
        look,
        lookId: id + ":look",
        sources,
        sourcesId: id + ":sources",
        quotes: proposedQuotes(text),
      };
    }
  }
  return {
    items: [],
    origin: null,
    look: null,
    lookId: "",
    sources: NO_SOURCES,
    sourcesId: "",
    quotes: NO_QUOTES,
  };
}

/** Adds the papers a reply cites to the sources, so its changes can use their numbers. */
function useNewSources(
  project: EnvironmentProject,
  papers: readonly ProposedSource[],
  id: string,
  wanted: boolean,
  done: (added: NewSources) => void,
) {
  const [state, setState] = useState<{ id: string; found: NewSources | "failed" }>();
  const started = useRef("");
  const found = state?.id === id ? state.found : undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a finished reply adds its papers to the saved sources once
  useEffect(() => {
    if (!wanted || found || started.current === id) return;
    started.current = id;
    void addNewSources(project, papers)
      .catch(() => null)
      .then((added) => {
        setState({ id, found: added ?? "failed" });
        if (added) done(added);
      });
  });
  const again = () => {
    started.current = "";
    setState(undefined);
  };
  return { found, adding: wanted && !found, again };
}

function useAuthor(threadRef: ScopedThreadRef) {
  const providers = useAtomValue(primaryServerProvidersAtom);
  const chosen = useThreadProjection(threadRef)?.projection.thread.modelSelection;
  return chosen ? modelName(providers, chosen) : "AI";
}

/** The manuscript beside a chat. Nothing an AI proposes counts before the researcher keeps it. */
export function ManuscriptPanel({
  project,
  threadRef,
  ask: send,
}: {
  project: EnvironmentProject;
  threadRef: ScopedThreadRef;
  ask: (text: string) => void;
}) {
  const gt = useGT();
  const summary = useLookSummary();
  const { file, value: draft, status, saving, problem } = useStudyFile(project, draftFile);
  const decided = draft.decided ?? NONE;
  const [lost, setLost] = useState<Readonly<Record<string, Lost | undefined>>>({});
  const [retry, setRetry] = useState("");
  const [files, setFiles] = useState(false);
  const [format, setFormat] = useState(false);
  const [dismissed, setDismissed] = useState("");
  const { items, look, lookId, sources, sourcesId, quotes, origin } = useProposals(threadRef);
  const author = useAuthor(threadRef);
  const asked = useChatMaterial((state) => state.asking[threadRef.threadId]);
  const latex = isLatex(draft.body);
  const ready = status !== "loading";
  const edit = (patch: Partial<typeof draft>) =>
    void file.save({ ...file.getSnapshot().value, ...patch });
  const settle = (id: string, how: Settled = {}) => {
    const now = file.getSnapshot().value;
    const { mark } = how;
    edit({
      ...withSettled(now, id, how),
      ...(mark !== undefined && origin && { origins: withMark(now.origins ?? [], origin, mark) }),
    });
  };
  const undecided = items.filter(({ id }) => !decided.includes(id));
  const { found, adding, again } = useNewSources(
    project,
    sources,
    sourcesId,
    ready && sources.length > 0 && (!decided.includes(sourcesId) || undecided.length > 0),
    ({ added }) => {
      settle(sourcesId);
      if (added.length)
        toastManager.add({
          type: "success",
          title: gt`Added to your sources`,
          description: added.join("; "),
        });
    },
  );
  const numbers = typeof found === "object" ? found.numbers : null;
  const open =
    sources.length && !numbers
      ? []
      : undecided.map((item) =>
          item.kind === "change" && numbers
            ? {
                ...item,
                change: {
                  ...item.change,
                  after: withSourceNumbers(item.change.after, numbers),
                },
              }
            : item,
        );
  const basis = { study: project, threadRef, quotes, papers: sources };
  const ask = (question: string, passage?: Passage) => {
    const text = passage ? questionAbout(question, passage) : question;
    // The AI reads the saved text, so the newest words have to be there first.
    void saveForReview(project)
      .catch(() => false)
      .then((saved) => {
        if (!saved) {
          setRetry(text);
          return;
        }
        setRetry("");
        send(text);
      });
  };
  const fix = (remarks: string) => {
    // The AIs that wrote these comments only look for problems. The AI of this chat makes the change.
    setTogetherMode(threadRef.threadId, undefined);
    ask(gt`Change my manuscript so that it settles this:` + "\n\n" + remarks);
  };
  const reply = (remarks: string) => {
    setTogetherMode(threadRef.threadId, undefined);
    ask(
      gt`My replies to your suggestions for my manuscript. The changes named here are no longer on my pages. Suggest a new change wherever a reply asks for something else:` +
        "\n\n" +
        remarks,
    );
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a request made under a reply waits until the manuscript it is about is open
  useEffect(() => {
    if (!asked || !ready) return;
    useChatMaterial.setState(({ asking }) => ({
      asking: { ...asking, [threadRef.threadId]: undefined },
    }));
    ask(asked);
  });
  if (!ready)
    return (
      <div className="p-4 text-sm">
        <StudyStatus file={file} problem={problem} />
        {!problem && (
          <p role="status">
            <T>Opening your manuscript…</T>
          </p>
        )}
      </div>
    );
  const arrange = (next: Partial<ManuscriptLook>) => {
    settle(lookId);
    void manuscriptSession(project).arrange(next);
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto pt-3 text-sm">
      <div className="flex flex-wrap items-center gap-2 px-3">
        <div className="min-w-40 flex-1">
          <Input
            aria-label={gt`Manuscript title`}
            placeholder={gt`Untitled manuscript`}
            value={draft.title}
            onChange={(event) => edit({ title: event.target.value })}
          />
        </div>
        <span className="text-xs text-muted-foreground" role="status">
          {problem ? gt`Not saved` : saving ? gt`Saving…` : gt`Saved`}
        </span>
        {latex && (
          <>
            <Button size="sm" variant="outline" onClick={() => setFiles(true)}>
              <T>Open a file or an earlier version</T>
            </Button>
            <Button size="sm" variant="outline" onClick={() => setFormat(true)}>
              <T>Ask AI for another format…</T>
            </Button>
          </>
        )}
      </div>
      {retry && (
        <div role="alert" className="mx-3 rounded-lg border p-2">
          <T>Question not sent. Resolve the save problem first.</T>
          <p className="line-clamp-2">{retry}</p>
          <Button size="xs" onClick={() => ask(retry)}>
            <T>Retry</T>
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setRetry("")}>
            <T>Dismiss</T>
          </Button>
        </div>
      )}
      {problem && (
        <div className="px-3">
          <StudyStatus file={file} problem={problem} />
        </div>
      )}
      {look && !latex && !decided.includes(lookId) && (
        <section
          aria-label={gt`Suggested layout`}
          className="mx-3 space-y-2 rounded-lg border bg-muted p-3"
        >
          <p>
            <T>Suggested layout:</T> {summary(look)}
          </p>
          {typeof look.citations === "object" && (
            <CitationPreview style={look.citations} sources={draft.sources} />
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={() => arrange(look)}>
              <T>Use it</T>
            </Button>
            <Button size="sm" variant="outline" onClick={() => settle(lookId)}>
              <T>Discard</T>
            </Button>
          </div>
        </section>
      )}
      {adding && (
        <p role="status" className="px-3 text-muted-foreground">
          <T>Looking up the suggested sources…</T>
        </p>
      )}
      {found === "failed" && (
        <div role="alert" className="flex items-center justify-between gap-2 px-3">
          <T>The suggested sources could not be saved.</T>
          <Button size="xs" variant="outline" onClick={again}>
            <T>Try again</T>
          </Button>
        </div>
      )}
      {typeof found === "object" && found.unsure.length > 0 && dismissed !== sourcesId && (
        <div role="alert" className="mx-3 flex items-start gap-2 rounded-lg border p-2">
          <p className="flex-1">
            {gt`Added to your sources, but no published record was found. Check that these exist: ${{ titles: found.unsure.join("; ") }}`}
          </p>
          <Button size="xs" variant="ghost" onClick={() => setDismissed(sourcesId)}>
            <T>Dismiss</T>
          </Button>
        </div>
      )}
      <ul className="space-y-2 px-3 empty:hidden">
        {open.map((item) =>
          item.kind === "change" && (latex || lost[item.id]) ? (
            <Proposal
              key={item.id}
              change={item.change}
              basis={basis}
              body={draft.body}
              why={lost[item.id]}
              retry={() => setLost((ids) => ({ ...ids, [item.id]: undefined }))}
              discard={() => settle(item.id, { done: "dropped" })}
              {...(latex && {
                keep: (body: string) => {
                  edit({ body });
                  settle(item.id, { done: "kept" });
                },
              })}
            />
          ) : item.kind === "comment" && (latex || lost[item.id]) ? (
            <li key={item.id} className="space-y-2 rounded-lg border p-3">
              <p className="border-s-2 ps-2 text-muted-foreground">{item.comment.quote}</p>
              <p className="whitespace-pre-wrap">{item.comment.text}</p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => fix("> " + item.comment.quote + "\n\n" + item.comment.text)}
                >
                  <T>Fix</T>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => settle(item.id, { done: "kept" })}
                >
                  <T>Close</T>
                </Button>
              </div>
            </li>
          ) : null,
        )}
      </ul>
      {latex ? (
        <LatexManuscript draft={draft} edit={edit} ask={ask} />
      ) : (
        <ManuscriptPages
          key={project.id}
          project={project}
          threadRef={threadRef}
          draft={draft}
          waiting={open.filter(({ id }) => !lost[id])}
          basis={basis}
          author={author}
          settled={(id, mark) => settle(id, { mark })}
          decided={(suggestions, keep) => {
            const marks = new Set(suggestions.map(({ mark }) => mark));
            const { settled = {} } = file.getSnapshot().value;
            // The chat shows what became of each suggestion.
            for (const id of Object.keys(settled))
              if (marks.has(settled[id]?.mark ?? ""))
                settle(id, { done: keep ? "kept" : "dropped" });
          }}
          folders={() => chatFolders(threadRef)}
          lost={(id, why) => setLost((ids) => ({ ...ids, [id]: why }))}
          edit={edit}
          ask={ask}
          fix={fix}
          reply={reply}
        />
      )}
      {files && (
        <FilesDialog
          project={project}
          draft={draft}
          pages={false}
          session={manuscriptSession(project)}
          edit={edit}
          close={() => setFiles(false)}
        />
      )}
      {format && (
        <AskForFormat
          latex
          manuscript={draftPath(threadRef)}
          project={project}
          close={() => setFormat(false)}
          ask={ask}
        />
      )}
    </div>
  );
}
