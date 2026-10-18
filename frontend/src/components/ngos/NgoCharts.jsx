import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisCrore, fiscalYear, formatCrore, num, pct } from '../../lib/format';
import { BarRow } from '../DashboardStats';
import { Panel, PanelHeader } from '../ui/Panel';
import { FALLBACK_COLORS, SECTOR_COLORS } from './constants';

const AXIS = { fill: 'rgb(var(--c-muted))', fontSize: 12 };

export default function NgoCharts({ stats, onOpenNgo }) {
  const yearly = stats.yearly_trends.map((y) => ({ label: fiscalYear(y.year), crores: y.total_amount / 1e7, amount: y.total_amount, count: y.donation_count }));
  const top = stats.top_ngos.slice(0, 10);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <Panel className="lg:col-span-7">
        <PanelHeader size="md" title="Largest recipients" description="Foreign contributions declared across all five years. Select an NGO for its returns." />
        <div className="mt-4">
          {top.map((n) => (
            <BarRow key={n.ngo_id} label={n.ngo_name} title={`${n.ngo_name} · ${n.state}`} value={n.total_funding} max={top[0].total_funding}
              colour="rgb(var(--c-ink-2) / 0.7)" display={<span className="text-ink font-semibold">{formatCrore(n.total_funding, 0)}</span>}
              onClick={() => onOpenNgo(n.ngo_id)} />
          ))}
        </div>
      </Panel>

      <div className="lg:col-span-5 flex flex-col gap-6">
        <Panel className="flex flex-col">
          <PanelHeader size="md" title="Declared each year" description="Fiscal years, April to March." />
          <div className="mt-3 h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={yearly} margin={{ top: 22, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgb(var(--c-rule))" />
                <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: 'rgb(var(--c-rule-strong))' }} tickFormatter={(l) => l.replace('FY', '')} />
                <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={axisCrore} />
                <Tooltip cursor={{ fill: 'rgb(var(--c-subtle))' }} content={({ active, payload }) => (active && payload?.length ? (
                  <div className="panel rounded-lg px-3 py-2 text-[12px] shadow-2xl">
                    <div className="font-semibold text-ink">{payload[0].payload.label}</div>
                    <div className="num">{formatCrore(payload[0].payload.amount)} · {num(payload[0].payload.count)} returns</div>
                  </div>
                ) : null)} />
                <Bar dataKey="crores" fill="rgb(var(--c-accent))" radius={[2, 2, 0, 0]} maxBarSize={48} isAnimationActive={false}>
                  <LabelList dataKey="crores" position="top" formatter={(v) => num(Math.round(v))} style={{ fill: 'rgb(var(--c-ink-2))', fontSize: 12 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[12px] text-faint">₹ crore.</p>
        </Panel>

        <Panel>
          <PanelHeader size="md" title="By sector" description="Inferred from each NGO's name, so approximate." />
          <div className="mt-3">
            {stats.sector_shares.map((s, i) => (
              <BarRow key={s.sector} label={s.sector} value={s.amount} max={stats.sector_shares[0].amount} valueWidth="sm:w-36"
                colour={SECTOR_COLORS[s.sector] || FALLBACK_COLORS[i % FALLBACK_COLORS.length]}
                display={<><span className="text-ink font-semibold">{formatCrore(s.amount, 0)}</span> <span className="text-faint">{pct(s.percentage)}</span></>} />
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
