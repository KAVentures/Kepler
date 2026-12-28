import { useAtomValue } from "@effect/atom-react";
import { T } from "gt-react";
import { useEffect, useRef } from "react";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { environmentServerConfigsAtom } from "../state/server";
import { usePaidQuestion } from "./paidChat";
import { PaidSending, usePaidSending } from "./PaidSending";

function Question({
  open: { thread, team, answer },
}: {
  open: NonNullable<ReturnType<typeof usePaidQuestion.getState>["open"]>;
}) {
  const sending = usePaidSending(thread.environmentId)(team);
  const providers = useAtomValue(environmentServerConfigsAtom).get(thread.environmentId)?.providers;
  const names = Object.fromEntries(
    (providers ?? []).map((provider) => [provider.driver, provider.displayName ?? provider.driver]),
  );
  const asked = useRef(false);
  const { ask } = sending;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the costs of this month are read from the server once when the question opens
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    ask();
  }, [ask]);
  return (
    <Dialog open onOpenChange={(open) => !open && answer(false)}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>Send with an account that charges for each use?</T>
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <PaidSending sending={sending} names={names} />
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={() => answer(false)}>
            <T>Do not send</T>
          </Button>
          <Button
            disabled={!sending.ready}
            onClick={() => void sending.confirm().then((ok) => ok && answer(true))}
          >
            <T>Send, and do not ask again in this chat</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function PaidQuestion({ threadId }: { threadId: string }) {
  const open = usePaidQuestion((state) => state.open);
  return open?.thread.threadId === threadId ? <Question open={open} /> : null;
}
