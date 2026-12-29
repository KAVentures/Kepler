import { useAtomValue } from "@effect/atom-react";
import { roomChoices } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useVisibleThreadShells } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";
import { ResearchStudio } from "./ResearchStudio";
import { StudyStatus } from "./StudyStatus";
import { shelfFile } from "./studyData";
import { useStudyFile } from "./studyFiles";
import { useResearchLaunch } from "./useResearchLaunch";

/** Use the manuscript's own environment, including when a chat targets another study. */
export default function ChatReview({
  project,
  openSources,
  active,
}: {
  project: EnvironmentProject;
  active: boolean;
  openSources: (() => void) | undefined;
}) {
  const { environmentId, id } = project;
  const providers = useAtomValue(environmentServerConfigsAtom).get(environmentId)?.providers ?? [];
  const threads = useVisibleThreadShells().filter(
    (t) => t.environmentId === environmentId && t.projectId === id && !t.delegatedFrom,
  );
  const shelf = useStudyFile(project, shelfFile);
  const launch = useResearchLaunch(project);
  return (
    <div hidden={!active} className="min-h-0 flex-1 overflow-y-auto p-3 text-sm">
      <StudyStatus file={shelf.file} problem={shelf.problem} />
      <ResearchStudio
        active={active}
        embedded
        openSources={openSources}
        scope={"kepler:sources:v1:" + environmentId + ":" + id}
        project={project}
        sources={shelf.value.items}
        choices={roomChoices(providers)}
        threads={threads}
        launch={launch}
      />
    </div>
  );
}
