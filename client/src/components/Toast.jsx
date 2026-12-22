import { AlertCircle, CheckCircle2, Info, RotateCcw } from 'lucide-react';

export function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.type || 'info'}`}>
          {toast.type === 'error' ? (
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
          ) : toast.type === 'success' ? (
            <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
          ) : (
            <Info size={16} style={{ flexShrink: 0 }} />
          )}
          <span style={{ flex: 1 }}>{toast.message}</span>
          {toast.actionLabel && typeof toast.onAction === 'function' && (
            <button
              type="button"
              className="toast-undo-btn"
              onClick={() => {
                toast.onAction();
                onDismiss?.(toast.id);
              }}
            >
              <RotateCcw size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
              {toast.actionLabel}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
