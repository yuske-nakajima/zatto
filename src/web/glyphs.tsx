import type { ReactNode } from "react";

/** Draws a 16px line icon in the color of the surrounding text. */
function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function MoreGlyph() {
  return (
    <Glyph>
      <path d="M3 8h.01M8 8h.01M13 8h.01" strokeWidth="2.2" />
    </Glyph>
  );
}

export function PlusGlyph() {
  return (
    <Glyph>
      <path d="M8 3v10M3 8h10" />
    </Glyph>
  );
}

/** Window with a side panel; the panel is filled while it is shown. */
export function PanelGlyph({ isOpen }: { isOpen: boolean }) {
  return (
    <Glyph>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M6.5 3v10" />
      {isOpen && (
        <path
          d="M3 4h3v8H3z"
          fill="currentColor"
          stroke="none"
          opacity="0.45"
        />
      )}
    </Glyph>
  );
}

/** Indented lines, like headings of different levels. */
export function ContentsGlyph() {
  return (
    <Glyph>
      <path d="M2.5 4h11M5.5 8h8M5.5 12h8" />
    </Glyph>
  );
}

/** Arrows pointing the way the text width changes when pressed. */
export function WidthGlyph({ isFull }: { isFull: boolean }) {
  return (
    <Glyph>
      <path d="M1.5 3v10M14.5 3v10" />
      <path
        d={
          isFull
            ? "M3.5 8H7M5.2 6.2 7 8 5.2 9.8M12.5 8H9M10.8 6.2 9 8l1.8 1.8"
            : "M4 8h8M5.8 6.2 4 8l1.8 1.8M10.2 6.2 12 8l-1.8 1.8"
        }
      />
    </Glyph>
  );
}
