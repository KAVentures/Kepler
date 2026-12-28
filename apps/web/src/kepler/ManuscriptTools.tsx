import {
  type CitationStyle,
  citationStyles,
  type ManuscriptLook,
} from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { DownloadIcon, EllipsisIcon, LayoutTemplateIcon } from "lucide-react";
import { useState } from "react";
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
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { LibraryPicker } from "./LibraryPicker";
import { ManuscriptImport } from "./ManuscriptImport";
import { styleOf } from "./manuscriptFile";
import type { ManuscriptSession } from "./manuscriptSession";
import type { Draft } from "./manuscriptWorkflow";
import { MatchPaper } from "./MatchPaper";
import { downloadBlob } from "./referenceExchange";
import { shelfFile } from "./studyData";
import { useStudyFile } from "./studyFiles";
import { fileName } from "./versions";
import { VersionsPanel } from "./VersionsPanel";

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
  edit,
  close,
}: {
  project: EnvironmentProject;
  draft: Draft;
  pages: boolean;
  edit: (patch: Partial<Draft>) => void;
  close: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Import and earlier versions</T>
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-4 text-sm">
            <ManuscriptImport project={project} draft={draft} apply={edit} />
            <VersionsPanel
              project={project}
              draft={draft}
              reviewed={undefined}
              replace={edit}
              pages={pages}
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
  draft,
  session,
  edit,
  ask,
  tell,
}: {
  project: EnvironmentProject;
  draft: Draft;
  session: ManuscriptSession;
  edit: (patch: Partial<Draft>) => void;
  ask: (text: string) => void;
  tell: (notice: string) => void;
}) {
  const gt = useGT();
  const shelf = useStudyFile(project, shelfFile);
  const [open, setOpen] = useState<"files" | "match">();
  const style = styleOf(draft);
  const looks = [
    [gt`Double spaced, for submitting`, submission],
    [gt`Two columns, like a journal`, journal],
    [gt`Report`, report],
  ] as const;
  const arrange = (look: Partial<ManuscriptLook>) =>
    void session.arrange(look).then((done) => {
      if (!done) tell(gt`The layout could not be changed. Nothing was replaced.`);
    });
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3">
      <div className="w-36">
        <LibraryPicker
          label={gt`Cite a source`}
          sources={shelf.value.items}
          attach={(source) =>
            void session.insertCitation(source).then((done) => {
              tell(
                done
                  ? ""
                  : gt`Click in the text where the citation belongs, then choose the source again.`,
              );
            })
          }
        />
      </div>
      <Select<CitationStyle>
        value={style}
        onValueChange={(next) => {
          if (next && next !== style) void session.cite(next);
        }}
      >
        <SelectTrigger aria-label={gt`Citation style`} className="w-32" size="sm">
          <SelectValue>{citationStyles[style]}</SelectValue>
        </SelectTrigger>
        <SelectPopup>
          {Object.entries(citationStyles).map(([key, name]) => (
            <SelectItem key={key} value={key} label={name}>
              {name}
            </SelectItem>
          ))}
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
          <MenuItem
            onClick={() =>
              void session.download().then((bytes) => {
                if (!bytes) return tell(gt`The Word file could not be made. Try again.`);
                downloadBlob(
                  (fileName(draft.title) || "Manuscript") + ".docx",
                  new Blob([new Uint8Array(bytes)], {
                    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                  }),
                );
              })
            }
          >
            <T>Word file</T>
          </MenuItem>
          <MenuItem onClick={() => session.print()}>
            <T>PDF or print</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
      <Button
        size="icon-sm"
        variant="ghost-muted"
        aria-label={gt`Import and earlier versions`}
        onClick={() => void session.flush().then(() => setOpen("files"))}
      >
        <EllipsisIcon />
      </Button>
      {open === "files" && (
        <FilesDialog
          pages
          project={project}
          draft={draft}
          edit={edit}
          close={() => setOpen(undefined)}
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
