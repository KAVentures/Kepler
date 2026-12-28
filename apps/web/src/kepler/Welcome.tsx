import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { T, useGT } from "gt-react";
import { FolderOpenIcon, OrbitIcon, ArrowRightIcon } from "lucide-react";
import { openCommandPalette } from "../commandPaletteBus";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrimaryEnvironmentId } from "../state/environments";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { SidebarInset } from "../components/ui/sidebar";
import type { Area } from "./ResearchNavigation";
import { openArea } from "./roomComposer";
import { Button } from "../components/ui/button";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { NoProjectsHero } from "../components/NoProjectsHero";

export function Welcome() {
  const gt = useGT();
  const primary = usePrimaryEnvironmentId();
  const { scratchEnvironmentId, openScratchProject } = useScratchProject();
  const [waiting, setWaiting] = useState(false);
  if (!primary) return <NoProjectsHero />;
  const goals = [
    { area: "chat", title: gt`A question`, hint: gt`Ask one or more AI assistants` },
    { area: "sources", title: gt`Papers`, hint: gt`Search, import or open PDFs. No AI needed.` },
    {
      area: "studio",
      title: gt`Data or a draft`,
      hint: gt`Write, check citations and prepare a review. No AI needed.`,
    },
  ] as const;
  async function start(area: Area) {
    setWaiting(true);
    const study = await openScratchProject(primary!).finally(() => setWaiting(false));
    if (study) openArea(study, area);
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
          <T>Start your first study</T>
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          <T>
            Keep papers, questions and reviews together. You can organize sources and draft a paper
            before connecting an AI account.
          </T>
        </p>
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          {scratchEnvironmentId(primary) === primary && (
            <fieldset disabled={waiting} className="space-y-2">
              <legend className="mb-2 font-medium">
                <T>What are you starting with?</T>
              </legend>
              {goals.map(({ area, title, hint }) => (
                <button
                  key={area}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left hover:bg-muted disabled:opacity-60"
                  onClick={() => void start(area)}
                >
                  <span>
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="block text-xs text-muted-foreground">{hint}</span>
                  </span>
                  <ArrowRightIcon className="size-4 shrink-0" />
                </button>
              ))}
            </fieldset>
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
