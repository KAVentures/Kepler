import { useAtomValue } from "@effect/atom-react";
import {
  isLatex,
  type ManuscriptLook,
  modelName,
  proposedChanges,
  proposedComments,
  proposedLook,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { useThreadProjection } from "../state/entities";
import { primaryServerProvidersAtom } from "../state/server";
import { type Passage, questionAbout } from "./AskAbout";
import { useChatMaterial } from "./chatMaterial";
import { LatexManuscript, Proposal } from "./LatexManuscript";
import { ManuscriptPages, type Proposed } from "./ManuscriptPages";
import { manuscriptSession, saveForReview } from "./manuscriptSession";
import { FilesDialog } from "./ManuscriptTools";
import { useLookSummary } from "./MatchPaper";
import { StudyStatus } from "./StudyStatus";
import { draftFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

const NONE: readonly string[] = [];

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
    if (items.length || look) return { items, look, lookId: id + ":look" };
  }
  return { items: [], look: null, lookId: "" };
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
  const [lost, setLost] = useState<readonly string[]>([]);
  const [retry, setRetry] = useState("");
  const [files, setFiles] = useState(false);
  const { items, look, lookId } = useProposals(threadRef);
  const author = useAuthor(threadRef);
  const asked = useChatMaterial((state) => state.asking[threadRef.threadId]);
  const latex = isLatex(draft.body);
  const ready = status !== "loading";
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
  const edit = (patch: Partial<typeof draft>) =>
    void file.save({ ...file.getSnapshot().value, ...patch });
  const settle = (id: string) =>
    edit({ decided: [...(file.getSnapshot().value.decided ?? []), id].slice(-500) });
  const open = items.filter(({ id }) => !decided.includes(id));
  const arrange = (next: Partial<ManuscriptLook>) => {
    settle(lookId);
    void manuscriptSession(project).arrange(next);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pt-3 text-sm">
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
          <Button size="sm" variant="outline" onClick={() => setFiles(true)}>
            <T>Open a file or an earlier version</T>
          </Button>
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
      <ul className="space-y-2 px-3 empty:hidden">
        {open.map((item) =>
          item.kind === "change" && (latex || lost.includes(item.id)) ? (
            <Proposal
              key={item.id}
              change={item.change}
              body={draft.body}
              discard={() => settle(item.id)}
              {...(latex && {
                keep: (body: string) => {
                  edit({ body });
                  settle(item.id);
                },
              })}
            />
          ) : item.kind === "comment" && (latex || lost.includes(item.id)) ? (
            <li key={item.id} className="space-y-2 rounded-lg border p-3">
              <p className="border-s-2 ps-2 text-muted-foreground">{item.comment.quote}</p>
              <p className="whitespace-pre-wrap">{item.comment.text}</p>
              <Button size="sm" variant="outline" onClick={() => settle(item.id)}>
                <T>Done</T>
              </Button>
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
          draft={draft}
          waiting={open.filter(({ id }) => !lost.includes(id))}
          author={author}
          settled={settle}
          lost={(id) => setLost((ids) => [...ids, id])}
          edit={edit}
          ask={ask}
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
    </div>
  );
}
