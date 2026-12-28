import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T } from "gt-react";
import { useState } from "react";
import { setChatSources, useChatMaterial } from "./chatMaterial";
import { SourceShelf } from "./SourceShelf";
import { StudyStatus } from "./StudyStatus";
import { shelfFile } from "./studyData";
import { useStudyFile } from "./studyFiles";

/** The study's sources beside a chat. Ticked ones go with the next message. */
export function SourcesPanel({
  project,
  threadRef,
}: {
  project: EnvironmentProject;
  threadRef: ScopedThreadRef;
}) {
  const shelf = useStudyFile(project, shelfFile);
  const chosen = useChatMaterial((state) => state.sources[threadRef.threadId]);
  const [notice, setNotice] = useState("");
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm">
      <StudyStatus file={shelf.file} problem={shelf.problem} />
      {shelf.status === "loading" ? (
        !shelf.problem && (
          <p role="status">
            <T>Opening your sources…</T>
          </p>
        )
      ) : (
        <>
          {notice && <p role="status">{notice}</p>}
          <SourceShelf
            visible
            study={project}
            shelfKey={"kepler:sources:v1:" + project.environmentId + ":" + project.id}
            shelf={shelf.value}
            change={(next) => void shelf.file.save(next, true)}
            included={(chosen ?? []).map(({ id }) => id)}
            setIncluded={(ids) =>
              setChatSources(
                threadRef.threadId,
                shelf.value.items.filter(({ id, text }) => text && ids.includes(id)),
              )
            }
            setNotice={setNotice}
          />
        </>
      )}
    </div>
  );
}
