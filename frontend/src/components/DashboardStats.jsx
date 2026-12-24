import { fiscalYear, formatCrore, num, pct } from '../lib/format';
import { useT } from '../lib/i18n';
import { partyColour } from '../lib/parties';
import ColumnChart from './ui/ColumnChart';
import SourceNote from './ui/SourceNote';
import { ErrorNote, Panel, PanelHeader, Skeleton } from './ui/Panel';

/** One headline number with what it counts and where it comes from. */
function Figure({ value, label, source }) {
  return (
    <div className="py-4 sm:px-5 first:pl-0">
      <div className="figure text-[28px] sm:text-[34px] font-semibold leading-none">{value}</div>
      <div className="mt-2 text-[13px] text-ink-2">{label}</div>
      <div className="text-[12px] text-faint">{source}</div>
    </div>
  );
}

/** A labelled horizontal bar; the whole row is a button when it opens something. */
export function BarRow({ label, value, max, display, colour = 'rgb(var(--c-accent))', onClick, title, valueWidth = 'sm:w-24' }) {
  const Tag = onClick ? 'button' : 'div';
  // Phones: label and value on one line, the bar below. Wider: label | bar | value.
  return (
    <Tag onClick={onClick} title={title}
      className={`group grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 w-full text-left ${onClick ? 'cursor-pointer' : ''}`}>
      <span className={`truncate text-[13px] text-ink ${onClick ? 'group-hover:underline' : ''}`}>{label}</span>
      <span className="col-span-2 sm:col-span-1 order-last sm:order-none h-2.5 sm:h-3.5 bg-subtle rounded-sm overflow-hidden">
        <span className="block h-full rounded-sm" style={{ width: `${Math.max(0.5, (100 * value) / (max || 1))}%`, background: colour }} />
      </span>
      <span className={`num text-[13px] text-ink-2 text-right whitespace-nowrap ${valueWidth}`}>{display}</span>
    </Tag>
  );
}

function LoadingState({ facts }) {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading figures">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-y border-rule py-5">
        {[0, 1, 2, 3].map((i) => <div key={i}><Skeleton className="h-8 w-32" /><Skeleton className="h-3.5 w-40 mt-3" /></div>)}
      </div>
      {facts}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Skeleton className="lg:col-span-7 h-[360px] rounded-2xl" />
        <Skeleton className="lg:col-span-5 h-[360px] rounded-2xl" />
      </div>
    </div>
  );
}

export default function DashboardStats({ stats, loading, error, onRetry, onOpenDonor, onOpenParty, facts }) {
  const t = useT();
  if (error) return <>{facts}<Panel><ErrorNote onRetry={onRetry}>Could not load the electoral bond figures.</ErrorNote></Panel></>;
  if (loading || !stats) return <LoadingState facts={facts} />;

  // Largest recipients by name, the rest summed so the shares add up to the whole
  const shares = stats.party_shares;
  const shown = shares.slice(0, 9);
  const rest = shares.slice(9);
  const restAmount = rest.reduce((s, p) => s + p.amount, 0);
  const maxShare = shown[0]?.amount || 1;

  const yearly = stats.yearly_trends.map((y) => ({
    label: fiscalYear(y.year), crores: y.total_amount / 1e7, amount: y.total_amount, count: y.donation_count,
  }));
  const sectors = stats.sector_shares.filter((s) => s.sector !== 'Unknown').slice(0, 8);
  const topDonors = stats.top_donors.filter((d) => d.name !== 'UNKNOWN DONOR').slice(0, 8);
  const maxDonor = topDonors[0]?.total_donated || 1;

  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Headline figures" className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 border-y border-rule lg:divide-x divide-rule">
        <Figure value={formatCrore(stats.total_funding, 0)} label={t('fig.bonds')} source={t('fig.bonds.src')} />
        <Figure value={num(stats.total_donations_count)} label={t('fig.count')} source={t('fig.count.src')} />
        <Figure value={num(stats.total_donors_count)} label={t('fig.purchasers')} source={t('fig.purchasers.src')} />
        <Figure value={formatCrore(stats.undisclosed_purchaser_amount, 0)} label={t('fig.undisclosed')} source={t('fig.undisclosed.src')} />
      </section>

      {facts}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel className="lg:col-span-7">
          <PanelHeader size="md" title="Who received the money"
            description="Share of all encashed electoral bonds, by the party that encashed them. Select a party for its profile." />
          <div className="mt-4">
            {shown.map((p) => (
              <BarRow key={p.party_id} label={p.party_name} title={`${p.party_name}: open party profile`} valueWidth="sm:w-36"
                value={p.amount} max={maxShare} colour={partyColour(p.party_id)}
                display={<><span className="text-ink font-semibold">{formatCrore(p.amount, 0)}</span> <span className="text-faint w-10 inline-block">{pct(p.percentage)}</span></>}
                onClick={() => onOpenParty?.(p.party_id)} />
            ))}
            {rest.length > 0 && (
              <BarRow label={`${rest.length} other parties`} value={restAmount} max={maxShare} colour="rgb(var(--c-rule-strong))" valueWidth="sm:w-36"
                display={<><span className="text-ink font-semibold">{formatCrore(restAmount, 0)}</span> <span className="text-faint w-10 inline-block">{pct((100 * restAmount) / stats.total_funding)}</span></>} />
            )}
          </div>
          <SourceNote ids={['electoral_bonds']} className="mt-4" />
        </Panel>

        <Panel className="lg:col-span-5 flex flex-col">
          <PanelHeader size="md" title="Bonds encashed each year"
            description="Fiscal years, April to March. The scheme was struck down on 15 Feb 2024." />
          <div className="mt-6 flex-1 flex items-end">
            <ColumnChart data={yearly.map((y) => ({ label: y.label, value: y.crores, tip: `${y.label}: ${formatCrore(y.amount)}, ${num(y.count)} bonds` }))}
              format={(v) => num(Math.round(v))} tickFormat={(l) => l.replace('FY', '')} height={240} ariaLabel="Electoral bonds encashed each fiscal year, ₹ crore" />
          </div>
          <p className="mt-2 mb-2 text-[12px] text-faint">₹ crore. FY2023-24 is partial: the last bonds were encashed in January 2024.</p>
          <SourceNote ids={['electoral_bonds']} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel className={sectors.length ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <PanelHeader size="md" title="Largest identified purchasers"
            description="By value of their bonds that parties encashed. Bonds bought before 12 Apr 2019 do not name the purchaser and are left out." />
          <ol className={`mt-4 ${sectors.length ? '' : 'lg:columns-2 lg:gap-10'}`}>
            {topDonors.map((d, i) => (
              <li key={d.id} className="break-inside-avoid flex items-baseline gap-3 py-2 border-b border-rule last:border-0">
                <span className="num w-5 text-right text-[12px] text-faint">{i + 1}</span>
                <button onClick={() => onOpenDonor?.(d.id)} title={d.name}
                  className="flex-1 min-w-0 truncate text-left text-[13px] text-ink hover:underline">{d.name}</button>
                <span className="hidden sm:block w-24 h-1.5 bg-subtle rounded-sm overflow-hidden self-center">
                  <span className="block h-full bg-ink-2/70" style={{ width: `${(100 * d.total_donated) / maxDonor}%` }} />
                </span>
                <span className="num text-[13px] font-semibold text-ink whitespace-nowrap">{formatCrore(d.total_donated, 0)}</span>
              </li>
            ))}
          </ol>
          <SourceNote ids={['electoral_bonds']} className="mt-4" />
        </Panel>

        {/* Only once a sourced industry file has been loaded (data/donor_industry.csv) */}
        {sectors.length > 0 && (
          <Panel className="lg:col-span-5">
            <PanelHeader size="md" title="Purchasers by industry" description="Where a sourced industry is on file." />
            <div className="mt-4">
              {sectors.map((s) => (
                <BarRow key={s.sector} label={s.sector} value={s.amount} max={sectors[0].amount} valueWidth="sm:w-36"
                  display={<><span className="text-ink font-semibold">{formatCrore(s.amount, 0)}</span> <span className="text-faint">{pct(s.percentage)}</span></>} />
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
