import { Link } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import { T, useGT } from "gt-react";
import { FolderOpenIcon, FolderPlusIcon, MessageCircleIcon, OrbitIcon } from "lucide-react";
import { openCommandPalette } from "../commandPaletteBus";
import { useNewProject } from "../hooks/useNewProject";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrimaryEnvironment } from "../state/environments";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { SidebarInset } from "../components/ui/sidebar";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { ExampleStudy } from "./ExampleStudy";
import { NoProjectsHero } from "../components/NoProjectsHero";

/** The first screen. A manuscript needs a project to be saved in, so it asks for one right away. */
export function Welcome() {
  const gt = useGT();
  const environment = usePrimaryEnvironment();
  const primary = environment?.environmentId;
  const root = environment?.serverConfig?.newProjectsRoot;
  const { scratchEnvironmentId, openScratchProject } = useScratchProject();
  const createProject = useNewProject();
  const [name, setName] = useState("");
  const [waiting, setWaiting] = useState(false);
  if (!primary) return <NoProjectsHero />;
  // The home page opens a chat in the new project by itself.
  const run = (start: Promise<unknown>) => {
    setWaiting(true);
    void start.finally(() => setWaiting(false));
  };
  const create = (event: SyntheticEvent) => {
    event.preventDefault();
    if (waiting || !name.trim()) return;
    run(
      createProject(
        { environmentId: primary, name: name.trim(), createRepository: false, publishTo: null },
        async () => {},
      ),
    );
  };
  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, gt`Home`)}
      role="main"
      className="h-dvh min-h-0 overflow-auto scrollbar-gutter-both"
    >
      <WorkspacePageHeader electron={isElectron} />
      <section className="m-auto w-full max-w-xl space-y-6 p-6">
        <div className="flex items-center gap-2 font-semibold text-primary">
          <OrbitIcon />
          <T>Kepler</T>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <T>What are you working on?</T>
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          <T>
            Start a project to work on a paper, explore a question or review data. You can edit a
            manuscript without an AI account.
          </T>
        </p>
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          {root && (
            <form className="flex flex-wrap gap-2" onSubmit={create}>
              <div className="min-w-48 flex-1">
                <Input
                  autoFocus
                  aria-label={gt`Project name`}
                  placeholder={gt`Project name, for example Sleep and memory`}
                  value={name}
                  disabled={waiting}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <Button type="submit" disabled={waiting || !name.trim()}>
                <FolderPlusIcon />
                <T>Start project</T>
              </Button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => openCommandPalette({ open: "add-project" })}>
              <FolderOpenIcon />
              <T>Use a folder I have</T>
            </Button>
            {scratchEnvironmentId(primary) === primary && (
              <Button
                variant="ghost"
                disabled={waiting}
                onClick={() => run(openScratchProject(primary))}
              >
                <MessageCircleIcon />
                <T>Just chat for now</T>
              </Button>
            )}
          </div>
          {root && (
            <p className="text-xs text-muted-foreground">
              <T>New projects are created in</T>{" "}
              <bdi className="block wrap-anywhere font-medium text-foreground">{root}</bdi>
            </p>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">
            <T>AI assistants may be able to read files inside the project folder.</T>
          </p>
        </div>
        <div className="space-y-1">
          <Link className="text-sm underline underline-offset-4" to="/welcome">
            <T>Connect an AI account</T>
          </Link>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <T>
              Choose Codex for ChatGPT or Claude Code for a paid Claude plan. One account is enough.
            </T>
          </p>
        </div>
        <ExampleStudy />
      </section>
    </SidebarInset>
  );
}
