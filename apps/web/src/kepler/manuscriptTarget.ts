import { scopedThreadKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { ownDraft } from "@t3tools/client-runtime/research-room";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../hooks/useLocalStorage";
import type { StudyFolder } from "./studyFiles";
import { readProject, readThreadShell, useProjects } from "../state/entities";

const key = (thread: ScopedThreadRef) => "kepler:manuscript:" + scopedThreadKey(thread);

/** Which project's manuscript goes with a chat. Its own one, until the researcher picks another. */
export function useManuscriptProject(thread: ScopedThreadRef, own: EnvironmentProject | null) {
  const [chosen] = useLocalStorage(key(thread), "", Schema.String);
  const projects = useProjects().filter((p) => p.environmentId === thread.environmentId);
  return { project: projects.find(({ id }) => id === chosen) ?? own, projects };
}
export const setManuscriptProject = (thread: ScopedThreadRef, projectId: string) =>
  writeLocalStorageValue(key(thread), projectId, "", Schema.String);

/** Where an AI finds the draft. A chat can run in a copy of the project folder, so it is absolute. */
export function draftProject(thread: ScopedThreadRef) {
  const chosen = readLocalStorageValue(key(thread), "", Schema.String);
  const id = chosen || readThreadShell(thread)?.projectId;
  return id
    ? readProject(scopeProjectRef(thread.environmentId, id as EnvironmentProject["id"]))
    : null;
}
/** Where the files are that the AI of a chat names, its own copy of the project first. */
export function chatFolders(thread: ScopedThreadRef): StudyFolder[] {
  const shell = readThreadShell(thread);
  const { environmentId } = thread;
  const own = shell && readProject(scopeProjectRef(environmentId, shell.projectId));
  return [shell?.worktreePath, own?.workspaceRoot, draftProject(thread)?.workspaceRoot].flatMap(
    (workspaceRoot, i, all) =>
      workspaceRoot && all.indexOf(workspaceRoot) === i ? [{ environmentId, workspaceRoot }] : [],
  );
}
export function draftPath(thread: ScopedThreadRef) {
  const project = draftProject(thread);
  return project ? project.workspaceRoot.replace(/[\\/]+$/u, "") + "/" + ownDraft : ownDraft;
}
