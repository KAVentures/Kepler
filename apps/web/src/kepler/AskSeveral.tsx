import { Button } from "../components/ui/button";
import {
  type AskedModel,
  fewestModels,
  roomBilling,
  type TogetherMode,
} from "@t3tools/client-runtime/research-room";
import { rankComposerModelMentions } from "@t3tools/client-runtime/composer-model-mentions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isReasoningSelect } from "@t3tools/client-runtime/model-traits";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { T, useGT } from "gt-react";
import { ChevronDownIcon, MessageCircleIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { ComposerControl } from "../components/chat/ComposerControl";
import { ModelMentionChip } from "../components/chat/ModelMentionChip";
import { getDisplayModelName } from "../components/chat/providerIconUtils";
import { Checkbox } from "../components/ui/checkbox";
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

/** Who answers in this chat: its own AI, or several working together through it. */
export function AskSeveral({
  threadId,
  entries,
  options,
  writer,
}: {
  threadId: string;
  entries: readonly ProviderInstanceEntry[];
  options: ReadonlyMap<ProviderInstanceId, readonly AppModelOption[]>;
  writer: AskedModel;
}) {
  const gt = useGT();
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
  if (all.length < 2 && !mode) return null;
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
  const modes: { mode: TogetherMode | undefined; label: string; hint: string }[] = [
    { mode: undefined, label: gt`Chat`, hint: gt`${{ name }} answers on its own.` },
    {
      mode: "compare",
      label: gt`Compare`,
      hint: gt`Each AI answers on its own. You see the answers next to each other.`,
    },
    {
      mode: "discuss",
      label: gt`Discuss`,
      hint: gt`Each AI answers, reads what the others said and answers again.`,
    },
    {
      mode: "review",
      label: gt`Review`,
      hint: gt`Other AIs look for problems in an answer or in your manuscript.`,
    },
    {
      mode: "synthesize",
      label: gt`Synthesize`,
      hint: gt`Each AI answers on its own. ${{ name }} puts the answers together into one.`,
    },
  ];
  const chosen = modes.find((item) => item.mode === mode)!;
  const missing = mode ? fewestModels(mode) - asked.length : 0;
  const unavailable = asked.filter((model) => !all.some(same(model)));
  const on = mode !== undefined && missing <= 0 && !unavailable.length;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setQuery("");
        useChatMaterial.setState({ choosing: next ? threadId : null });
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl aria-pressed={on}>
            {mode ? <UsersIcon /> : <MessageCircleIcon />}
            <span data-composer-control-label>
              {on
                ? gt`${{ mode: chosen.label }}, ${{ count: asked.length }} AIs`
                : mode
                  ? gt`Finish choosing AIs`
                  : chosen.label}
            </span>
            <ChevronDownIcon />
          </ComposerControl>
        }
      />
      <PopoverPopup align="start" side="top" width="md">
        <div className="space-y-3 text-sm">
          <div role="radiogroup" aria-label={gt`How to answer`} className="space-y-1">
            {modes.map((item) => (
              <button
                key={item.label}
                type="button"
                role="radio"
                aria-checked={item.mode === mode}
                className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-start hover:bg-accent aria-checked:bg-primary/10"
                onClick={() => setTogetherMode(threadId, item.mode)}
              >
                <span className="block font-medium">{item.label}</span>
                <span className="block text-xs text-muted-foreground">{item.hint}</span>
              </button>
            ))}
          </div>
          {mode && (
            <>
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
                                : [
                                    ...asked,
                                    {
                                      instanceId,
                                      model,
                                      // Said outright, or this AI would think as hard as the one asking it.
                                      ...(efforts && {
                                        effort: { id: efforts.id, value: efforts.usual },
                                      }),
                                    },
                                  ],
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
