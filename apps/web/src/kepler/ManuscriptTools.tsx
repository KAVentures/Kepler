import {
  citationStyles,
  isCitationStyle,
  type ManuscriptLook,
} from "@t3tools/client-runtime/research-room";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { DownloadIcon, FolderOpenIcon, LayoutTemplateIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { ManuscriptMenus } from "./ManuscriptMenus";
import { ManuscriptImport } from "./ManuscriptImport";
import { AskForCitations } from "./AskForCitations";
import { setTogetherMode } from "./chatMaterial";
import { AskForFormat } from "./AskForFormat";
import type { ManuscriptFormat } from "./manuscriptFormats";
import { mainPath, styleOf } from "./manuscriptFile";
import type { ManuscriptSession } from "./manuscriptSession";
import type { Draft } from "./manuscriptWorkflow";
import { MatchPaper } from "./MatchPaper";
import { draftFile, shelfFile } from "./studyData";
import { studyFile, useStudyFile } from "./studyFiles";
import { VersionsPanel } from "./VersionsPanel";

// Loaded when needed. The React Compiler skips components that import inside themselves.
const loadFormats = () => import("./manuscriptFormats");

const submission: ManuscriptLook = {
  font: "Times New Roman",
  size: 12,
  lineSpacing: 2,
  paragraphGap: 0,
  margin: 2.54,
  columns: 1,
  justified: false,
  paper: "a4",
};
const journal: ManuscriptLook = {
  ...submission,
  size: 10,
  lineSpacing: 1,
  paragraphGap: 4,
  margin: 1.9,
  columns: 2,
  justified: true,
};
const report: ManuscriptLook = {
  ...submission,
  font: "Calibri",
  size: 11,
  lineSpacing: 1.15,
  paragraphGap: 8,
};

/** Imports, versions and nothing that is needed while writing. */
export function FilesDialog({
  project,
  draft,
  pages,
  session,
  edit,
  close,
}: {
  project: EnvironmentProject;
  draft: Draft;
  pages: boolean;
  session: ManuscriptSession;
  edit: (patch: Partial<Draft>) => void;
  close: () => void;
}) {
  const gt = useGT();
  const [notice, setNotice] = useState("");
  const [opening, setOpening] = useState(false);
  const openWord = async (file: File) => {
    setOpening(true);
    setNotice(gt`Opening ${{ file: file.name }}…`);
    const outcome = await session.openWord(file).catch(() => "damaged" as const);
    setOpening(false);
    if (outcome === "opened") return close();
    setNotice(
      outcome === "smaller"
        ? gt`Opened. Its pictures were too large to save here, so they were made smaller. Your own file has not changed.`
        : outcome === "large"
          ? gt`This file is over 8 MB even with smaller pictures. Nothing was replaced.`
          : outcome === "damaged"
            ? gt`This Word file could not be read. Open it in Word, save it again and retry. Nothing was replaced.`
            : gt`That did not work. Nothing was replaced. If the file is open in Word, close it and try again.`,
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Open a file or an earlier version</T>
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-4 text-sm">
            <fieldset disabled={opening} className="min-w-0 space-y-2">
              <ManuscriptImport
                project={project}
                draft={draft}
                apply={edit}
                openWord={(file) => void openWord(file)}
              />
              <p className="text-xs text-muted-foreground">
                <T>
                  A Word file opens with its figures, tables, comments and tracked changes. What you
                  have now is kept as a version.
                </T>
              </p>
              {notice && <p role="status">{notice}</p>}
            </fieldset>
            <VersionsPanel
              project={project}
              draft={draft}
              reviewed={undefined}
              replace={edit}
              pages={pages}
              open={session.goBackTo}
            />
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/** What a word processor does not have: sources, citation styles, layouts for papers and versions. */
export function ManuscriptTools({
  project,
  threadRef,
  author,
  draft,
  session,
  edit,
  ask,
  tell,
  versions,
}: {
  project: EnvironmentProject;
  threadRef: ScopedThreadRef;
  author: string;
  draft: Draft;
  session: ManuscriptSession;
  edit: (patch: Partial<Draft>) => void;
  ask: (text: string) => void;
  tell: (notice: string) => void;
  versions: ReactNode;
}) {
  const gt = useGT();
  const shelf = useStudyFile(project, shelfFile);
  const [open, setOpen] = useState<"files" | "match" | "format" | "citations">();
  const style = styleOf(draft);
  const own = typeof style === "object" ? style : draft.ownCitations;
  const looks = [
    [gt`Double spaced, for submitting`, submission],
    [gt`Two columns, like a journal`, journal],
    [gt`Report`, report],
  ] as const;
  const arrange = (look: Partial<ManuscriptLook>) =>
    void session.arrange(look).then((done) => {
      if (!done) tell(gt`The layout could not be changed. Nothing was replaced.`);
    });
  const save = (format: ManuscriptFormat) => {
    const failed = gt`The file could not be made. Try again.`;
    tell("");
    void Promise.all([loadFormats(), session.download()])
      .then(async ([{ downloadManuscript }, word]) => {
        if (!word) return tell(failed);
        const { value } = studyFile(project, draftFile).getSnapshot();
        await downloadManuscript(format, word, value, shelf.value.items);
      })
      .catch(() => tell(failed));
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3">
      <ManuscriptMenus
        threadRef={threadRef}
        projectId={project.id}
        author={author}
        sources={shelf.value.items}
        cite={(source) =>
          void session.insertCitation(source).then((done) => {
            tell(
              done
                ? ""
                : gt`Click in the text where the citation belongs, then choose the source again.`,
            );
          })
        }
        ask={ask}
      />
      <Select
        value={typeof style === "object" ? "own" : style}
        onValueChange={(next) => {
          if (next === "other") setOpen("citations");
          else if (next === "own") void session.cite(own);
          else if (isCitationStyle(next)) void session.cite(next);
        }}
      >
        <SelectTrigger aria-label={gt`Citation style`} className="w-32" size="sm">
          <SelectValue>
            {typeof style === "object" ? style.name : citationStyles[style]}
          </SelectValue>
        </SelectTrigger>
        <SelectPopup>
          {Object.entries(citationStyles).map(([key, name]) => (
            <SelectItem key={key} value={key} label={name}>
              {name}
            </SelectItem>
          ))}
          {own && (
            <SelectItem value="own" label={own.name}>
              {own.name}
            </SelectItem>
          )}
          <SelectSeparator />
          <SelectItem value="other" label={gt`Other…`}>
            <T>Other…</T>
          </SelectItem>
        </SelectPopup>
      </Select>
      <Menu>
        <MenuTrigger render={<Button size="sm" variant="outline" />}>
          <LayoutTemplateIcon />
          <T>Layout</T>
        </MenuTrigger>
        <MenuPopup>
          {looks.map(([name, look]) => (
            <MenuItem key={name} onClick={() => arrange(look)}>
              {name}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem onClick={() => setOpen("match")}>
            <T>Match a paper you like…</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
      <Menu>
        <MenuTrigger render={<Button size="sm" variant="outline" />}>
          <DownloadIcon />
          <T>Export</T>
        </MenuTrigger>
        <MenuPopup>
          <MenuItem onClick={() => save("word")}>
            <T>Word file</T>
          </MenuItem>
          <MenuItem onClick={() => session.print()}>
            <T>PDF or print</T>
          </MenuItem>
          <MenuItem onClick={() => save("latex")}>
            <T>LaTeX, also for Overleaf</T>
          </MenuItem>
          <MenuItem onClick={() => save("markdown")}>
            <T>Markdown</T>
          </MenuItem>
          <MenuItem onClick={() => save("html")}>
            <T>Web page</T>
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={() => setOpen("format")}>
            <T>Ask AI for another format…</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void session.flush().then(() => setOpen("files"))}
      >
        <FolderOpenIcon />
        <T>Open</T>
      </Button>
      {versions}
      {open === "files" && (
        <FilesDialog
          pages
          session={session}
          project={project}
          draft={draft}
          edit={edit}
          close={() => setOpen(undefined)}
        />
      )}
      {open === "format" && (
        <AskForFormat
          manuscript={project.workspaceRoot + "/" + mainPath}
          project={project}
          close={() => setOpen(undefined)}
          ask={(text) => void session.cite().then(() => ask(text))}
        />
      )}
      {open === "citations" && (
        <AskForCitations
          close={() => setOpen(undefined)}
          ask={(text) => {
            setTogetherMode(threadRef.threadId, undefined);
            ask(text);
          }}
        />
      )}
      {open === "match" && (
        <MatchPaper
          project={project}
          close={() => setOpen(undefined)}
          arrange={session.arrange}
          ask={(text) => void session.flush().then(() => ask(text))}
        />
      )}
    </div>
  );
}
