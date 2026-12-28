const things =
  "threads?|tools?|home|[Ss]erver|requests|process|sessions?|MCP|storage|page|clients?|windows?|environments?|URLs?|project|subagent|state|operations|system|desktop";
// "T3 Chat" and "the T3 team" are T3's own. "T3 Code · " is a name that computers tell each other.
const name = new RegExp(
  `(?<=>)T3(?=<)|(?:(?<![A-Za-z0-9_])|(?<=\\\\n))T3(?:\\s+Code(?! · ?["\\u0060])(?![A-Za-z0-9_])|(?=\\s+Connect(?![A-Za-z0-9_]))|(?=(?:[’']s)?\\s+(?:${things})(?![A-Za-z0-9_])))`,
  "gu",
);

/** What T3 Code calls itself, under the name this app has. */
export const keplerName = (text: string): string => text.replaceAll(name, "Kepler");
