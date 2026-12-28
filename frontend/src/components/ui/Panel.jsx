import { AlertTriangle, RotateCw } from 'lucide-react';

/** A section of a page: a white sheet with a hairline border. */
export function Panel({ as: Tag = 'section', className = '', children, ...rest }) {
  return <Tag className={`panel rounded-2xl p-4 sm:p-6 ${className}`} {...rest}>{children}</Tag>;
}

/** Section title (serif), an optional one-paragraph description and actions on the right. */
export function PanelHeader({ title, description, actions, children, size = 'lg', id }) {
  const heading = size === 'lg' ? 'text-xl sm:text-[22px]' : 'text-[17px]';
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className={`font-serif ${heading} font-semibold leading-tight text-ink`}>{title}</h2>
        {description && <p className="mt-1.5 text-[13px] leading-relaxed text-muted max-w-3xl">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </div>
  );
}

/** Small heading inside a panel. */
export function Subhead({ children, className = '' }) {
  return <h3 className={`text-[13px] font-semibold text-ink ${className}`}>{children}</h3>;
}

/** One choice out of a few: a row of buttons with the active one filled. */
export function Segmented({ options, value, onChange, className = '', label }) {
  return (
    <div role="group" aria-label={label} className={`inline-flex flex-wrap rounded-lg border border-rule bg-surface p-0.5 ${className}`}>
      {options.map((o) => {
        const [id, text] = Array.isArray(o) ? o : [o.id, o.label];
        const on = id === value;
        return (
          <button key={String(id)} type="button" aria-pressed={on} onClick={() => onChange(id)}
            className={`px-2.5 py-1 max-sm:min-h-[36px] rounded-md text-[12px] whitespace-nowrap transition-colors ${
              on ? 'bg-ink text-page font-semibold' : 'text-muted hover:text-ink'}`}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

export const BUTTON =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 max-sm:min-h-[40px] rounded-lg border border-rule bg-surface text-[13px] ' +
  'text-ink-2 hover:text-ink hover:border-rule-strong disabled:opacity-40 disabled:pointer-events-none transition-colors';
export const INPUT =
  'w-full px-3 py-2 max-sm:min-h-[40px] rounded-lg border border-rule bg-surface text-[13px] text-ink placeholder:text-faint ' +
  'focus:outline-none focus:border-accent transition-colors';

/** Table styles shared by every data table. */
export const TABLE = 'w-full border-collapse text-[13px]';
export const TH = 'px-3 py-2.5 text-left text-[12px] font-semibold text-muted bg-subtle border-b border-rule whitespace-nowrap';
export const TD = 'px-3 py-3 border-b border-rule align-top';
export const TABLE_WRAP = 'relative overflow-x-auto rounded-xl border border-rule';

/** A request failed: say so plainly and offer a retry. */
export function ErrorNote({ onRetry, children = 'Could not load this. The Raven API may be offline.', className = '' }) {
  return (
    <div role="alert" className={`flex flex-wrap items-center justify-center gap-2 py-8 text-[13px] text-muted ${className}`}>
      <AlertTriangle className="w-4 h-4 text-warn" aria-hidden="true" />
      <span>{children}</span>
      {onRetry && (
        <button type="button" onClick={() => onRetry()} className="inline-flex items-center gap-1 text-accent hover:underline">
          <RotateCw className="w-3.5 h-3.5" aria-hidden="true" /> Try again
        </button>
      )}
    </div>
  );
}

/** Grey placeholder shaped like the content that is loading. */
export function Skeleton({ className = '', style }) {
  return <div className={`skeleton rounded ${className}`} style={style} aria-hidden="true" />;
}

/** Rows of placeholder lines for a loading table or list. */
export function SkeletonRows({ rows = 6, className = '' }) {
  return (
    <div className={`flex flex-col gap-3 py-2 ${className}`} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="h-3.5 flex-1" />
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Nothing to show (as opposed to an error). */
export function EmptyNote({ children, className = '' }) {
  return <div className={`py-8 text-center text-[13px] text-muted ${className}`}>{children}</div>;
}
