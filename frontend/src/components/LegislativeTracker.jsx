import { useState } from 'react';
import { Download, ExternalLink, Search } from 'lucide-react';
import { apiUrl } from '../api';
import { ATTENDANCE_SHORT, attendanceBase, num } from '../lib/format';
import AttendanceGap from './ui/AttendanceGap';
import { useDebounced, useMpActivity, useMpActivityStats } from '../lib/queries';
import { STATES } from '../lib/states';
import BillsExplorer from './BillsExplorer';
import LatestInParliament from './LatestInParliament';
import QuestionsExplorer from './QuestionsExplorer';
import ParliamentNews from './live/ParliamentNews';
import Pagination from './ui/Pagination';
import SourceNote, { DataEndsNotice } from './ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, Segmented, Skeleton, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const LIMIT = 25;
const OUTLIERS = [['', 'All MPs'], ['low_attendance', 'Attendance below 50%'], ['top_debates', 'Most debates'], ['top_questions', 'Most questions']];
const SORTS = { attendance: 'Attendance', debates: 'Debates', questions: 'Questions', bills: 'Bills' };

function Figure({ value, label }) {
  return (
    <div className="py-4 sm:px-5 first:pl-0">
      <div className="figure text-[28px] sm:text-[32px] font-semibold leading-none">{value}</div>
      <div className="mt-2 text-[13px] text-ink-2">{label}</div>
    </div>
  );
}

/** A short ranked list of MPs with one figure each. */
function Ranked({ title, note, rows, value, onOpenMp }) {
  return (
    <Panel>
      <PanelHeader size="md" title={title} description={note} />
      {rows.length === 0 ? <p className="py-6 text-[13px] text-muted">None.</p> : (
        <ol className="mt-3 max-h-[300px] overflow-y-auto pr-1">
          {rows.map((mp, i) => (
            <li key={mp.id}>
              <button onClick={() => onOpenMp?.(mp.id)} className="group w-full text-left flex items-baseline gap-3 py-2 border-b border-rule text-[13px]">
                <span className="num w-4 text-right text-[12px] text-faint">{i + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate font-semibold text-ink group-hover:underline">{mp.mp_name}</span>
                  <span className="block truncate text-[12px] text-faint">{mp.constituency} · {mp.party_name}</span>
                </span>
                <span className="num text-ink-2 whitespace-nowrap">{value(mp)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Attendance({ pct, avg }) {
  if (pct == null) return <AttendanceGap className="block max-w-[17rem]" />;
  const low = pct < 50;
  return (
    <div className="w-36" title={`${pct}% of sittings; average ${avg?.toFixed(1)}%`}>
      <div className={`num text-[13px] ${low ? 'text-neg font-semibold' : 'text-ink'}`}>{Math.round(pct)}%</div>
      <div className="relative h-1.5 bg-subtle rounded-sm mt-1">
        <div className={`h-full rounded-sm ${low ? 'bg-neg' : 'bg-ink-2/60'}`} style={{ width: `${pct}%` }} />
        {avg != null && <div className="absolute -top-0.5 -bottom-0.5 w-px bg-ink" style={{ left: `${avg}%` }} aria-hidden="true" />}
      </div>
    </div>
  );
}

export default function LegislativeTracker({ onOpenMp, onOpenEntity }) {
  const { data: stats, isError: statsError, refetch: refetchStats } = useMpActivityStats();
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [party, setParty] = useState('');
  const [outlier, setOutlier] = useState('');
  const [sortBy, setSortBy] = useState('attendance');
  const [offset, setOffset] = useState(0);
  const query = useDebounced(search.trim());
  const filters = { search: query, state, party_name: party, outlier, sort_by: sortBy };
  const { data, isLoading, isError, isFetching, refetch } = useMpActivity({ ...filters, limit: LIMIT, offset });
  const rows = data?.data || [];
  const avg = stats?.national_average_attendance;
  const set = (setter) => (v) => { setter(v); setOffset(0); };

  const sortHeader = (key, align = 'text-right') => (
    <th className={`${TH} ${align}`} aria-sort={sortBy === key ? 'descending' : undefined}>
      <button onClick={() => set(setSortBy)(key)} className={`inline-flex items-center gap-1 hover:text-ink ${sortBy === key ? 'text-ink' : ''}`}>
        {SORTS[key]}<span className={`text-[10px] ${sortBy === key ? '' : 'invisible'}`} aria-hidden="true">▼</span>
      </button>
    </th>
  );

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">Parliament</h1>
        <p className="mt-2 text-[14px] text-muted max-w-3xl">
          The latest session of both houses and what the news says about Parliament today; every bill since June 2024;
          attendance, debates and private member bills for every member of the 18th Lok Sabha; every question asked in
          either house since 2009; and the sitting members of the Rajya Sabha. Questions of the current Lok Sabha, Rajya
          Sabha questions, bills and session dates are read directly from sansad.in. Attendance and debate counts come
          from sansad.in via the Vonter dataset, as do Lok Sabha questions before 2024.
        </p>
      </div>

      <LatestInParliament onOpenEntity={onOpenEntity}
        onShowBills={() => document.getElementById('bills')?.scrollIntoView({ behavior: 'smooth' })} />

      <ParliamentNews onOpenEntity={onOpenEntity} />

      <DataEndsNotice id="mp_activity" title="Attendance and debate counts below come from the Vonter dataset, whose records end on">
        Sittings after that are not counted yet. Questions, bills and session dates elsewhere on this page are read
        directly from sansad.in and are current.
      </DataEndsNotice>

      {statsError ? <ErrorNote onRetry={refetchStats}>Could not load the activity figures.</ErrorNote> : !stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-y border-rule py-5" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div key={i}><Skeleton className="h-8 w-28" /><Skeleton className="h-3.5 w-36 mt-3" /></div>)}
        </div>
      ) : (
        <>
          <section aria-label="Lok Sabha figures" className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 border-y border-rule lg:divide-x divide-rule">
            <Figure value={avg != null ? `${avg.toFixed(1)}%` : ATTENDANCE_SHORT}
              label={`Average attendance, MPs with a record (${attendanceBase(stats.attendance_recorded, stats.total_mps)})`} />
            <Figure value={num(stats.total_debates)} label="Debates taken part in" />
            <Figure value={num(stats.total_questions)} label="Questions asked" />
            <Figure value={num(stats.total_bills)} label="Private member bills introduced" />
          </section>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Ranked title="Lowest attendance" note="MPs present at fewer than half the sittings." rows={stats.low_attendance_outliers}
              value={(mp) => `${Math.round(mp.attendance_pct)}%`} onOpenMp={onOpenMp} />
            <Ranked title="Most debates" note="Debates each MP took part in." rows={stats.top_debates_outliers}
              value={(mp) => num(mp.debates_count)} onOpenMp={onOpenMp} />
            <Ranked title="Most questions" note="Questions each MP asked." rows={stats.top_questions_outliers}
              value={(mp) => num(mp.questions_count)} onOpenMp={onOpenMp} />
          </div>
          <SourceNote ids={['mp_activity']} className="-mt-3 border-t-0 pt-0" />
        </>
      )}

      <Panel className="flex flex-col gap-5">
        <PanelHeader title="Every MP's record"
          description="18th Lok Sabha. The line on each attendance bar marks the average. Select an MP for their full profile."
          actions={<button onClick={() => window.open(apiUrl('/api/v1/mp-activity', { ...filters, export_csv: true }))} className={BUTTON}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
          </button>} />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
            <input type="search" placeholder="MP or constituency" aria-label="Search MP or constituency" value={search}
              onChange={(e) => { setSearch(e.target.value); setOffset(0); }} className={`${INPUT} pl-9`} />
          </div>
          <select value={state} onChange={(e) => set(setState)(e.target.value)} className={INPUT} aria-label="State">
            <option value="">All states</option>
            {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={party} onChange={(e) => set(setParty)(e.target.value)} className={INPUT} aria-label="Party">
            <option value="">All parties</option>
            {(stats?.parties || []).map((p) => <option key={p.party} value={p.party}>{p.party} ({p.mps})</option>)}
          </select>
        </div>
        <Segmented label="Show" value={outlier} onChange={set(setOutlier)} options={OUTLIERS} className="self-start" />

        <div className={TABLE_WRAP}>
          <table className={TABLE}>
            <thead>
              <tr>
                <th className={TH}>MP</th>
                <th className={TH}>State</th>
                {sortHeader('attendance', 'text-left')}
                {sortHeader('debates')}
                {sortHeader('questions')}
                {sortHeader('bills')}
                <th className={TH}><span className="sr-only">Source</span></th>
              </tr>
            </thead>
            <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
              {isLoading ? (
                <tr><td colSpan="7" className="px-3"><SkeletonRows rows={10} /></td></tr>
              ) : isError ? (
                <tr><td colSpan="7"><ErrorNote onRetry={refetch}>Could not load MPs.</ErrorNote></td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan="7" className="py-10 text-center text-muted">No MPs match these filters.</td></tr>
              ) : rows.map((mp) => (
                <tr key={mp.id} className="hover:bg-subtle/60">
                  <td className={TD}>
                    <button onClick={() => onOpenMp?.(mp.id)} className="font-semibold text-ink text-left hover:underline">{mp.mp_name}</button>
                    <div className="text-[12px] text-faint">{mp.constituency} · {mp.party_name}</div>
                  </td>
                  <td className={`${TD} text-ink-2`}>{mp.state_represented}</td>
                  <td className={TD}><Attendance pct={mp.attendance_pct} avg={avg} /></td>
                  <td className={`${TD} num text-right text-ink-2`}>{mp.debates_count ?? '—'}</td>
                  <td className={`${TD} num text-right text-ink-2`}>{mp.questions_count ?? '—'}</td>
                  <td className={`${TD} num text-right text-ink-2`}>{mp.bills_introduced ?? '—'}</td>
                  <td className={`${TD} text-right`}>
                    <a href={mp.official_url} target="_blank" rel="noopener noreferrer" title="Vonter / India Representatives Activity (from sansad.in)"
                      className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                      Source <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="MPs" onChange={setOffset} fetching={isFetching && !isLoading} />
        <SourceNote ids={['mp_activity']} />
      </Panel>

      <BillsExplorer onOpenEntity={onOpenEntity} />

      <QuestionsExplorer onOpenEntity={onOpenEntity} />
    </div>
  );
}
