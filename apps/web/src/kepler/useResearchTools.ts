import * as Schema from "effect/Schema";
import { useLocalStorage } from "../hooks/useLocalStorage";

export function useT3Workspace() {
  return useLocalStorage("kepler.t3Workspace", false, Schema.Boolean);
}
export function useDeveloperTools() {
  const [t3] = useT3Workspace();
  const [enabled, setEnabled] = useLocalStorage("kepler.developerTools", false, Schema.Boolean);
  return [t3 || enabled, setEnabled] as const;
}
