import { readFile } from "node:fs/promises";
import { decodeHTML } from "entities";
import { compactText } from "../shared/review-match.js";
import { renderMarkdownDocument } from "./markdown-view.js";
import { viewableKind } from "./viewable-file.js";

/**
 * Reads the text a viewer shows for a file, with all whitespace removed.
 * Rendered text breaks lines differently from the source, so comparisons ignore whitespace.
 * @param filePath - Registered HTML or Markdown file
 * @returns Visible text without whitespace
 * @throws When the file cannot be read
 */
export async function visibleText(filePath: string): Promise<string> {
  const source = await readFile(filePath, "utf8");
  const html =
    viewableKind(filePath) === "markdown"
      ? renderMarkdownDocument(source, "", { colorsCode: false })
      : source;
  return compactText(
    decodeHTML(
      html
        .replace(
          /<(script|style|title|noscript|template)\b[\s\S]*?<\/\1\s*>/gi,
          " ",
        )
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<[^>]*>/g, " "),
    ),
  );
}
