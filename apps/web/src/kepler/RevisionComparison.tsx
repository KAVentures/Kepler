import { Suspense, use, useState } from "react";
import { T, useGT } from "gt-react";
import { FileDiff } from "@pierre/diffs/react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "../components/ui/dialog";
import { useRenderedAppearance } from "../hooks/useTheme";
import { useDiffThemeName } from "../lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "../lib/syntaxHighlighting";
import type { Draft } from "./manuscriptWorkflow";
import type { Version } from "./studyData";
import { readStudyFile } from "./studyFiles";
import { mainPath } from "./manuscriptFile";
import { readVersion } from "./versions";
import { markdownFromWord } from "./wordFile";
import { compareDrafts, type Revision } from "./compareDrafts";

interface Props {
  project: EnvironmentProject;
  draft: Draft;
  reviewed: Draft | undefined;
  versions: readonly Version[];
  word: boolean;
}

async function read(props: Props, key: string): Promise<Revision | null> {
  if (key === "word") {
    const file = await readStudyFile(props.project, mainPath, "base64");
    if (!file?.revision || file.truncated) return null;
    return { body: await markdownFromWord(file.contents), snapshot: null };
  }
  const snapshot =
    key === "draft"
      ? props.draft
      : key === "reviewed"
        ? props.reviewed
        : await readVersion(props.project, Number(key));
  return snapshot ? { body: snapshot.body, snapshot } : null;
}

export function Differences({
  before,
  after,
  wordNotice = true,
}: {
  before: Revision;
  after: Revision;
  wordNotice?: boolean;
}) {
  const theme = useDiffThemeName(useRenderedAppearance());
  const gt = useGT();
  const { beforeWords, afterWords, inputs, citations, text } = compareDrafts(before, after);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-3 text-muted-foreground">
        <span>
          <T>Words</T> · {beforeWords} → {afterWords}
        </span>
        {text.kind === "diff" && (
          <span>
            <T>Lines</T> · +{text.additions} / −{text.deletions}
          </span>
        )}
      </div>
      {inputs ? (
        <div className="space-y-1 break-words">
          {before.snapshot?.title !== after.snapshot?.title && (
            <p>
              <T>Title</T> · {before.snapshot?.title || gt`None`} →{" "}
              {after.snapshot?.title || gt`None`}
            </p>
          )}
          {inputs.analysis && (
            <p>
              <T>Analysis input changed</T> · {before.snapshot?.filename || gt`None`} →{" "}
              {after.snapshot?.filename || gt`None`}
            </p>
          )}
          {inputs.added.length > 0 && (
            <p>
              <T>Added sources</T> · {inputs.added.join(", ")}
            </p>
          )}
          {inputs.removed.length > 0 && (
            <p>
              <T>Removed sources</T> · {inputs.removed.join(", ")}
            </p>
          )}
          {inputs.changed.length > 0 && (
            <p>
              <T>Changed sources</T> · {inputs.changed.join(", ")}
            </p>
          )}
        </div>
      ) : wordNotice ? (
        <p className="rounded-lg bg-muted p-3">
          <T>
            Word preview uses extracted text with tracked changes accepted. Comments, images and
            layout stay in Word. Source files and analysis inputs cannot be compared from Word.
          </T>
        </p>
      ) : null}
      {citations.length > 0 && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">
            <T>Changed citation counts</T> · {citations.length}
          </summary>
          <ul className="mt-2 max-h-40 overflow-auto">
            {citations.map((c) => (
              <li key={c.id}>
                [{c.id}] {c.from} → {c.to}
              </li>
            ))}
          </ul>
        </details>
      )}
      {text.kind === "same" ? (
        <p className="rounded-lg bg-muted p-4">
          <T>The manuscript text is identical.</T>
        </p>
      ) : text.kind === "diff" ? (
        <div
          className="overflow-hidden rounded-lg border text-xs"
          role="region"
          aria-label={gt`Manuscript changes`}
        >
          <FileDiff
            fileDiff={text.file}
            options={{
              diffStyle: "unified",
              theme,
              overflow: "wrap",
              disableFileHeader: true,
              preferredHighlighter: PREFERRED_HIGHLIGHTER,
            }}
          />
        </div>
      ) : (
        <>
          <p>
            <T>These edits are too extensive to highlight. Both texts are shown below.</T>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <section>
              <strong>
                <T>Before</T>
              </strong>
              <p className="whitespace-pre-wrap break-words">{before.body}</p>
            </section>
            <section>
              <strong>
                <T>After</T>
              </strong>
              <p className="whitespace-pre-wrap break-words">{after.body}</p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

// A comparison holds the snapshot selected when the dialog was opened.
// The current promise alone renders, even if an earlier read finishes later.
function selection(data: Props, from: string, to: string) {
  return {
    data,
    from,
    to,
    result: Promise.all([read(data, from), read(data, to)]).catch(() => null),
  };
}
type Comparison = ReturnType<typeof selection>;
function Pair({ result }: { result: Comparison["result"] }) {
  const pair = use(result);
  if (!pair?.[0] || !pair[1])
    return (
      <p role="alert">
        <T>
          A version could not be read. Check the study folder and try again. Your draft is
          unchanged.
        </T>
      </p>
    );
  return <Differences before={pair[0]} after={pair[1]} />;
}

function ComparisonBody({
  comparison,
  select,
}: {
  comparison: Comparison;
  select: (next: Comparison) => void;
}) {
  const { data, from, to, result } = comparison;
  const gt = useGT();
  const options = [
    { id: "draft", label: gt`Current draft` },
    ...(data.word ? [{ id: "word", label: gt`Main.docx` }] : []),
    ...(data.reviewed ? [{ id: "reviewed", label: gt`Last reviewed draft` }] : []),
    ...data.versions.map((v) => ({ id: String(v.number), label: "v" + v.number + " · " + v.name })),
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {([true, false] as const).map((first) => (
          <label key={first ? "from" : "to"} className="min-w-0 space-y-1 text-sm font-medium">
            {first ? gt`Before` : gt`After`}
            <select
              className="block w-full truncate rounded-lg border bg-background p-2"
              value={first ? from : to}
              onChange={(e) => {
                const key = e.target.value;
                select(
                  first
                    ? selection(data, key, key === to ? from : to)
                    : selection(data, key === from ? to : from, key),
                );
              }}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <Suspense
        key={from + ":" + to}
        fallback={
          <p role="status">
            <T>Reading versions…</T>
          </p>
        }
      >
        <Pair result={result} />
      </Suspense>
    </>
  );
}

export function RevisionComparison(props: Props) {
  const [comparison, setComparison] = useState<Comparison | null>(null);
  if (!props.versions.length && !props.reviewed && !props.word) return null;
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          setComparison(null);
          return;
        }
        const from = props.word
          ? "draft"
          : props.versions[0]
            ? String(props.versions[0].number)
            : "reviewed";
        setComparison(selection(props, from, props.word ? "word" : "draft"));
      }}
    >
      <DialogTrigger render={<Button variant="outline" className="w-full" />}>
        {props.word ? <T>Preview Word changes</T> : <T>Compare versions</T>}
      </DialogTrigger>
      <DialogPopup className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            <T>Compare manuscript versions</T>
          </DialogTitle>
          <DialogDescription>
            <T>Read-only comparison. Your files stay unchanged and nothing is sent to AI.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {comparison && <ComparisonBody comparison={comparison} select={setComparison} />}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
