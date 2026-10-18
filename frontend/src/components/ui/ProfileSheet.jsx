import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { ErrorNote, Skeleton } from './Panel';

/**
 * A profile (purchaser, party, MP, candidate, NGO…) in a sheet over the right of the page.
 * Escape or the backdrop closes it; the page behind doesn't scroll; focus moves into the sheet and back.
 */
export default function ProfileSheet({ onClose, kicker, title, subtitle, actions, isLoading, isError, onRetry, errorText, width = 'max-w-4xl', children }) {
  const titleId = useId();
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;   // callers pass a new function each render; the effect below runs once

  useEffect(() => {
    const previous = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex justify-end" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden="true" />
      <div className={`relative h-full w-full ${width} bg-page border-l border-rule shadow-2xl overflow-y-auto`}>
        <header className="sticky top-0 z-10 bg-page/95 border-b border-rule px-5 sm:px-8 py-4 flex items-start gap-4">
          <div className="min-w-0 flex-1">
            {kicker && <div className="text-[12px] text-muted">{kicker}</div>}
            {isLoading ? <Skeleton className="h-7 w-72 mt-1" /> : (
              <h2 id={titleId} className="font-serif text-[24px] sm:text-[28px] font-semibold leading-tight text-ink break-words">{title}</h2>
            )}
            {!isLoading && subtitle && <div className="mt-1 text-[13px] text-ink-2">{subtitle}</div>}
          </div>
          {actions}
          <button ref={closeRef} onClick={onClose} aria-label="Close"
            className="flex-shrink-0 h-9 w-9 flex items-center justify-center rounded-lg border border-rule bg-surface text-muted hover:text-ink">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>
        <div className="px-5 sm:px-8 py-6 flex flex-col gap-8">
          {isLoading ? (
            <div className="flex flex-col gap-4" aria-busy="true">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
              <Skeleton className="h-48" />
              <Skeleton className="h-32" />
            </div>
          ) : isError ? <ErrorNote onRetry={onRetry}>{errorText || 'Could not load this profile.'}</ErrorNote> : children}
        </div>
      </div>
    </div>
  );
}

/** A titled section inside a profile. */
export function SheetSection({ title, note, children, className = '' }) {
  return (
    <section className={className}>
      {title && <h3 className="font-serif text-[18px] font-semibold text-ink">{title}</h3>}
      {note && <p className="mt-1 text-[12px] text-faint max-w-2xl">{note}</p>}
      <div className={title || note ? 'mt-3' : ''}>{children}</div>
    </section>
  );
}

/** Key figures across the top of a profile. */
export function SheetFigures({ items }) {
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 border-y border-rule py-4">
      {items.filter(Boolean).map(({ label, value, sub, tone = 'text-ink' }) => (
        <div key={label}>
          <dt className="sr-only">{label}</dt>
          <dd className={`figure text-[22px] font-semibold leading-tight ${tone}`}>{value}</dd>
          <dd className="text-[12px] text-muted">{label}</dd>
          {sub && <dd className="text-[12px] text-faint">{sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Rows of a list inside a profile: one line, optional detail, value on the right. */
export const SHEET_ROW = 'w-full flex items-baseline justify-between gap-3 py-2 border-b border-rule last:border-0 text-[13px] text-left';

/** Chart styling shared by profile charts */
export const CHART_AXIS = { fill: 'rgb(var(--c-muted))', fontSize: 12 };
export function ChartTip({ active, payload, render }) {
  if (!active || !payload?.length) return null;
  return <div className="panel rounded-lg px-3 py-2 text-[12px] shadow-2xl">{render(payload[0].payload)}</div>;
}
