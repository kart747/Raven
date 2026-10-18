import { useEffect, useState } from 'react';
import { ResponsiveContainer, Sankey, Tooltip } from 'recharts';
import { formatCrore } from '../../lib/format';
import { partyColour } from '../../lib/parties';
import { useBondFlows } from '../../lib/queries';
import EmbedButton from '../ui/EmbedButton';
import { EmptyNote, ErrorNote, Panel, PanelHeader, Segmented, Skeleton } from '../ui/Panel';

const truncate = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function useNarrow(px = 640) {
  const [narrow, setNarrow] = useState(() => window.innerWidth < px);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < px);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [px]);
  return narrow;
}

function FlowNode({ x, y, width, height, payload, onOpen, nameLength }) {
  const purchaser = payload.kind === 'purchaser';
  return (
    <g style={{ cursor: 'pointer' }} onClick={() => onOpen(payload)}>
      <rect x={x} y={y} width={width} height={Math.max(height, 1)}
        fill={purchaser ? 'rgb(var(--c-ink-2))' : partyColour(payload.ref)} />
      <text x={purchaser ? x - 6 : x + width + 6} y={y + height / 2} dy="4"
        textAnchor={purchaser ? 'end' : 'start'} fontSize="12" fill="rgb(var(--c-ink-2))">
        {truncate(payload.name, purchaser ? nameLength : 10)}
      </text>
    </g>
  );
}

/** Where the money from the largest identified bond purchasers went. */
export default function BondFlows({ onOpenDonor, onOpenParty }) {
  const [top, setTop] = useState(15);
  const narrow = useNarrow();
  const { data, isLoading, isError, refetch } = useBondFlows(top);
  const open = (node) => (node.kind === 'purchaser' ? onOpenDonor(node.ref) : onOpenParty(node.ref));
  const height = 120 + top * 26;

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
          <EmbedButton id="flows" height={620} />
        </>}
      />
      <div className="w-full mt-5" style={{ height }}>
        {isLoading ? <Skeleton className="h-full w-full rounded-xl" />
          : isError ? <ErrorNote onRetry={refetch} />
            : !data?.links.length ? <EmptyNote>No bond data loaded.</EmptyNote>
              : (
                <ResponsiveContainer width="100%" height="100%">
                  <Sankey data={data} nodePadding={8} nodeWidth={8} iterations={64}
                    margin={{ left: narrow ? 120 : 260, right: narrow ? 70 : 90, top: 4, bottom: 4 }}
                    node={<FlowNode onOpen={open} nameLength={narrow ? 14 : 30} />}
                    link={{ stroke: 'rgb(var(--c-accent))', strokeOpacity: 0.16 }}>
                    <Tooltip content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      const label = d.source && d.target ? `${d.source.name} → ${d.target.name}` : d.name;
                      return (
                        <div className="panel rounded-lg px-3 py-2 text-[12px] shadow-2xl">
                          <div className="font-semibold text-ink">{label}</div>
                          <div className="num text-ink-2">{formatCrore(d.value)}</div>
                        </div>
                      );
                    }} />
                  </Sankey>
                </ResponsiveContainer>
              )}
      </div>
    </Panel>
  );
}
