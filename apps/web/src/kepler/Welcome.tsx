import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { T, useGT } from "gt-react";
import { FolderOpenIcon, OrbitIcon, MessageCircleIcon } from "lucide-react";
import { openCommandPalette } from "../commandPaletteBus";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrimaryEnvironmentId } from "../state/environments";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { SidebarInset } from "../components/ui/sidebar";
import { Button } from "../components/ui/button";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { NoProjectsHero } from "../components/NoProjectsHero";

export function Welcome() {
  const gt = useGT();
  const primary = usePrimaryEnvironmentId();
  const { scratchEnvironmentId, openScratchProject } = useScratchProject();
  const [waiting, setWaiting] = useState(false);
  if (!primary) return <NoProjectsHero />;
  async function start() {
    setWaiting(true);
    // The home page opens a chat in the new study by itself.
    await openScratchProject(primary!).finally(() => setWaiting(false));
  }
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
            Ask your AIs, keep your sources and write your paper in one place. You can start on the
            paper before connecting an AI account.
          </T>
        </p>
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          {scratchEnvironmentId(primary) === primary && (
            <Button className="flex" disabled={waiting} onClick={() => void start()}>
              <MessageCircleIcon />
              <T>Start a chat</T>
            </Button>
          )}
          <Button
            variant="outline"
            className="flex"
            onClick={() => openCommandPalette({ open: "add-project" })}
          >
            <FolderOpenIcon />
            <T>Choose a study folder</T>
          </Button>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <T>
              A dedicated folder helps keep unrelated files private. AI assistants may be able to
              read files inside it.
            </T>
          </p>
        </div>
        <Link className="text-sm underline underline-offset-4" to="/welcome">
          <T>Connect an AI account</T>
        </Link>
      </section>
    </SidebarInset>
  );
}
