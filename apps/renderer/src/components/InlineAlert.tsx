interface InlineAlertProps {
  message: string;
  className?: string;
  onRetry?: (() => void) | undefined;
  retryLabel?: string;
}

/** Shared inline error: announces through role="alert" and offers an optional retry. */
export function InlineAlert({
  message,
  className = "inline-alert",
  onRetry,
  retryLabel = "Reintentar",
}: InlineAlertProps) {
  return (
    <div className={className} role="alert">
      <p>{message}</p>
      {onRetry !== undefined && (
        <button className="secondary-button" onClick={onRetry} type="button">
          {retryLabel}
        </button>
      )}
    </div>
  );
}
