// Code highlighting, formulas and diagrams are megabytes of script, so
// message.tsx loads this file in the browser only when a message needs it.
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";

export const richPlugins = { code, math, mermaid };
