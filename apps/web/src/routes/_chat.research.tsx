import { createFileRoute } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { ResearchRoom } from "../kepler/ResearchRoom";
import { workspaceAreaProps } from "../lib/workspaceFocus";

/** Holds the research tools that do not have a place beside a chat yet. */
function ResearchRouteView() {
  const gt = useGT();
  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, gt`Research tools`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ResearchRoom />
      </div>
    </SidebarInset>
  );
}

export const Route = createFileRoute("/_chat/research")({ component: ResearchRouteView });
