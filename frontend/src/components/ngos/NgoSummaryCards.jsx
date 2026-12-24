import { formatCrore, num } from '../../lib/format';
import { Skeleton } from '../ui/Panel';

function Figure({ value, label }) {
  return (
    <div className="py-4 sm:px-5 first:pl-0">
      <div className="figure text-[28px] sm:text-[32px] font-semibold leading-none">{value}</div>
      <div className="mt-2 text-[13px] text-ink-2">{label}</div>
    </div>
  );
}

export default function NgoSummaryCards({ stats }) {
  if (!stats) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-y border-rule py-5" aria-busy="true">
        {[0, 1, 2, 3].map((i) => <div key={i}><Skeleton className="h-8 w-32" /><Skeleton className="h-3.5 w-40 mt-3" /></div>)}
      </div>
    );
  }
  const verified = stats.active_ngos_count + stats.suspended_ngos_count + stats.cancelled_ngos_count;
  return (
    <div>
      <section aria-label="NGO figures" className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 border-y border-rule lg:divide-x divide-rule">
        <Figure value={formatCrore(stats.total_funding, 0)} label="Foreign contributions declared" />
        <Figure value={num(stats.total_ngos_count)} label="NGOs that filed returns" />
        <Figure value={num(stats.total_donations_count)} label="Annual returns" />
        {verified > 0
          ? <Figure value={`${num(stats.suspended_ngos_count)} / ${num(stats.cancelled_ngos_count)}`} label="Suspended / cancelled (MHA lists)" />
          : <Figure value="5 years" label="FY2016-17 to FY2020-21" />}
      </section>
      {stats.unusual_returns_count > 0 && (
        <p className="mt-3 text-[13px] text-muted max-w-3xl">
          {num(stats.unusual_returns_count)} returns worth {formatCrore(stats.unusual_returns_amount, 0)} are at least 30 times what
          the same NGO usually declared, so they may be typing errors in the return. Raven keeps the declared figure and marks it “check”.
        </p>
      )}
      {verified === 0 && (
        <p className="mt-3 text-[12px] text-faint max-w-3xl">
          Registration status (active, suspended or cancelled) is not part of the returns data, so NGOs are shown as
          “Unverified” until an official MHA list is loaded.
        </p>
      )}
    </div>
  );
}
