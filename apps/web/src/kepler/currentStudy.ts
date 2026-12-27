import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { useLocalStorage, writeLocalStorageValue } from "../hooks/useLocalStorage";

const key = (environmentId: string | null) => "kepler:project:" + environmentId;

export const useCurrentStudy = (environmentId: string | null) =>
  useLocalStorage(key(environmentId), "", Schema.String);

export const openStudy = ({ environmentId, projectId }: ScopedProjectRef) =>
  writeLocalStorageValue(key(environmentId), projectId, "", Schema.String);
