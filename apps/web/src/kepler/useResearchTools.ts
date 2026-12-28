import * as Schema from "effect/Schema";
import { useLocalStorage } from "../hooks/useLocalStorage";

/** Shows T3's Git, terminal, issue and pull request controls, which most studies do not need. */
export const useDeveloperTools = () =>
  useLocalStorage("kepler.developerTools", false, Schema.Boolean);
