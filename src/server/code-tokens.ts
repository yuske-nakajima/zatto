import { decodeHTML } from "entities";
import hljs from "highlight.js";

/** Longer code stays in one color so that a large file does not delay the preview. */
const MAX_LENGTH = 20_000;
/** Some grammars take quadratic time on long runs, such as Base64 data or blank lines, and block the server. */
const LONG_RUN = /[\w+/=.]{200}|\s{200}/;

/** Colors of GitHub's light and dark themes; `background` is set only for diffs. */
export const CODE_TOKEN_COLORS = {
  keyword: { light: "#cf222e", dark: "#ff7b72" },
  entity: { light: "#6639ba", dark: "#d2a8ff" },
  constant: { light: "#0550ae", dark: "#79c0ff" },
  string: { light: "#0a3069", dark: "#a5d6ff" },
  variable: { light: "#953800", dark: "#ffa657" },
  comment: { light: "#59636e", dark: "#9198a1" },
  tag: { light: "#0550ae", dark: "#7ee787" },
  inserted: {
    light: "#116329",
    dark: "#aff5b4",
    background: { light: "#dafbe1", dark: "#033a16" },
  },
  deleted: {
    light: "#82071e",
    dark: "#ffdcd7",
    background: { light: "#ffebe9", dark: "#67060c" },
  },
} as const;

type TokenColor = keyof typeof CODE_TOKEN_COLORS;

/** highlight.js の種別と色の対応。null は、色の付いた範囲の中で本文の色に戻す種別。 */
const SCOPES: Record<string, TokenColor | null> = {
  keyword: "keyword",
  doctag: "keyword",
  "template-tag": "keyword",
  "template-variable": "keyword",
  type: "keyword",
  title: "entity",
  attr: "constant",
  attribute: "constant",
  literal: "constant",
  meta: "constant",
  number: "constant",
  operator: "constant",
  variable: "constant",
  "selector-attr": "constant",
  "selector-class": "constant",
  "selector-id": "constant",
  section: "constant",
  regexp: "string",
  string: "string",
  built_in: "variable",
  symbol: "variable",
  bullet: "variable",
  comment: "comment",
  code: "comment",
  formula: "comment",
  name: "tag",
  quote: "tag",
  "selector-tag": "tag",
  "selector-pseudo": "tag",
  addition: "inserted",
  deletion: "deleted",
  subst: null,
};

/**
 * Finds the colored parts of a code block.
 * Positions are returned instead of markup so that the page keeps each block as one text node,
 * which page search and comment anchors rely on.
 * @param code - Code exactly as the page shows it
 * @param info - Info string after the opening fence; its first word names the language
 * @returns `<color>:<start>:<end>` separated by spaces, or an empty string when the code stays in one color
 * @throws Never
 */
export function codeTokens(code: string, info: string | undefined): string {
  const language = info?.trim().split(/[\s{:,]/, 1)[0];
  if (
    !language ||
    code.length > MAX_LENGTH ||
    LONG_RUN.test(code) ||
    !hljs.getLanguage(language)
  )
    return "";
  const { value } = hljs.highlight(code, { language, ignoreIllegals: true });
  const tokens: string[] = [];
  const stack: Array<TokenColor | null> = [null];
  let offset = 0;
  for (const [part] of value.matchAll(/<span class="[^"]*">|<\/span>|[^<]+/g)) {
    if (part === "</span>") {
      stack.pop();
    } else if (part.startsWith("<")) {
      const scope = /hljs-([\w-]+)/.exec(part)?.[1] ?? "";
      const color = SCOPES[scope];
      stack.push(color === undefined ? (stack.at(-1) ?? null) : color);
    } else {
      const end = offset + decodeHTML(part).length;
      const color = stack.at(-1);
      if (color) tokens.push(`${color}:${offset}:${end}`);
      offset = end;
    }
  }
  return tokens.join(" ");
}
