import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { Link2Icon, Link2OffIcon, MessageCircleIcon, OrbitIcon } from "lucide-react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { useStudyFollowsChat } from "./currentStudy";
import { useT3Workspace, useViewsLinked } from "./useResearchTools";

export function WorkspaceSwitch({ onSelect }: { onSelect: () => void }) {
  const [t3, setT3] = useT3Workspace();
  const [linked, setLinked] = useViewsLinked();
  const gt = useGT();
  useStudyFollowsChat();
  const style =
    "flex items-center min-w-0 justify-center gap-1 rounded-md px-1.5 py-1.5 text-xs font-medium whitespace-nowrap hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary";
  return (
    <div className="flex items-center gap-1 rounded-lg border p-1">
      <Link
        to="/"
        className={
          style + " flex-1 data-[mode=research]:bg-primary/10 data-[mode=research]:text-primary"
        }
        onClick={() => {
          setT3(false);
          onSelect();
        }}
        data-mode={!t3 ? "research" : "code"}
      >
        <OrbitIcon size={16} className="shrink-0" />
        <span className="truncate">
          <T>Research room</T>
        </span>
      </Link>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className={style + " shrink-0"}
              aria-label={gt`Keep Research room and Chat linked`}
              aria-pressed={linked}
              onClick={() => setLinked(!linked)}
            />
          }
        >
          {linked ? <Link2Icon size={14} /> : <Link2OffIcon size={14} />}
        </TooltipTrigger>
        <TooltipPopup side="bottom" className="max-w-64">
          {linked
            ? gt`Linked: both views show the same study, and later chat replies appear in the shared discussion. Click to separate them.`
            : gt`Separate: each view keeps its own study. Click to link them.`}
        </TooltipPopup>
      </Tooltip>
      <button
        type="button"
        className={style + " shrink-0"}
        aria-pressed={t3}
        onClick={() => {
          setT3(true);
          onSelect();
        }}
      >
        <MessageCircleIcon size={16} className="shrink-0" />
        <T>Chat</T>
      </button>
    </div>
  );
}
