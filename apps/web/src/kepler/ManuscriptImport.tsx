import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { Suspense, use, useState } from "react";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { ChangeChoices } from "./ChangeChoices";
import { readLatex } from "./latexFile";
import type { Draft } from "./manuscriptWorkflow";
import { readPaper } from "./researchPapers";
import { Differences } from "./RevisionComparison";
import { draftFile, shelfFile, wordCount } from "./studyData";
import { maxFileBytes, studyFile } from "./studyFiles";
import { FileButton } from "./StudyStatus";
import { chosenText, textChanges } from "./textChanges";
import { keepDraft } from "./versions";
import { inspectWordImport, notesWithComments, type WordComment } from "./wordFile";

type Props = {
  project: EnvironmentProject;
  draft: Draft;
  apply: (patch: Partial<Draft>) => void;
  /** Opens a Word file as it is, where the manuscript is shown as pages. */
  openWord?: (file: File) => void;
};

export async function readPlainText(file: File) {
  if (file.size > 64000000) throw new Error();
  const text = await file.text();
  if (!text.trim() || text.length > 500000) throw new Error();
  return text;
}

const latexFile = /\.(?:tex|bib|zip)$/iu;

async function read(project: EnvironmentProject, files: File[]) {
  if (files.some((item) => latexFile.test(item.name)))
    return { kind: "latex", ...(await readLatex(project, files)) } as const;
  const file = files[0]!;
  if (file.size > 64000000) throw new Error();
  if (/\.docx$/iu.test(file.name))
    return { kind: "word", ...(await inspectWordImport(file)) } as const;
  if (/\.pdf$/iu.test(file.name)) {
    const pages = await readPaper(file);
    return {
      kind: "pdf",
      text: pages.join("\n\n"),
      blank: pages.flatMap((p, i) => (p ? [] : [i + 1])),
    } as const;
  }
  if (!/\.(?:md|txt)$/iu.test(file.name)) throw new Error();
  return { kind: "text", text: await readPlainText(file) } as const;
}

function LatexNotes({ data }: { data: Awaited<ReturnType<typeof readLatex>> }) {
  const gt = useGT();
  const list = (names: readonly string[]) =>
    names.slice(0, 12).join(", ") + (names.length > 12 ? " …" : "");
  return (
    <div className="space-y-1 rounded-lg bg-muted p-3 break-words">
      <p>
        <T>
          Your LaTeX stays as written. Only the citation keys change to source numbers, and Download
          LaTeX in Export changes them back.
        </T>
      </p>
      <p>
        {gt`Cited papers found: ${{ found: data.sources.length }}. New in your sources: ${{ added: data.added }}.`}
      </p>
      {data.others > 0 && (
        <p className="font-medium">{gt`Several main files were found. This is ${{ name: data.main }}.`}</p>
      )}
      {data.missing.length > 0 && (
        <p className="font-medium">
          <T>Parts that were not included</T> · {list(data.missing)}
        </p>
      )}
      {data.unreadable.length > 0 && (
        <p className="font-medium">
          <T>Reference files that could not be read</T> · {list(data.unreadable)}
        </p>
      )}
      {data.unknown.length > 0 && (
        <p className="font-medium">
          <T>Citations without a matching reference</T> · {list(data.unknown)}
        </p>
      )}
    </div>
  );
}

function WordComments({
  comments,
  add,
  setAdd,
  disabled,
}: {
  comments: readonly WordComment[];
  add: boolean;
  setAdd: (add: boolean) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="font-medium">
        <T>Open comments in this file</T> · {comments.length}
      </p>
      <ul className="max-h-48 space-y-2 overflow-auto wrap-anywhere">
        {comments.map((comment, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- Two comments can be identical, and the list never changes.
          <li key={i}>
            {comment.quote && (
              <span className="line-clamp-2 text-muted-foreground">“{comment.quote}”</span>
            )}
            {comment.notes.map((note, j) => (
              // oxlint-disable-next-line react/no-array-index-key -- Two replies can be identical, and the list never changes.
              <span key={j} className="block">
                {note.author && <strong>{note.author}: </strong>}
                {note.text}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <label className="flex items-start gap-2">
        <Checkbox
          checked={add}
          disabled={disabled}
          onCheckedChange={(checked) => setAdd(checked === true)}
        />
        <span>
          <T>Add these comments to my notes, so an AI can help me respond to them</T>
        </span>
      </label>
    </div>
  );
}

type Preview = {
  name: string;
  draft: Draft;
  result: Promise<Awaited<ReturnType<typeof read>> | null>;
};

function Review({
  preview,
  project,
  apply,
  close,
  saving,
  setSaving,
}: {
  preview: Preview;
  project: EnvironmentProject;
  apply: Props["apply"];
  close: () => void;
  saving: boolean;
  setSaving: (busy: boolean) => void;
}) {
  const gt = useGT();
  const data = use(preview.result);
  const [view, setView] = useState<"original" | "accepted" | "each" | null>(null);
  const [compare, setCompare] = useState<"read" | "each" | null>(null);
  const [leftOut, setLeftOut] = useState<ReadonlySet<number>>(new Set());
  const [problem, setProblem] = useState("");
  const [addComments, setAddComments] = useState(false);
  const draft = preview.draft;
  const original = data?.kind === "word" ? data.original : null;
  const plain = view === "original" && original !== null ? original : (data?.text ?? "");
  const deciding = view === "each" ? "tracked" : compare === "each" ? "draft" : null;
  const base = deciding === "tracked" ? original : deciding === "draft" ? draft.body : null;
  const pieces = base === null ? null : textChanges(base, plain);
  if (!data)
    return (
      <DialogPanel>
        <p role="alert">
          <T>
            Could not read the full manuscript. Try a smaller Word file, searchable PDF or plain
            text. A LaTeX project needs its main .tex file.
          </T>
        </p>
      </DialogPanel>
    );
  const choose = original !== null && view === null;
  const body = pieces ? chosenText(pieces, leftOut) : plain;
  const show = (nextView: typeof view, nextCompare: typeof compare) => {
    setView(nextView);
    setCompare(nextCompare);
    setLeftOut(new Set());
  };
  const latex = data.kind === "latex" ? data : null;
  const title = draft.title || latex?.title || preview.name.replace(/\.\w+$/u, "");
  const linked = new Set(latex?.sources.map((source) => source.id));
  const sources = latex
    ? [...draft.sources.filter((source) => !linked.has(source.id)), ...latex.sources]
    : draft.sources;
  const comments = (data.kind === "word" && data.comments) || [];
  const notes = addComments ? notesWithComments(draft.notes, comments) : draft.notes;
  const empty = !body.trim();
  const tooLarge =
    body.length > 500000 ||
    new TextEncoder().encode(
      JSON.stringify({ ...draft, title, body, sources, notes }, null, 2) + "\n",
    ).length > maxFileBytes ||
    (latex !== null &&
      new TextEncoder().encode(JSON.stringify(latex.shelf, null, 2) + "\n").length > maxFileBytes);
  const sameText = body === draft.body;
  const unchanged = sameText && title === draft.title && notes === draft.notes;
  const blocked =
    choose || empty || tooLarge || unchanged || (deciding !== null && pieces === null);
  async function commit() {
    if (saving || blocked) return;
    const book = studyFile(project, draftFile);
    const library = studyFile(project, shelfFile);
    const current = () =>
      book.getSnapshot().value === draft &&
      !book.getSnapshot().problem &&
      (!latex || library.getSnapshot().value === latex.base);
    const stale = gt`The draft changed or could not be saved. Close this preview and check your draft before importing again.`;
    setSaving(true);
    setProblem("");
    if (!current() || !(await book.flush().catch(() => false))) {
      setProblem(stale);
      setSaving(false);
      return;
    }
    // A project refresh can replace the open draft while the version is being saved.
    if (
      draft.body.trim() &&
      !sameText &&
      !(await keepDraft(project, draft, gt`Before manuscript import`).catch(() => null))
    ) {
      setProblem(gt`Could not keep the previous version. Nothing was replaced.`);
    } else if (!current()) {
      setProblem(stale);
    } else if (latex?.added && !(await library.save(latex.shelf, true))) {
      setProblem(gt`Could not add the cited papers to your sources. Nothing was replaced.`);
    } else {
      apply({ title, body, sources, notes });
      close();
    }
    setSaving(false);
  }
  return (
    <>
      <DialogPanel>
        <div className="space-y-3 text-sm">
          {data.kind === "word" && (
            <div className="space-y-1 rounded-lg bg-muted p-3">
              <p>
                <T>
                  Only the extracted text will enter your draft. Pictures and layout stay in Word.
                  Check tables, equations and references against the original.
                </T>
              </p>
              {data.unsupported && (
                <p className="font-medium">
                  <T>
                    Some Word content or revisions could not be interpreted. Check both versions in
                    Word.
                  </T>
                </p>
              )}
            </div>
          )}
          {data.kind === "word" && data.comments === null && (
            <p className="font-medium">
              <T>The comments in this file could not be read. Check them in Word.</T>
            </p>
          )}
          {comments.length > 0 && (
            <WordComments
              comments={comments}
              add={addComments}
              setAdd={setAddComments}
              disabled={saving}
            />
          )}
          {data.kind === "pdf" && (
            <div className="space-y-1 rounded-lg bg-muted p-3">
              <p>
                <T>
                  A PDF gives only its text. To keep figures and tables, open the Word file of this
                  paper instead.
                </T>
              </p>
              {data.blank.length > 0 && (
                <p className="font-medium">
                  <T>Pages without extracted text</T> · {data.blank.join(", ")}
                </p>
              )}
            </div>
          )}
          {latex && <LatexNotes data={latex} />}
          {original !== null && (
            <fieldset className="space-y-2" disabled={saving}>
              <legend className="font-medium">
                <T>Choose how to handle tracked changes</T>
              </legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={view === "original" ? "secondary" : "outline"}
                  aria-pressed={view === "original"}
                  onClick={() => show("original", null)}
                >
                  <T>Original text</T>
                </Button>
                <Button
                  variant={view === "accepted" ? "secondary" : "outline"}
                  aria-pressed={view === "accepted"}
                  onClick={() => show("accepted", null)}
                >
                  <T>With edits accepted</T>
                </Button>
                <Button
                  variant={view === "each" ? "secondary" : "outline"}
                  aria-pressed={view === "each"}
                  onClick={() => show("each", null)}
                >
                  <T>Decide one by one</T>
                </Button>
                {view && (
                  <Button variant="ghost" onClick={() => show(null, null)}>
                    <T>Show tracked changes</T>
                  </Button>
                )}
              </div>
            </fieldset>
          )}
          {choose && original !== null ? (
            <Differences
              before={{ body: original, snapshot: null }}
              after={{ body: data.text, snapshot: null }}
              wordNotice={false}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <T>Words</T> · {wordCount(body)}
                </span>
                {draft.body.trim() && plain.trim() && !tooLarge && deciding !== "tracked" && (
                  <span className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => show(view, compare ? null : "read")}
                    >
                      {compare ? gt`Show imported text` : gt`Compare with current draft`}
                    </Button>
                    {compare === "read" && plain !== draft.body && (
                      <Button variant="outline" size="sm" onClick={() => show(view, "each")}>
                        <T>Decide one by one</T>
                      </Button>
                    )}
                  </span>
                )}
              </div>
              {deciding && !pieces && (
                <p role="alert">
                  <T>These texts differ too much to list each change. Choose one text instead.</T>
                </p>
              )}
              {pieces && (
                <ChangeChoices
                  pieces={pieces}
                  leftOut={leftOut}
                  setLeftOut={setLeftOut}
                  disabled={saving}
                />
              )}
              {empty ? (
                <p role="alert">
                  <T>There is no readable text to import.</T>
                </p>
              ) : tooLarge ? (
                <p role="alert">
                  <T>
                    This import exceeds 500,000 characters or the 1 MiB draft limit. Try a shorter
                    document.
                  </T>
                </p>
              ) : deciding ? null : compare ? (
                <Differences
                  before={{ body: draft.body, snapshot: null }}
                  after={{ body, snapshot: null }}
                  wordNotice={false}
                />
              ) : (
                <p className="max-h-80 overflow-auto rounded-lg border p-3 whitespace-pre-wrap wrap-anywhere">
                  {body}
                </p>
              )}
              {sameText && title === draft.title && (
                <p>
                  <T>The manuscript text is identical.</T>
                </p>
              )}
            </>
          )}
          {draft.body.trim() && (
            <p className="text-xs text-muted-foreground">
              <T>
                Kepler will keep your current draft in Versions before replacing its text. Notes,
                sources and analysis inputs stay attached.
              </T>
            </p>
          )}
          {problem && <p role="alert">{problem}</p>}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button disabled={saving || blocked} onClick={() => void commit()}>
          {sameText && addComments
            ? gt`Add comments to notes`
            : draft.body.trim()
              ? gt`Replace draft text`
              : gt`Import text`}
        </Button>
      </DialogFooter>
    </>
  );
}

export function ManuscriptImport({ project, draft, apply, openWord }: Props) {
  const gt = useGT();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saving, setSaving] = useState(false);
  const close = () => setPreview(null);
  return (
    <>
      <FileButton
        multiple
        accept=".docx,.pdf,.md,.txt,.tex,.bib,.zip"
        label={gt`Import manuscript`}
        choose={(files) => {
          const [first] = files;
          if (openWord && first && files.length === 1 && /\.docx$/iu.test(first.name))
            return openWord(first);
          setPreview({
            name: files.map((file) => file.name).join(", "),
            draft,
            result: read(project, files).catch(() => null),
          });
        }}
      >
        <T>Import Word, PDF, LaTeX or text</T>
      </FileButton>
      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open && !saving) close();
        }}
      >
        <DialogPopup className="sm:max-w-3xl" showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>
              <T>Review manuscript import</T>
            </DialogTitle>
            <DialogDescription className="wrap-anywhere">{preview?.name}</DialogDescription>
          </DialogHeader>
          <Suspense
            fallback={
              <DialogPanel>
                <p role="status">
                  <T>Reading manuscript…</T>
                </p>
              </DialogPanel>
            }
          >
            {preview && (
              <Review
                preview={preview}
                project={project}
                apply={apply}
                saving={saving}
                setSaving={setSaving}
                close={close}
              />
            )}
          </Suspense>
        </DialogPopup>
      </Dialog>
    </>
  );
}
