import { Button } from "../components/ui/button";
import {
  type AskedModel,
  fewestModels,
  roomBilling,
  suggestModels,
  tightestWindow,
  type TogetherMode,
  togetherModes,
} from "@t3tools/client-runtime/research-room";
import { rankComposerModelMentions } from "@t3tools/client-runtime/composer-model-mentions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isReasoningSelect } from "@t3tools/client-runtime/model-traits";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { T, useGT } from "gt-react";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  MessageCircleIcon,
  BotIcon,
  UsersIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { ComposerControl } from "../components/chat/ComposerControl";
import { ModelMentionChip } from "../components/chat/ModelMentionChip";
import { getDisplayModelName } from "../components/chat/providerIconUtils";
import { Checkbox } from "../components/ui/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../components/ui/collapsible";
import { Input } from "../components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import type { AppModelOption } from "../modelSelection";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../providerInstances";
import { getProviderModelCapabilities } from "../providerModels";
import {
  getProviderOptionCurrentValue,
  selectableProviderOptionChoices,
} from "@t3tools/shared/model";
import { setAskedModels, setTogetherMode, useChatMaterial } from "./chatMaterial";
import { useResearchTasks, type WriteRequest } from "./researchTasks";
import { useModeNames } from "./useModeNames";

const MOST = 6;
const same = (a: AskedModel) => (b: AskedModel) =>
  a.instanceId === b.instanceId && a.model === b.model;

/** The levels a model can think at, and the one it uses when nobody chooses. */
function effortsOf({ models, driverKind }: ProviderInstanceEntry, model: string) {
  const control = getProviderModelCapabilities(models, model, driverKind).optionDescriptors?.find(
    isReasoningSelect,
  );
  const usual = getProviderOptionCurrentValue(control);
  const levels = control ? selectableProviderOptionChoices(control) : [];
  return control && levels.length > 1
    ? { id: control.id, name: control.label, levels, usual: String(usual ?? levels[0]!.id) }
    : null;
}

/** One of the AIs to ask, with its effort said outright, or it would think as hard as the one asking. */
function withEffort(
  { instanceId, model, entry }: AskedModel & { entry: ProviderInstanceEntry },
  mode?: TogetherMode,
): AskedModel {
  const efforts = effortsOf(entry, model);
  // Looking for mistakes gains most from thinking longer.
  const high = mode === "review" && efforts?.levels.some(({ id }) => id === "high");
  return {
    instanceId,
    model,
    ...(efforts && { effort: { id: efforts.id, value: high ? "high" : efforts.usual } }),
  };
}

const companies: Record<string, string> = {
  codex: "openai",
  claudeAgent: "anthropic",
  antigravity: "google",
  grok: "xai",
};
const companyOf = ({ driverKind }: ProviderInstanceEntry, { subProvider }: AppModelOption) =>
  subProvider?.toLowerCase() ?? companies[driverKind] ?? driverKind;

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

/** Who answers in this chat: its own AI, or several working together through it. */
export function AskSeveral({
  threadRef,
  write,
  entries,
  options,
  writer,
}: {
  threadRef: ScopedThreadRef;
  write: WriteRequest;
  entries: readonly ProviderInstanceEntry[];
  options: ReadonlyMap<ProviderInstanceId, readonly AppModelOption[]>;
  writer: AskedModel;
}) {
  const gt = useGT();
  const names = useModeNames();
  const { threadId } = threadRef;
  // The choices again, while a way of working together is already chosen.
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const stored = useChatMaterial((state) => state.models[threadId]);
  const open = useChatMaterial((state) => state.choosing === threadId);
  const mode = useChatMaterial((state) => state.modes[threadId]);
  const asked = stored ?? [];
  const all = entries.filter(isProviderInstancePickerReady).flatMap((entry) => {
    const models = (options.get(entry.instanceId) ?? []).filter(
      (option) => !option.isLegacy && !option.isUnavailable,
    );
    const usual = models.find((option) => option.isDefault) ?? models[0];
    return models.map((option) => ({
      instanceId: entry.instanceId,
      model: option.slug,
      entry,
      option,
      usual: option === usual,
    }));
  });
  const tasks = useResearchTasks(threadRef, write, all.length > 1);
  const picking = mode !== undefined && !menu;
  const nameOf = (chosen: AskedModel) => {
    const found = all.find(same(chosen));
    return found ? getDisplayModelName(found.option) : chosen.model;
  };
  // Some accounts offer hundreds of models, so the list starts with one for each account.
  const shown =
    query.trim().length > 1
      ? rankComposerModelMentions(all, query, ({ entry, option }) => ({
          name: option.name,
          slug: option.slug,
          ...(option.shortName ? { shortName: option.shortName } : {}),
          ...(option.subProvider ? { subProvider: option.subProvider } : {}),
          driverKind: entry.driverKind,
          providerDisplayName: entry.displayName,
        })).map(({ candidate }) => candidate)
      : all.filter((choice) => choice.usual || asked.some(same(choice)) || same(writer)(choice));
  const name = nameOf(writer);
  const hints = {
    chat: gt`${{ name }} answers on its own.`,
    compare: gt`Each AI answers on its own. You see the answers next to each other.`,
    discuss: gt`Each AI answers, reads what the others said and answers again.`,
    review: gt`Other AIs look for problems in an answer or in your manuscript.`,
    synthesize: gt`Each AI answers on its own. ${{ name }} puts the answers together into one.`,
  };
  const label = names[mode ?? "chat"];
  const suggested = mode
    ? suggestModels(
        mode,
        all.map((choice) => ({
          ...choice,
          company: companyOf(choice.entry, choice.option),
          billing: roomBilling(choice.entry.snapshot),
          remaining: tightestWindow(choice.entry.snapshot, choice.model)?.remaining ?? null,
        })),
        writer,
      )
    : [];
  const close = () => {
    setQuery("");
    setMenu(false);
    useChatMaterial.setState({ choosing: null });
    // Closing without a choice is no choice, so the next message goes to this chat alone.
    if (mode && !asked.length) setTogetherMode(threadId, undefined);
  };
  const row = (task: { label: string; hint: string; start: () => void }) => (
    <MenuRow
      key={task.label}
      label={task.label}
      hint={task.hint}
      onClick={() => {
        close();
        setMenu(false);
        task.start();
      }}
    />
  );
  const missing = mode ? fewestModels(mode) - asked.length : 0;
  const unavailable = asked.filter((model) => !all.some(same(model)));
  const on = mode !== undefined && missing <= 0 && !unavailable.length;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) useChatMaterial.setState({ choosing: threadId });
        else close();
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl aria-pressed={on}>
            {mode ? <UsersIcon /> : <MessageCircleIcon />}
            <span data-composer-control-label>
              {on
                ? gt`${{ mode: label }}, ${{ count: asked.length }} AIs`
                : mode
                  ? gt`Finish choosing AIs`
                  : label}
            </span>
            <ChevronDownIcon />
          </ComposerControl>
        }
      />
      <PopoverPopup align="start" side="top" width="md">
        <div className="space-y-3 text-sm">
          {!picking && (
            <div className="space-y-1">
              <MenuRow
                label={names.chat}
                hint={hints.chat}
                pressed={!mode}
                onClick={() => {
                  setTogetherMode(threadId, undefined);
                  close();
                }}
              />
              {all.length > 1 && (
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
                      onClick={() => {
                        setTogetherMode(threadId, item);
                        setMenu(false);
                      }}
                    />
                  ))}
                </MenuGroup>
              )}
              <hr className="my-2" />
              {row(tasks.literature)}
              {row(tasks.review)}
              <MenuGroup
                label={gt`Review my sources`}
                hint={gt`Find new ones, or check the ones you have.`}
              >
                {row(tasks.find)}
                {row(tasks.check)}
              </MenuGroup>
            </div>
          )}
          {picking && (
            <>
              <div className="flex items-start gap-1">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={gt`Back to all choices`}
                  onClick={() => setMenu(true)}
                >
                  <ChevronLeftIcon />
                </Button>
                <div>
                  <p className="font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{hints[mode]}</p>
                </div>
              </div>
              <div className="space-y-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!suggested.length}
                  onClick={() =>
                    setAskedModels(
                      threadId,
                      suggested.map((choice) => withEffort(choice, mode)),
                    )
                  }
                >
                  <BotIcon />
                  <T>Suggest models</T>
                </Button>
                <p className="text-xs text-muted-foreground">
                  <T>Picks AIs from different companies, first the ones your plans cover.</T>
                </p>
              </div>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={gt`Find another model`}
                aria-label={gt`Find another model`}
              />
              <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label={gt`AIs to ask`}>
                {shown.map((choice) => {
                  const { instanceId, model, entry, option } = choice;
                  const own = asked.find(same(choice));
                  const checked = own !== undefined;
                  const efforts = effortsOf(entry, model);
                  const effort = own?.effort?.value ?? efforts?.usual;
                  return (
                    <li key={instanceId + "/" + model} className="flex items-center gap-1">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 hover:bg-accent">
                        <Checkbox
                          checked={checked}
                          disabled={!checked && asked.length >= MOST}
                          onCheckedChange={() =>
                            setAskedModels(
                              threadId,
                              checked
                                ? asked.filter((other) => !same(choice)(other))
                                : [...asked, withEffort(choice)],
                            )
                          }
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {getDisplayModelName(option)}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {roomBilling(entry.snapshot) === "perUse"
                            ? gt`${{ name: option.subProvider ?? entry.displayName }}, billed per use`
                            : (option.subProvider ?? entry.displayName)}
                        </span>
                      </label>
                      {checked && efforts && effort && (
                        <Select
                          value={effort}
                          onValueChange={(value) => {
                            if (value)
                              setAskedModels(
                                threadId,
                                asked.map((other) =>
                                  same(choice)(other)
                                    ? { ...other, effort: { id: efforts.id, value } }
                                    : other,
                                ),
                              );
                          }}
                        >
                          <SelectTrigger
                            size="xs"
                            variant="ghost"
                            aria-label={gt`Effort of ${{ name: getDisplayModelName(option) }}`}
                          >
                            <SelectValue>
                              {efforts.levels.find(({ id }) => id === effort)?.label ?? effort}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectPopup align="end" alignItemWithTrigger={false}>
                            {efforts.levels.map((level) => (
                              <SelectItem key={level.id} value={level.id} label={level.label}>
                                {level.label}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      )}
                    </li>
                  );
                })}
                {shown.length === 0 && (
                  <li className="text-muted-foreground">{gt`No model matches that.`}</li>
                )}
              </ul>
              {unavailable.length > 0 && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    setAskedModels(
                      threadId,
                      asked.filter((model) => all.some(same(model))),
                    )
                  }
                >
                  <T>Remove unavailable models</T>
                </Button>
              )}
              <p className="text-xs text-muted-foreground" role="status">
                {unavailable.length
                  ? gt`A selected model is unavailable. Choose a replacement or switch to Chat.`
                  : missing > 1
                    ? gt`Pick two or more.`
                    : missing > 0
                      ? gt`Pick at least one more.`
                      : gt`Stays on in this chat until you choose Chat again.`}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setTogetherMode(threadId, undefined);
                    close();
                  }}
                >
                  {gt`Only ask ${{ name }}`}
                </Button>
                <Button size="sm" disabled={!on} onClick={close}>
                  <T>Done</T>
                </Button>
              </div>
            </>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** Under a sent question: who was asked. */
export function AskedModels({
  environmentId,
  models,
}: {
  environmentId: EnvironmentId;
  models: readonly AskedModel[];
}) {
  const gt = useGT();
  return (
    <p className="me-1 flex max-w-[80%] flex-wrap items-center justify-end gap-1 text-xs text-muted-foreground">
      {gt`Asked:`}
      {models.map(({ instanceId, model, effort }) => (
        <span key={instanceId + "/" + model} className="inline-flex items-center gap-1">
          <ModelMentionChip
            environmentId={environmentId}
            instanceId={instanceId}
            model={model}
            source={model}
          />
          {effort?.value}
        </span>
      ))}
    </p>
  );
}
