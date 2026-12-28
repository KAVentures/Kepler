// oxlint-disable effecttsgo/node-builtin-import -- a build plugin runs outside Effect and reads the catalogs synchronously.
import * as NodeModule from "node:module";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { keplerName } from "../../packages/shared/src/kepler/productName.ts";

type Plugin = {
  readonly name: string;
  readonly enforce: "pre";
  readonly transform: {
    readonly order: "pre";
    readonly filter: { readonly id: RegExp };
    readonly handler: (
      this: { readonly error: (message: string) => never },
      code: string,
      id: string,
    ) => { code: string; map: null } | null;
  };
};

// A context tells the same words apart in translations, so changing one would lose them.
// The desktop app finds what it added to a shell by the line it wrote there.
// Providers know this app by the client name T3 Code registered with them.
const KEPT = /(\bcontext(?:=|:\s*)"[^"]*"|\bCLIENT_NAME = "[^"]*"|\b(?:Written|Added) by T3 Code)/u;

const renameSource = (code: string) =>
  code
    .split(KEPT)
    .map((part, i) => (i % 2 ? part : keplerName(part)))
    .join("");

/** Gives each sentence that has the new name the key under which the app now looks it up. */
function renameCatalog(id: string, code: string, fail: (message: string) => never) {
  const gt = NodeModule.createRequire(id).resolve(
    id.includes("/apps/web/") ? "gt-react" : "gt-i18n",
  );
  const { hashSource } = NodeModule.createRequire(gt)("generaltranslation/id") as {
    hashSource: (input: { source: unknown; dataFormat: string }) => string;
  };
  const english: Record<string, unknown> = JSON.parse(
    NodeFS.readFileSync(NodePath.join(NodePath.dirname(id), "en.json"), "utf8"),
  );
  const catalog: Record<string, unknown> = JSON.parse(code);
  for (const [key, source] of Object.entries(english)) {
    const text = JSON.stringify(source);
    const renamed = keplerName(text);
    if (renamed === text) continue;
    const dataFormat = ["MESSAGE_TREE", "JSX"].find(
      (format) => hashSource({ source, dataFormat: format }) === key,
    );
    if (!dataFormat) fail(`No translation key can be made for the renamed text ${renamed}`);
    const translated = JSON.stringify(catalog[key]);
    // Other languages put the name in other places, such as "T3-Code-Server".
    const own = /\bT3\b/u.test(renamed)
      ? keplerName(translated)
      : translated.replaceAll(/T3(?:[\s-]Code)?/gu, "Kepler");
    delete catalog[key];
    catalog[hashSource({ source: JSON.parse(renamed), dataFormat: dataFormat! })] = JSON.parse(own);
  }
  // A translation can name the app where the English does not.
  return keplerName(JSON.stringify(catalog));
}

/**
 * Shows T3 Code's own screens under Kepler's name. It works on what is built, so T3 Code's files
 * stay as they are and its updates merge.
 */
export function keplerNamePlugin(files: RegExp): Plugin {
  return {
    name: "kepler:name",
    enforce: "pre",
    transform: {
      order: "pre",
      filter: { id: /\.(?:tsx?|json|html)(?:\?|$)/u },
      handler(code, id) {
        const path = id.replaceAll("\\", "/").replace(/\?.*$/u, "");
        if (
          !/T3|t3code|t3\.codes/u.test(code) ||
          path.includes("/node_modules/") ||
          path.includes("/kepler/")
        )
          return null;
        if (/\/i18n\/translations\/[^/]+\.json$/u.test(path)) {
          return { code: renameCatalog(path, code, (message) => this.error(message)), map: null };
        }
        if (path.endsWith(".json") || !files.test(path)) return null;
        const renamed = renameSource(code);
        return renamed === code ? null : { code: renamed, map: null };
      },
    },
  };
}
