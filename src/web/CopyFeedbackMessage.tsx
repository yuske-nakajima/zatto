import type { CopyFeedback } from "./copy-feedback.js";

/**
 * Announces whether a path was copied.
 * @param props - Result of the latest copy, or null
 * @returns Status message, or nothing
 */
export function CopyFeedbackMessage({
  feedback,
}: {
  feedback: CopyFeedback | null;
}) {
  if (!feedback) return null;
  return (
    <span
      className={`copy-feedback copy-feedback--${feedback.kind}`}
      role={feedback.kind === "error" ? "alert" : "status"}
    >
      {feedback.kind === "success" && (
        <span className="success-dot" aria-hidden="true" />
      )}
      {feedback.message}
    </span>
  );
}
