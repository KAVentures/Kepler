import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { useEffect } from "react";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useViewsLinked } from "./useResearchTools";
import { useLocalStorage, writeLocalStorageValue } from "../hooks/useLocalStorage";

const key = (environmentId: string | null) => "kepler:project:" + environmentId;

export const useCurrentStudy = (environmentId: string | null) =>
  useLocalStorage(key(environmentId), "", Schema.String);

export const openStudy = ({ environmentId, projectId }: ScopedProjectRef) =>
  writeLocalStorageValue(key(environmentId), projectId, "", Schema.String);

/** While the views are linked, opening a chat also selects its study. */
export function useStudyFollowsChat() {
  const [linked] = useViewsLinked();
  const { activeThread, activeDraftThread } = useHandleNewThread();
  const { environmentId, projectId } = activeThread ?? activeDraftThread ?? {};
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the open chat comes from the URL, which links, history and shortcuts all change
  useEffect(() => {
    if (linked && environmentId && projectId) openStudy({ environmentId, projectId });
  }, [linked, environmentId, projectId]);
}
