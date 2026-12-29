import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { T, useGT } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import type { ManuscriptSession } from "./manuscriptSession";
import { useTime } from "./StudyStatus";
import { type Version, versionsFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

export type OldPages = { version: Version; bytes: Uint8Array };

/** Steps back and forth through the kept copies of a manuscript. Nothing changes by looking. */
export function EarlierVersions({
  project,
  session,
  shown,
  show,
  tell,
}: {
  project: EnvironmentProject;
  session: ManuscriptSession;
  /** The version on screen. Null for the current pages. */
  shown: OldPages | null;
  show: (pages: OldPages | null) => void;
  tell: (notice: string) => void;
}) {
  const gt = useGT();
  const time = useTime();
  const { value } = useStudyFile(project, versionsFile);
  const [busy, setBusy] = useState(false);
  // The newest copy can be the pages as they are now, and going back to that shows nothing new.
  const versions = value.items.filter(
    ({ file, revision, number }) =>
      number === shown?.version.number ||
      (file.endsWith(".docx") && (!revision || revision !== value.main?.revision)),
  );
  const at = shown ? versions.findIndex(({ number }) => number === shown.version.number) : -1;
  if (!versions.length) return null;
  const go = async (to: number) => {
    const version = versions[to];
    if (!version) return show(null);
    setBusy(true);
    tell("");
    await session.flush();
    const bytes = await session.version(version).catch(() => null);
    setBusy(false);
    if (bytes) show({ version, bytes });
    else tell(gt`The file of that version could not be opened.`);
  };
  const use = async (version: Version) => {
    setBusy(true);
    const done = await session.goBackTo(version).catch(() => false);
    setBusy(false);
    if (!done) return tell(gt`That did not work. Nothing was replaced.`);
    show(null);
    tell(gt`This version is your manuscript now. The one you had is kept too.`);
  };
  return (
    <div
      role="group"
      aria-label={gt`Earlier versions`}
      className={shown ? "flex flex-1 flex-wrap items-center gap-1.5" : "flex items-center"}
    >
      <SharedTooltipTrigger
        label={gt`Look at the version before this. Your manuscript stays as it is.`}
        render={
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Go to the version before this`}
            disabled={busy || at >= versions.length - 1}
            onClick={() => void go(at + 1)}
          />
        }
      >
        <ChevronLeftIcon />
      </SharedTooltipTrigger>
      <span role="status" className="min-w-0 truncate">
        {shown ? (
          <>
            {shown.version.name || gt`Earlier version`} · {time(shown.version.at)}
          </>
        ) : (
          <T>Current version</T>
        )}
      </span>
      <SharedTooltipTrigger
        label={gt`Look at the version after this. Your manuscript stays as it is.`}
        render={
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Go to the version after this`}
            disabled={busy || !shown}
            onClick={() => void go(at - 1)}
          />
        }
      >
        <ChevronRightIcon />
      </SharedTooltipTrigger>
      {shown && (
        <span className="ms-auto flex gap-1.5">
          <Button size="sm" disabled={busy} onClick={() => void use(shown.version)}>
            <T>Use this version</T>
          </Button>
          <Button size="sm" variant="outline" onClick={() => show(null)}>
            <T>Back to current</T>
          </Button>
        </span>
      )}
      {shown && (
        <p className="basis-full text-xs text-muted-foreground">
          <T>
            You are only looking. Press “Use this version” to bring it back. Your current version is
            kept too.
          </T>
        </p>
      )}
    </div>
  );
}
