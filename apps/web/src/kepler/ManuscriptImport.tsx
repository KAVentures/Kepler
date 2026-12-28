import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { Suspense, use, useState } from "react";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import type { Draft } from "./manuscriptWorkflow";
import { readPaper } from "./researchPapers";
import { Differences } from "./RevisionComparison";
import { draftFile, wordCount } from "./studyData";
import { maxFileBytes, studyFile } from "./studyFiles";
import { FileButton } from "./StudyStatus";
import { keepDraft } from "./versions";
import { inspectWordImport } from "./wordFile";

type Props = {
  project: EnvironmentProject;
  scope: string;
  draft: Draft;
  apply: (patch: Partial<Draft>) => void;
};

export async function readPlainText(file: File) {
  if (file.size > 64000000) throw new Error();
  const text = await file.text();
  if (!text.trim() || text.length > 500000) throw new Error();
  return text;
}

async function read(scope: string, file: File) {
  if (file.size > 64000000) throw new Error();
  if (/\.docx$/iu.test(file.name))
    return { kind: "word", ...(await inspectWordImport(file)) } as const;
  if (/\.pdf$/iu.test(file.name)) {
    const { pages } = await readPaper(scope, file);
    return {
      kind: "pdf",
      text: pages.join("\n\n"),
      blank: pages.flatMap((p, i) => (p ? [] : [i + 1])),
    } as const;
  }
  if (!/\.(?:md|txt)$/iu.test(file.name)) throw new Error();
  return { kind: "text", text: await readPlainText(file) } as const;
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
  const [view, setView] = useState<"original" | "accepted" | null>(null);
  const [compare, setCompare] = useState(false);
  const [problem, setProblem] = useState("");
  if (!data)
    return (
      <DialogPanel>
        <p role="alert">
          <T>
            Could not read the full manuscript. Try a smaller Word file, searchable PDF or plain
            text.
          </T>
        </p>
      </DialogPanel>
    );
  const draft = preview.draft;
  const original = data.kind === "word" ? data.original : null;
  const choose = original !== null && view === null;
  const body = view === "original" && original !== null ? original : data.text;
  const title = draft.title || preview.name.replace(/\.\w+$/u, "");
  const empty = !body.trim();
  const tooLarge =
    body.length > 500000 ||
    new TextEncoder().encode(JSON.stringify({ ...draft, title, body }, null, 2) + "\n").length >
      maxFileBytes;
  const unchanged = body === draft.body && title === draft.title;
  async function commit() {
    if (saving || choose || empty || tooLarge || unchanged) return;
    const book = studyFile(project, draftFile);
    const current = () => book.getSnapshot().value === draft && !book.getSnapshot().problem;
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
      !(await keepDraft(project, draft, gt`Before manuscript import`).catch(() => null))
    ) {
      setProblem(gt`Could not keep the previous version. Nothing was replaced.`);
    } else if (!current()) {
      setProblem(stale);
    } else {
      apply({ title, body });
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
                  Only the extracted text will enter your draft. Comments, pictures and layout stay
                  in Word. Check tables, equations and references against the original.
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
          {data.kind === "pdf" && (
            <div className="space-y-1 rounded-lg bg-muted p-3">
              <p>
                <T>
                  PDF text may appear out of order. Check columns, tables and equations. Images are
                  not imported.
                </T>
              </p>
              {data.blank.length > 0 && (
                <p className="font-medium">
                  <T>Pages without extracted text</T> · {data.blank.join(", ")}
                </p>
              )}
            </div>
          )}
          {original !== null && (
            <fieldset className="space-y-2" disabled={saving}>
              <legend className="font-medium">
                <T>Choose how to handle tracked changes</T>
              </legend>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={view === "original" ? "secondary" : "outline"}
                  aria-pressed={view === "original"}
                  onClick={() => {
                    setView("original");
                    setCompare(false);
                  }}
                >
                  <T>Original text</T>
                </Button>
                <Button
                  variant={view === "accepted" ? "secondary" : "outline"}
                  aria-pressed={view === "accepted"}
                  onClick={() => {
                    setView("accepted");
                    setCompare(false);
                  }}
                >
                  <T>With edits accepted</T>
                </Button>
                {view && (
                  <Button variant="ghost" onClick={() => setView(null)}>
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
                {draft.body.trim() && !empty && !tooLarge && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={compare}
                    onClick={() => setCompare(!compare)}
                  >
                    {compare ? gt`Show imported text` : gt`Compare with current draft`}
                  </Button>
                )}
              </div>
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
              ) : compare ? (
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
              {unchanged && (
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
        <Button
          disabled={saving || choose || empty || tooLarge || unchanged}
          onClick={() => void commit()}
        >
          {draft.body.trim() ? gt`Replace draft text` : gt`Import text`}
        </Button>
      </DialogFooter>
    </>
  );
}

export function ManuscriptImport({ scope, project, draft, apply }: Props) {
  const gt = useGT();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saving, setSaving] = useState(false);
  const close = () => setPreview(null);
  return (
    <>
      <FileButton
        accept=".docx,.pdf,.md,.txt"
        label={gt`Import manuscript`}
        choose={([file]) => {
          if (file)
            setPreview({ name: file.name, draft, result: read(scope, file).catch(() => null) });
        }}
      >
        <T>Import Word, PDF or text</T>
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
