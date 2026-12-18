import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface HudDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  accent?: 'blue' | 'red';
  children: ReactNode;
}

export function HudDialog({
  open,
  onClose,
  title,
  subtitle,
  accent = 'blue',
  children,
}: HudDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const accentBorder =
    accent === 'red' ? 'border-rose-500/40' : 'border-cyan-400/40';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
      className={`hud-dialog hud-panel m-auto w-[min(92vw,34rem)] rounded-2xl border ${accentBorder} p-0 text-slate-100 shadow-2xl`}
    >
      <div className="flex items-start justify-between gap-4 border-b border-slate-800/90 px-5 py-4">
        <div>
          {subtitle ? (
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-cyan-300 uppercase">
              {subtitle}
            </p>
          ) : null}
          <h2 id={titleId} className="mt-0.5 text-lg font-bold tracking-tight text-white">
            {title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 text-slate-300 transition hover:border-cyan-400/60 hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-[70dvh] overflow-y-auto px-5 py-4 text-sm text-slate-300">
        {children}
      </div>
    </dialog>
  );
}
