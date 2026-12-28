import { LOCKED_SPACE_ROUTE } from "@t3tools/contracts/studyInvite";
import * as Schema from "effect/Schema";

export class LockedRunProblem extends Schema.TaggedError<LockedRunProblem>()("LockedRunProblem", {
  kind: Schema.Literals(["download", "start"]),
}) {}

export async function download(url: string, signal: AbortSignal, integrity?: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        ...(integrity && { integrity }),
      });
      if (!response.ok) throw new Error(String(response.status));
      return response;
    } catch {
      signal.throwIfAborted();
      if (attempt === 3) throw new LockedRunProblem({ kind: "download" });
    }
  }
}
export const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

/**
 * Loads a page that sees only what is posted to it. The frame has its own empty origin, and its
 * policy must leave out network access, so everything it needs is downloaded out here first.
 */
export async function inLockedFrame<T>(
  template: string,
  signal: AbortSignal,
  answer: (
    data: Record<string, unknown>,
    frame: {
      post: (message: unknown, transfer?: Transferable[]) => void;
      resolve: (result: T) => void;
      reject: (cause: unknown) => void;
    },
  ) => void,
): Promise<T> {
  const frame = document.createElement("iframe");
  frame.sandbox.add("allow-scripts");
  frame.hidden = true;
  // The desktop app's own policy would also bind a page made here, so it opens an empty one instead.
  const desktop = window.desktopBridge?.getLocalEnvironmentBootstraps()[0]?.httpBaseUrl;
  if (desktop) frame.src = new URL(LOCKED_SPACE_ROUTE, desktop).href;
  else frame.srcdoc = template;
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const post = (message: unknown, transfer: Transferable[] = []) =>
    frame.contentWindow?.postMessage(message, "*", transfer);
  const stop = () => reject(signal.reason);
  const listen = ({ source, data }: MessageEvent) => {
    if (source !== frame.contentWindow || typeof data !== "object" || !data) return;
    if (data.type === "empty") post(template);
    else answer(data, { post, resolve, reject });
  };
  window.addEventListener("message", listen);
  signal.addEventListener("abort", stop);
  try {
    signal.throwIfAborted();
    document.body.append(frame);
    return await promise;
  } finally {
    window.removeEventListener("message", listen);
    signal.removeEventListener("abort", stop);
    // Ends the code inside too, even code that never finishes.
    frame.remove();
  }
}
