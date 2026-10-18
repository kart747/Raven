/**
 * Vertical bars for a short series (years, months), in plain HTML: each bar's value sits on top of it and its
 * label underneath. Hovering a bar shows its tooltip text. Markers draw a dashed line over the matching bar.
 *
 *   data:    [{ label, value, tip }]   (tip: text shown on hover; defaults to the label and formatted value)
 *   format:  value -> text for the labels on the bars
 */
export default function ColumnChart({
  data, format = (v) => v, colour = 'rgb(var(--c-accent))', height = 220, showValues = true,
  tickEvery = 1, tickFormat = (l) => l, markers = [], ariaLabel,
}) {
  const max = Math.max(1, ...data.map((d) => d.value || 0));
  const markerAt = Object.fromEntries(markers.map((m) => [m.label, m]));

  return (
    <figure className="w-full" aria-label={ariaLabel}>
      <div className="flex items-end gap-[3px] sm:gap-1.5 border-b border-rule-strong" style={{ height }}>
        {data.map((d) => {
          const marker = markerAt[d.label];
          const tip = d.tip || `${d.label}: ${format(d.value)}`;
          return (
            <div key={d.label} className="group relative flex-1 min-w-0 h-full flex flex-col justify-end items-center" title={tip}>
              {marker && (
                <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-warn" aria-hidden="true">
                  <span className="absolute top-0 left-1 whitespace-nowrap text-[11px] text-warn">{marker.text}</span>
                </div>
              )}
              {(showValues || d.value === max) && (
                // Without value labels, the tallest bar still carries one so the chart has a scale
                <span className={`num text-[12px] text-ink-2 mb-1 whitespace-nowrap ${showValues ? '' : 'absolute right-0 -translate-y-full'}`}
                  style={showValues ? undefined : { bottom: '86%' }}>{format(d.value)}</span>
              )}
              <div className="w-full max-w-[56px] rounded-t-sm transition-opacity group-hover:opacity-80"
                style={{ height: `${Math.max(d.value ? 1 : 0, (100 * (d.value || 0)) / max) * 0.86}%`, background: colour }} />
              <span className="sr-only">{tip}</span>
            </div>
          );
        })}
      </div>
      {tickEvery > 1 ? (
        // Sparse labels may be wider than their bar, so they are centred on it rather than squeezed into it
        <div className="relative h-5 mt-1.5" aria-hidden="true">
          {data.map((d, i) => (i % tickEvery === 0 ? (
            <span key={d.label} className="absolute -translate-x-1/2 whitespace-nowrap text-[12px] text-muted"
              style={{ left: `${((i + 0.5) / data.length) * 100}%` }}>
              {tickFormat(d.label)}
            </span>
          ) : null))}
        </div>
      ) : (
        <div className="flex gap-[3px] sm:gap-1.5 mt-1.5" aria-hidden="true">
          {data.map((d) => (
            <span key={d.label} className="flex-1 min-w-0 text-center text-[12px] text-muted truncate">{tickFormat(d.label)}</span>
          ))}
        </div>
      )}
    </figure>
  );
}
