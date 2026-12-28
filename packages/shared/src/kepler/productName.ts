// "T3 Chat", "T3 Tools" and "the T3 team" are T3's own. "T3 Code · " is a name that computers tell
// each other, and "T3.workflow" is what workflow files call.
const name = new RegExp(
  `(?<=>)T3(?=<)|(?:(?<![A-Za-z0-9_])|(?<=\\\\n))T3(?:(?:\\s+|%20)Code(?! · ?["\\u0060])(?![A-Za-z0-9_])|(?=[’']s\\s)|(?=\\s+(?!team|extends)[a-z])|(?=\\s+(?:Connect|MCP|Server|URLs?)(?![A-Za-z0-9_])))`,
  "gu",
);

/** What T3 Code calls itself, under the name this app has. */
export const keplerName = (text: string): string =>
  text
    .replaceAll(/T3(<\/\w+>) Code/gu, "Kepler$1")
    .replaceAll(name, "Kepler")
    // The guides and downloads of this version are in its own repository.
    .replaceAll("https://t3.codes/download", "https://github.com/KAVentures/Kepler/releases/latest")
    .replaceAll("pingdotgg/t3code/blob/", "KAVentures/Kepler/blob/");
