import { citationStyles } from "@t3tools/client-runtime/research-room";
import type { ManuscriptLook } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { useState } from "react";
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
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { lookOfPaper } from "./paperLook";
import { readPaper } from "./researchPapers";
import { FileButton } from "./StudyStatus";
import { maxFileBytes, studyFolderName, writeStudyFile } from "./studyFiles";
import { fileName } from "./versions";

export function useLookSummary() {
  const gt = useGT();
  return (look: Partial<ManuscriptLook>) =>
    [
      look.font &&
        [look.font, look.size && gt`${{ size: look.size }} points`].filter(Boolean).join(", "),
      !look.font && look.size && gt`${{ size: look.size }} points`,
      look.lineSpacing && gt`line spacing ${{ spacing: look.lineSpacing }}`,
      look.columns && (look.columns === 2 ? gt`two columns` : gt`one column`),
      look.citations &&
        (typeof look.citations === "object"
          ? gt`citations: ${{ style: look.citations.name }}`
          : gt`citations: ${{ style: citationStyles[look.citations] }}`),
      look.margin && gt`${{ margin: look.margin }} cm margins`,
      look.justified !== undefined &&
        (look.justified ? gt`even right edge` : gt`uneven right edge`),
    ]
      .filter(Boolean)
      .join(" · ");
}

type Example = { name: string; look: Partial<ManuscriptLook> | null; text: string };

async function readExample(file: File): Promise<Example> {
  const text = (await readPaper(file)).join("\n\n").trim();
  const look = await lookOfPaper(file).catch(() => null);
  if (!text && !look) throw new Error("Nothing to read");
  return { name: file.name.replace(/\.pdf$/iu, ""), look, text };
}

/** Takes a paper the researcher likes as the model for how theirs looks and reads. */
export function MatchPaper({
  project,
  close,
  arrange,
  ask,
}: {
  project: EnvironmentProject;
  close: () => void;
  arrange: (look: Partial<ManuscriptLook>) => Promise<boolean>;
  ask: (text: string) => void;
}) {
  const gt = useGT();
  const summary = useLookSummary();
  const [link, setLink] = useState("");
  const [example, setExample] = useState<Example>();
  const [copyLook, setCopyLook] = useState(true);
  const [copyWriting, setCopyWriting] = useState(true);
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const address = link.trim();
  const look = example?.look;

  async function read(file: File) {
    setBusy(true);
    setNotice("");
    try {
      const found = await readExample(file);
      const { text } = found;
      setExample(found);
      if (!text)
        setNotice(gt`This PDF is a scan without text, so only its look can be copied from it.`);
      setCopyWriting(text !== "");
    } catch {
      setNotice(gt`This PDF could not be read. Try another copy of it, or enter its link.`);
    }
    setBusy(false);
  }
  async function apply() {
    setBusy(true);
    setNotice("");
    if (example && copyLook && look && !(await arrange(look).catch(() => false))) {
      setNotice(gt`The layout could not be changed. Nothing was replaced.`);
      return setBusy(false);
    }
    const wishes = [
      !look && copyLook && gt`Look: fonts, sizes, spacing, columns, headings and citation style.`,
      copyWriting &&
        gt`Writing: the order and names of the sections, how long the parts are, the tone and how sentences are built. Never copy its sentences, results or references.`,
      wish.trim() && gt`In my own words, and most important: ${{ wish: wish.trim() }}`,
    ].filter(Boolean);
    const done = gt`Suggest each change to my manuscript so that I can keep or discard it.`;
    if (example?.text && (copyWriting || wish.trim())) {
      const path = `${studyFolderName}/Examples/${fileName(example.name) || "Paper"}.txt`;
      const bytes = new TextEncoder().encode(example.text).slice(0, maxFileBytes);
      const saved = await writeStudyFile(project, path, new TextDecoder().decode(bytes), null);
      if (saved !== "saved") {
        setNotice(gt`The text of this paper could not be saved in your study folder.`);
        return setBusy(false);
      }
      ask(
        [
          gt`Make my manuscript follow the example of a paper I like. Its text is in ${{ path: project.workspaceRoot + "/" + path }}. Follow this:`,
          ...wishes.map((wish) => "- " + wish),
          done,
        ].join("\n"),
      );
    } else if (!example)
      ask(
        [
          address
            ? gt`Make my manuscript follow the example of this paper: ${{ link: address }}. Open it first. If you cannot open it, tell me and stop. Follow this:`
            : gt`Change how my manuscript looks and reads. Follow this:`,
          ...(address ? wishes : wishes.slice(-1)).map((wish) => "- " + wish),
          done,
        ].join("\n"),
      );
    close();
  }
  const wanted = copyWriting || wish.trim() !== "";
  const something = example
    ? (copyLook && Boolean(look)) || (wanted && example.text !== "")
    : address
      ? copyLook || wanted
      : wish.trim() !== "";
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Match a paper you like</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Give a PDF or a link, or describe the look and writing you want. Your content stays
              yours.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <fieldset disabled={busy} className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <FileButton
                accept=".pdf"
                label={gt`Choose a PDF`}
                choose={([file]) => file && void read(file)}
              >
                {example ? gt`Choose another PDF` : gt`Choose a PDF`}
              </FileButton>
              {example && <span className="min-w-0 truncate">{example.name}</span>}
            </div>
            {!example && (
              <Input
                aria-label={gt`Or paste its link or DOI`}
                maxLength={1000}
                placeholder={gt`Or paste its link or DOI`}
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
            )}
            <label className="flex items-start gap-2">
              <Checkbox
                checked={copyLook}
                disabled={example !== undefined && !look}
                onCheckedChange={setCopyLook}
              />
              <span>
                <T>Look: fonts, spacing, columns and margins</T>
                {look && <span className="block text-muted-foreground">{summary(look)}</span>}
              </span>
            </label>
            <label className="flex items-start gap-2">
              <Checkbox
                checked={copyWriting}
                disabled={example !== undefined && !example.text}
                onCheckedChange={setCopyWriting}
              />
              <span>
                <T>Writing: sections, length, tone and style</T>
                <span className="block text-muted-foreground">
                  <T>
                    The AI of this chat reads the paper and suggests changes you can keep or
                    discard.
                  </T>
                </span>
              </span>
            </label>
            <Textarea
              aria-label={gt`What should match, in your own words`}
              placeholder={gt`Anything special? For example: a short abstract with headings, and tables like in Nature`}
              value={wish}
              onChange={(event) => setWish(event.target.value)}
            />
            {notice && <p role="status">{notice}</p>}
          </fieldset>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            <T>Cancel</T>
          </Button>
          <Button disabled={busy || !something} onClick={() => void apply()}>
            <T>Match</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
