import { useState } from 'react';
import { Download, ExternalLink, Search, X } from 'lucide-react';
import { apiUrl } from '../api';
import { num } from '../lib/format';
import {
  useDebounced, useQuestionMinistries, useQuestions, useQuestionStats, useRsQuestionMinistries, useRsQuestions, useRsQuestionStats,
} from '../lib/queries';
import { BarRow } from './DashboardStats';
import Pagination from './ui/Pagination';
import SourceNote from './ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, Subhead, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const LIMIT = 25;
const TERMS = [['', 'All since 2009'], [18, '18th (2024–)'], [17, '17th (2019–24)'], [16, '16th (2014–19)'], [15, '15th (2009–14)']];
// Rajya Sabha questions are grouped by the Lok Sabha term they were answered in, so the two houses line up
const PERIODS = [['', 'All since 2009'], [18, '2024–'], [17, '2019–24'], [16, '2014–19'], [15, '2009–14']];
const HOUSES = [['ls', 'Lok Sabha'], ['rs', 'Rajya Sabha']];

/** Search every question asked in either house since 2009; each row links to the official answer on sansad.in. */
export default function QuestionsExplorer({ onOpenEntity }) {
  const [house, setHouse] = useState('ls');
  const [lokSabha, setLokSabha] = useState('');
  const [search, setSearch] = useState('');
  const [ministry, setMinistry] = useState('');
  const [member, setMember] = useState('');
  const [offset, setOffset] = useState(0);

  const ls = house === 'ls';
  const lsStats = useQuestionStats(lokSabha, { enabled: ls });
  const rsStats = useRsQuestionStats(lokSabha, { enabled: !ls });
  const stats = (ls ? lsStats : rsStats).data;
  const { data: lsMinistries = [] } = useQuestionMinistries({ enabled: ls });
  const { data: rsMinistries = [] } = useRsQuestionMinistries({ enabled: !ls });
  const ministries = ls ? lsMinistries : rsMinistries;
  const words = useDebounced(search.trim());
  const asker = useDebounced(member.trim());
  const params = { lok_sabha: lokSabha, search: words, ministry, representative: asker };
  const lsRows = useQuestions({ ...params, limit: LIMIT, offset }, { enabled: ls });
  const rsRows = useRsQuestions({ ...params, limit: LIMIT, offset }, { enabled: !ls });
  const { data, isLoading, isError, isFetching, refetch } = ls ? lsRows : rsRows;
  const rows = data?.data || [];
  const update = (setter) => (e) => { setter(e.target.value); setOffset(0); };
  const filtered = search || ministry || member;
  const switchHouse = (h) => { setHouse(h); setMinistry(''); setOffset(0); };
  const csvPath = ls ? '/api/v1/questions' : '/api/v1/rajya-sabha/questions';

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader title="Questions in Parliament"
        description={<>
          {stats ? `${num(stats.total)} questions` : 'Questions'} asked in the {ls ? 'Lok Sabha' : 'Rajya Sabha'}
          {stats?.date_range?.[0] && ` between ${stats.date_range[0]} and ${stats.date_range[1]}`}, each linked to the official answer.
        </>}
        actions={<button onClick={() => window.open(apiUrl(csvPath, { ...params, export_csv: true }))} className={BUTTON}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
        </button>} />

      <div className="flex flex-wrap gap-3">
        <Segmented label="House" value={house} onChange={switchHouse} options={HOUSES} />
        <Segmented label={ls ? 'Lok Sabha' : 'Period'} value={lokSabha} onChange={(n) => { setLokSabha(n); setOffset(0); }}
          options={ls ? TERMS : PERIODS} />
      </div>

      {stats && stats.total > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7">
            <Subhead>Most-asked ministries</Subhead>
            <div className="mt-2">
              {stats.by_ministry.slice(0, 10).map((m) => (
                <BarRow key={m.ministry} label={m.ministry} value={m.count} max={stats.by_ministry[0].count} valueWidth="sm:w-16"
                  display={num(m.count)} title={`Show questions to ${m.ministry}`}
                  onClick={() => { setMinistry(m.ministry); setOffset(0); }} />
              ))}
            </div>
          </div>
          <div className="lg:col-span-5">
            <Subhead>Members who asked the most</Subhead>
            <ol className="mt-2">
              {stats.top_askers.map((a, i) => (
                <li key={a.representative}>
                  <button onClick={() => { setMember(a.representative); setOffset(0); }}
                    className="group w-full flex items-baseline gap-3 py-1.5 border-b border-rule text-[13px] text-left">
                    <span className="num w-5 text-right text-[12px] text-faint">{i + 1}</span>
                    <span className="flex-1 truncate text-ink group-hover:underline">{a.representative}</span>
                    {a.member_id != null && onOpenEntity && (
                      <span role="link" tabIndex={0} className="text-[12px] text-accent hover:underline"
                        onClick={(e) => { e.stopPropagation(); onOpenEntity({ kind: 'rs', ref: a.member_id }); }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onOpenEntity({ kind: 'rs', ref: a.member_id }); } }}>
                        Profile
                      </span>
                    )}
                    <span className="num text-muted">{num(a.count)}</span>
                  </button>
                </li>
              ))}
            </ol>
            {ls && <p className="text-[12px] text-faint mt-2">A joint question counts once for each member who asked it.</p>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" placeholder="Words in the question" aria-label="Words in the question" value={search} onChange={update(setSearch)}
            className={`${INPUT} pl-9`} />
        </div>
        <input type="search" placeholder="Member who asked" aria-label="Member who asked" value={member} onChange={update(setMember)} className={INPUT} />
        <select value={ministry} onChange={update(setMinistry)} className={INPUT} aria-label="Ministry">
          <option value="">All ministries</option>
          {ministries.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>
      {filtered && (
        <button onClick={() => { setSearch(''); setMinistry(''); setMember(''); setOffset(0); }} className="self-start inline-flex items-center gap-1 text-[13px] text-accent hover:underline">
          <X className="w-3.5 h-3.5" aria-hidden="true" /> Clear filters
        </button>
      )}

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Date</th>
              <th className={TH}>Question</th>
              <th className={TH}>Ministry</th>
              <th className={TH}>Asked by</th>
              <th className={TH}><span className="sr-only">Answer</span></th>
            </tr>
          </thead>
          <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
            {isLoading ? (
              <tr><td colSpan="5" className="px-3"><SkeletonRows rows={10} /></td></tr>
            ) : isError ? (
              <tr><td colSpan="5"><ErrorNote onRetry={refetch}>Could not load questions.</ErrorNote></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan="5" className="py-10 text-center text-muted">No questions match.</td></tr>
            ) : rows.map((q) => (
              <tr key={q.id} className="hover:bg-subtle/60">
                <td className={`${TD} num text-muted whitespace-nowrap`}>{q.date}</td>
                <td className={`${TD} text-ink`}>
                  {q.title}
                  {q.question_type === 'Starred' && <span className="ml-2 text-[11px] font-semibold text-warn" title="Starred questions are answered orally in the House">Starred</span>}
                </td>
                <td className={`${TD} text-muted`}>{q.ministry}</td>
                <td className={`${TD} text-ink-2`}>{q.representative}</td>
                <td className={`${TD} text-right`}>
                  {q.official_url ? (
                    <a href={q.official_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                      Answer <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : <span className="text-[12px] text-faint whitespace-nowrap" title="The source lists no document for this question">No link</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun={ls ? 'records, one per member who asked' : 'questions'} onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={[ls ? 'questions' : 'rajya_sabha_questions']} />
    </Panel>
  );
}
