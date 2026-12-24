import { ArrowRight } from 'lucide-react';
import { fiscalYear, formatCrore, num } from '../../lib/format';
import { useCoverage, useDashboardStats, useNgoStats, useQuestionStats } from '../../lib/queries';
import { Skeleton } from '../ui/Panel';

/** Tiny columns: the shape of a series, with the values in the title. */
function Spark({ values, labels, colour = 'rgb(var(--c-accent))' }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-1 h-12" aria-hidden="true">
      {values.map((v, i) => (
        <span key={labels[i]} title={labels[i]} className="flex-1 rounded-t-sm" style={{ height: `${Math.max(4, (100 * v) / max)}%`, background: colour }} />
      ))}
    </div>
  );
}

function Card({ title, value, label, children, covers, onOpen, cta }) {
  return (
    <button onClick={onOpen} className="group text-left panel rounded-2xl p-5 flex flex-col gap-3 hover:border-rule-strong transition-colors">
      <h3 className="font-serif text-[18px] font-semibold text-ink">{title}</h3>
      {value == null ? <Skeleton className="h-9 w-32" /> : (
        <div>
          <div className="figure text-[30px] font-semibold leading-none">{value}</div>
          <div className="mt-1.5 text-[13px] text-ink-2">{label}</div>
        </div>
      )}
      <div className="flex-1 flex flex-col justify-end">{children}</div>
      {covers && <div className="text-[12px] text-faint">{covers}</div>}
      <span className="inline-flex items-center gap-1 text-[13px] text-accent group-hover:underline">{cta} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
    </button>
  );
}

/** One card per dataset, each with its headline figure, the period it covers, and a way in. */
export default function SectionTeasers({ setHash }) {
  const { data: bonds } = useDashboardStats();
  const { data: ngos } = useNgoStats();
  const { data: questions } = useQuestionStats();
  const { data: coverage = [] } = useCoverage();
  const covers = (id) => coverage.find((c) => c.id === id)?.covers;
  const years = bonds?.yearly_trends || [];
  const ministries = (questions?.by_ministry || []).slice(0, 6);

  return (
    <section aria-labelledby="explore-title">
      <h2 id="explore-title" className="font-serif text-[22px] font-semibold text-ink">Explore the records</h2>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card title="Electoral bonds" value={bonds && formatCrore(bonds.total_funding, 0)} label={bonds && `encashed by ${bonds.party_shares.length} parties`}
          covers={covers('electoral_bonds')} onOpen={() => setHash({ tab: 'donations' })} cta="Who paid whom">
          {years.length > 0 && <Spark values={years.map((y) => y.total_amount)} labels={years.map((y) => `${fiscalYear(y.year)}: ${formatCrore(y.total_amount, 0)}`)} />}
        </Card>
        <Card title="Candidates and MLAs" value={bonds && num(bonds.total_candidates_count)} label="Lok Sabha 2024 candidate affidavits"
          covers={covers('mlas')} onOpen={() => setHash({ tab: 'candidates' })} cta="Search affidavits">
          <p className="text-[13px] text-muted">Declared criminal cases, assets, liabilities and education for every candidate, and for the MLAs elected in 31 assemblies.</p>
        </Card>
        <Card title="NGO foreign funding" value={ngos && formatCrore(ngos.total_funding, 0)} label={ngos && `declared by ${num(ngos.total_ngos_count)} NGOs`}
          covers={covers('fcra')} onOpen={() => setHash({ tab: 'ngos' })} cta="Follow foreign funds">
          <p className="text-[13px] text-muted">Foreign contributions reported in FCRA annual returns, by NGO and state.</p>
        </Card>
        <Card title="Parliament" value={questions && num(questions.total)} label="Lok Sabha questions on record"
          covers={covers('questions')} onOpen={() => setHash({ tab: 'legislative' })} cta="Attendance, questions, news">
          {ministries.length > 0 && <Spark values={ministries.map((m) => m.count)} labels={ministries.map((m) => `${m.ministry}: ${num(m.count)} questions`)} colour="rgb(var(--c-ink-2) / 0.55)" />}
          {ministries[0] && <p className="mt-1.5 text-[12px] text-faint">Most asked: {ministries[0].ministry}</p>}
        </Card>
      </div>
    </section>
  );
}
