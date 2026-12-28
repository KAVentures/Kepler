import { Link } from "@tanstack/react-router";
import { T } from "gt-react";
import { MessageCircleIcon, OrbitIcon } from "lucide-react";
import { useT3Workspace } from "./useResearchTools";

export function WorkspaceSwitch({ onSelect }: { onSelect: () => void }) {
  const [t3, setT3] = useT3Workspace();
  const style =
    "flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary";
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
        <OrbitIcon size={16} />
        <T>Research room</T>
      </Link>
      <button
        type="button"
        className={style}
        aria-pressed={t3}
        onClick={() => {
          setT3(true);
          onSelect();
        }}
      >
        <MessageCircleIcon size={16} />
        <T>Chat</T>
      </button>
    </div>
  );
}
