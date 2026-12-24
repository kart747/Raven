import { fiscalYear, formatCrore, num, pct } from '../../lib/format';
import { BarRow } from '../DashboardStats';
import ColumnChart from '../ui/ColumnChart';
import { Panel, PanelHeader } from '../ui/Panel';
import { FALLBACK_COLORS, SECTOR_COLORS, UNUSUAL_NOTE } from './constants';

export default function NgoCharts({ stats, onOpenNgo }) {
  const yearly = stats.yearly_trends.map((y) => ({ label: fiscalYear(y.year), crores: y.total_amount / 1e7, amount: y.total_amount, count: y.donation_count }));
  const top = stats.top_ngos.slice(0, 10);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <Panel className="lg:col-span-7">
        <PanelHeader size="md" title="Largest recipients" description="Foreign contributions declared across all five years. Select an NGO for its returns." />
        <div className="mt-4">
          {top.map((n) => (
            <BarRow key={n.ngo_id} label={n.unusual ? `${n.ngo_name} (check)` : n.ngo_name} title={`${n.ngo_name} · ${n.state}${n.unusual ? ` · ${UNUSUAL_NOTE}` : ''}`} value={n.total_funding} max={top[0].total_funding}
              colour="rgb(var(--c-ink-2) / 0.7)" display={<span className="text-ink font-semibold">{formatCrore(n.total_funding, 0)}</span>}
              onClick={() => onOpenNgo(n.ngo_id)} />
          ))}
        </div>
      </Panel>

      <div className="lg:col-span-5 flex flex-col gap-6">
        <Panel className="flex flex-col">
          <PanelHeader size="md" title="Declared each year" description="Fiscal years, April to March." />
          <div className="mt-5">
            <ColumnChart data={yearly.map((y) => ({ label: y.label, value: y.crores, tip: `${y.label}: ${formatCrore(y.amount)}, ${num(y.count)} returns` }))}
              format={(v) => num(Math.round(v))} tickFormat={(l) => l.replace('FY', '')} height={180} ariaLabel="Foreign contributions declared each fiscal year, ₹ crore" />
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
