import { useEffect, useMemo, useRef, useState } from 'react';
import { sankey, sankeyLinkHorizontal } from 'd3-sankey';
import { formatCrore } from '../../lib/format';
import { partyColour } from '../../lib/parties';
import { useBondFlows } from '../../lib/queries';
import EmbedButton from '../ui/EmbedButton';
import SourceNote from '../ui/SourceNote';
import { EmptyNote, ErrorNote, Panel, PanelHeader, Segmented, Skeleton } from '../ui/Panel';

const LABEL_GAP = 14;   // px between nodes, and at least this between label centres, so each label stays beside its own bar
const truncate = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Width of an element, kept up to date as it resizes. */
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function Flows({ data, width, height, onOpen }) {
  const [hover, setHover] = useState(null);
  const narrow = width < 640;
  const margin = { left: narrow ? 118 : 262, right: narrow ? 64 : 88 };
  const nameLength = narrow ? 14 : 32;

  const graph = useMemo(() => {
    if (width <= margin.left + margin.right + 40) return null;
    return sankey().nodeWidth(8).nodePadding(LABEL_GAP).iterations(32)
      .extent([[margin.left, 4], [width - margin.right, height - 4]])({
        nodes: data.nodes.map((n) => ({ ...n })),
        links: data.links.map((l) => ({ ...l })),
      });
  }, [data, width, height, margin.left, margin.right]);
  if (!graph) return null;

  // Small nodes sit closer together than a line of text: push their labels apart so none overlap
  const labelY = {};
  for (const kind of ['purchaser', 'party']) {
    const side = graph.nodes.filter((n) => (n.kind === 'purchaser') === (kind === 'purchaser')).sort((a, b) => a.y0 - b.y0);
    let last = -Infinity;
    for (const n of side) { last = Math.max((n.y0 + n.y1) / 2, last + LABEL_GAP); labelY[n.index] = last; }
    let next = height - 6 + LABEL_GAP;
    for (const n of side.reverse()) { next = Math.min(labelY[n.index], next - LABEL_GAP); labelY[n.index] = next; }
  }

  const link = sankeyLinkHorizontal();
  const show = (e, label, value) => {
    const box = e.currentTarget.ownerSVGElement.getBoundingClientRect();
    setHover({ x: e.clientX - box.left, y: e.clientY - box.top, label, value });
  };
  const active = (l) => hover && (hover.label === `${l.source.name} → ${l.target.name}` || hover.label === l.source.name || hover.label === l.target.name);

  return (
    <div className="relative">
      <svg width={width} height={height} role="img" aria-label="Electoral bonds from the largest purchasers to the parties that encashed them">
        <g fill="none">
          {graph.links.map((l) => (
            <path key={`${l.source.index}-${l.target.index}`} d={link(l)} stroke="rgb(var(--c-accent))"
              strokeOpacity={active(l) ? 0.45 : 0.16} strokeWidth={Math.max(1, l.width)}
              onMouseMove={(e) => show(e, `${l.source.name} → ${l.target.name}`, l.value)} onMouseLeave={() => setHover(null)} />
          ))}
        </g>
        {graph.nodes.map((n) => {
          const purchaser = n.kind === 'purchaser';
          return (
            <g key={n.index} className="cursor-pointer" onClick={() => onOpen(n)}
              onMouseMove={(e) => show(e, n.name, n.value)} onMouseLeave={() => setHover(null)}>
              <rect x={n.x0} y={n.y0} width={n.x1 - n.x0} height={Math.max(1, n.y1 - n.y0)}
                fill={purchaser ? 'rgb(var(--c-ink-2))' : partyColour(n.ref)} />
              <text x={purchaser ? n.x0 - 6 : n.x1 + 6} y={labelY[n.index]} dy="0.35em" textAnchor={purchaser ? 'end' : 'start'}
                fontSize="12" fill="rgb(var(--c-ink-2))" className="hover:underline">
                {truncate(n.name, purchaser ? nameLength : 10)}
              </text>
            </g>
          );
        })}
      </svg>
      {hover && (
        <div className="absolute z-10 panel rounded-lg px-3 py-2 text-[12px] shadow-2xl pointer-events-none max-w-xs"
          style={{ left: Math.min(hover.x + 12, width - 240), top: hover.y + 12 }}>
          <div className="font-semibold text-ink">{hover.label}</div>
          <div className="num text-ink-2">{formatCrore(hover.value)}</div>
        </div>
      )}
      <ul className="sr-only">
        {graph.links.map((l) => <li key={`${l.source.index}-${l.target.index}`}>{l.source.name} to {l.target.name}: {formatCrore(l.value)}</li>)}
      </ul>
    </div>
  );
}

/** Where the money from the largest identified bond purchasers went. */
export default function BondFlows({ onOpenDonor, onOpenParty }) {
  const [top, setTop] = useState(15);
  const [ref, width] = useWidth();
  const { data, isLoading, isError, refetch } = useBondFlows(top);
  const open = (node) => (node.kind === 'purchaser' ? onOpenDonor(node.ref) : onOpenParty(node.ref));
  const height = 180 + top * 26;

  return (
    <Panel>
      <PanelHeader
        title="Follow the money: largest purchasers to parties"
        description={<>
          Electoral bonds matched on the bond number.
          {data && ` These ${top} purchasers account for ${formatCrore(data.covered_amount, 0)}, ${data.share_of_all_bonds}% of all bonds.`}
          {' '}Select a name to open its profile.
        </>}
        actions={<>
          <Segmented label="Number of purchasers" value={top} onChange={setTop} options={[10, 15, 25].map((n) => [n, `Top ${n}`])} />
          <EmbedButton id="flows" height={680} />
        </>}
      />
      <div ref={ref} className="w-full mt-5" style={{ minHeight: height }}>
        {isLoading ? <Skeleton className="w-full rounded-xl" style={{ height }} />
          : isError ? <ErrorNote onRetry={refetch} />
            : !data?.links.length ? <EmptyNote>No bond data loaded.</EmptyNote>
              : width > 0 && <Flows data={data} width={width} height={height} onOpen={open} />}
      </div>
      <SourceNote ids={['electoral_bonds']} className="mt-4" />
    </Panel>
  );
}
