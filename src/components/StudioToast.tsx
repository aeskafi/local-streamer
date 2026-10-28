import React from 'react';
import { CheckCircle2, Info, AlertTriangle, Loader2, X } from 'lucide-react';

export interface StudioToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning' | 'loading';
}

interface StudioToastContainerProps {
  toasts: StudioToastItem[];
  onDismiss: (id: string) => void;
}

export const StudioToastContainer: React.FC<StudioToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-16 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => {
        const icon =
          toast.variant === 'loading' ? (
            <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0" />
          ) : toast.variant === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : toast.variant === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-sky-400 shrink-0" />
          );

        const borderAccent =
          toast.variant === 'success'
            ? 'border-emerald-500/40'
            : toast.variant === 'warning'
              ? 'border-amber-500/40'
              : 'border-zinc-700/80';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg bg-zinc-900/95 backdrop-blur-md border ${borderAccent} shadow-2xl transition-all duration-200`}
          >
            <div className="mt-0.5">{icon}</div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold text-zinc-100 leading-snug">
                {toast.title}
              </div>
              {toast.description && (
                <div className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                  {toast.description}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-zinc-400 hover:text-zinc-200 p-0.5 rounded transition-colors cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
