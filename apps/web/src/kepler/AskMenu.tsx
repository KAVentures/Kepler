import { type TogetherMode, togetherModes } from "@t3tools/client-runtime/research-room";
import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../components/ui/collapsible";
import type { useResearchTasks } from "./researchTasks";
import { useModeNames } from "./useModeNames";

/** What each way of answering does. `name` is the AI of the chat. */
export function useModeHints(name: string) {
  const gt = useGT();
  return {
    chat: gt`${{ name }} answers on its own.`,
    compare: gt`Each AI answers on its own. You see the answers next to each other.`,
    discuss: gt`Each AI answers, reads what the others said and answers again.`,
    review: gt`Other AIs look for problems in an answer or in your manuscript.`,
    synthesize: gt`Each AI answers on its own. ${{ name }} puts the answers together into one.`,
  };
}

function MenuRow({
  label,
  hint,
  pressed,
  onClick,
}: {
  label: string;
  hint: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start hover:bg-accent aria-pressed:bg-primary/10"
      onClick={onClick}
    >
      <span className="block font-medium">{label}</span>
      <span className="block text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}

function MenuGroup({
  label,
  hint,
  startOpen = false,
  children,
}: {
  label: string;
  hint: string;
  startOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen={startOpen}>
      <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-accent">
        <span className="flex-1">
          <span className="block font-medium">{label}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 group-data-panel-open:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="ms-3 space-y-1 border-s ps-2">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** Everything an AI can be asked to do, the same in a chat and beside the manuscript. */
export function AskMenu({
  name,
  several,
  mode,
  tasks,
  sources = false,
  choose,
  started,
}: {
  name: string;
  several: boolean;
  mode: TogetherMode | undefined;
  tasks: ReturnType<typeof useResearchTasks>;
  /** Off where the work on sources has a menu of its own. */
  sources?: boolean;
  choose: (mode: TogetherMode | undefined) => void;
  started: () => void;
}) {
  const gt = useGT();
  const names = useModeNames();
  const hints = useModeHints(name);
  const row = (task: { label: string; hint: string; start: () => void }) => (
    <MenuRow
      key={task.label}
      label={task.label}
      hint={task.hint}
      onClick={() => {
        started();
        task.start();
      }}
    />
  );
  return (
    <div className="space-y-1">
      <MenuRow
        label={names.chat}
        hint={hints.chat}
        pressed={!mode}
        onClick={() => choose(undefined)}
      />
      {several && (
        <MenuGroup
          label={gt`Ask several AIs`}
          hint={gt`Compare, discuss, review or put their answers together.`}
          startOpen={mode !== undefined}
        >
          {togetherModes.map((item) => (
            <MenuRow
              key={item}
              label={names[item]}
              hint={hints[item]}
              pressed={item === mode}
              onClick={() => choose(item)}
            />
          ))}
        </MenuGroup>
      )}
      <hr className="my-2" />
      {row(tasks.literature)}
      {row(tasks.review)}
      {sources && (
        <MenuGroup
          label={gt`Review my sources`}
          hint={gt`Find new ones, or check the ones you have.`}
        >
          {row(tasks.find)}
          {row(tasks.check)}
        </MenuGroup>
      )}
    </div>
  );
}
