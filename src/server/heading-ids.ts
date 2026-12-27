import { decodeHTML } from "entities";

const REMOVED_CHARACTERS = /[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\- ]/gu;

/**
 * Creates a function that names headings the way GitHub does, so links written for GitHub work.
 * Repeated headings get `-1`, `-2`, and so on. One function serves one document.
 * @returns Function from a heading's inline HTML to its ID, which is empty when no usable character remains
 */
export function createHeadingIds(): (inlineHtml: string) => string {
  const used = new Map<string, number>();
  return (inlineHtml) => {
    const base = decodeHTML(inlineHtml.replace(/<!--[\s\S]*?-->|<[^>]*>/g, ""))
      .toLowerCase()
      .replace(REMOVED_CHARACTERS, "")
      .replaceAll(" ", "-");
    if (!base) return "";
    let id = base;
    let count = used.get(base) ?? 0;
    while (used.has(id)) {
      count += 1;
      id = `${base}-${count}`;
    }
    used.set(base, count);
    if (id !== base) used.set(id, 0);
    return id;
  };
}
