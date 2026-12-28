import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { useEffect } from "react";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useLocalStorage, writeLocalStorageValue } from "../hooks/useLocalStorage";

const key = (environmentId: string | null) => "kepler:project:" + environmentId;

export const useCurrentStudy = (environmentId: string | null) =>
  useLocalStorage(key(environmentId), "", Schema.String);

const openStudy = ({ environmentId, projectId }: ScopedProjectRef) =>
  writeLocalStorageValue(key(environmentId), projectId, "", Schema.String);

/** Opening a chat also selects its study for new chats and the research tools. */
export function useStudyFollowsChat() {
  const { activeThread, activeDraftThread } = useHandleNewThread();
  const { environmentId, projectId } = activeThread ?? activeDraftThread ?? {};
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the open chat comes from the URL, which links, history and shortcuts all change
  useEffect(() => {
    if (environmentId && projectId) openStudy({ environmentId, projectId });
  }, [environmentId, projectId]);
}
