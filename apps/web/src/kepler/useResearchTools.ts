import * as Schema from "effect/Schema";
import { readLocalStorageValue, useLocalStorage } from "../hooks/useLocalStorage";

const t3Workspace = "kepler.t3Workspace";
export function useT3Workspace() {
  return useLocalStorage(t3Workspace, false, Schema.Boolean);
}
export const isT3Workspace = () => readLocalStorageValue(t3Workspace, false, Schema.Boolean);

export function useDeveloperTools() {
  const [t3] = useT3Workspace();
  const [enabled, setEnabled] = useLocalStorage("kepler.developerTools", false, Schema.Boolean);
  return [t3 || enabled, setEnabled] as const;
}
