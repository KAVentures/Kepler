import * as Schema from "effect/Schema";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { RoomFile } from "./roomFiles";

export const Composer = Schema.Struct({
  area: Schema.Literals(["chat", "sources", "studio", "screening"]),
  phase: Schema.Literals(["group", "ask", "verify", "critique", "synthesis"]),
  question: Schema.String,
  picks: Schema.NullOr(Schema.Array(Schema.String)),
  included: Schema.Array(Schema.String),
  files: Schema.optionalKey(Schema.Array(RoomFile)),
});
export const emptyComposer: typeof Composer.Type = {
  area: "chat",
  phase: "group",
  question: "",
  picks: null,
  included: [],
};
type Study = Pick<EnvironmentProject, "environmentId" | "id">;
export const composerKey = (study: Study) =>
  "kepler:composer:" + study.environmentId + ":" + study.id;
