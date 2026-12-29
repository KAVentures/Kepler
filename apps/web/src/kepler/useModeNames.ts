import type { NextStep } from "@t3tools/client-runtime/research-room";
import { useGT } from "gt-react";

/** What each way of answering is called. */
export function useModeNames(): Record<NextStep["mode"], string> {
  const gt = useGT();
  return {
    chat: gt`Chat`,
    compare: gt`Compare`,
    discuss: gt`Discuss`,
    review: gt`Review`,
    synthesize: gt`Synthesize`,
  };
}
