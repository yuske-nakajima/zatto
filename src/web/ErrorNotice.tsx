interface ErrorNoticeProps {
  message: string | null;
  onDismiss: () => void;
}

/**
 * Shows the latest failure above every view until it is dismissed or an operation succeeds.
 * @param props - Message and dismiss action
 * @returns The notice, or nothing without a message
 */
export function ErrorNotice({ message, onDismiss }: ErrorNoticeProps) {
  if (!message) return null;
  return (
    <div className="error-message">
      <p role="alert">{message}</p>
      <button
        type="button"
        aria-label="Dismiss error"
        data-status-description="Dismiss this error."
        onClick={onDismiss}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
