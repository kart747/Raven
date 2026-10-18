import { useState } from 'react';
import { Download, ExternalLink, Search, X } from 'lucide-react';
import { apiUrl } from '../api';
import { num } from '../lib/format';
import { useDebounced, useQuestionMinistries, useQuestions, useQuestionStats } from '../lib/queries';
import { BarRow } from './DashboardStats';
import Pagination from './ui/Pagination';
import SourceNote from './ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, Subhead, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const LIMIT = 25;
const HOUSES = [['', 'All since 2009'], [18, '18th (2024–)'], [17, '17th (2019–24)'], [16, '16th (2014–19)'], [15, '15th (2009–14)']];

/** Search every Lok Sabha question since 2009; each row links to the official answer on sansad.in. */
export default function QuestionsExplorer() {
  const [lokSabha, setLokSabha] = useState('');
  const [search, setSearch] = useState('');
  const [ministry, setMinistry] = useState('');
  const [member, setMember] = useState('');
  const [offset, setOffset] = useState(0);

  const { data: stats } = useQuestionStats(lokSabha);
  const { data: ministries = [] } = useQuestionMinistries();
  const words = useDebounced(search.trim());
  const asker = useDebounced(member.trim());
  const params = { lok_sabha: lokSabha, search: words, ministry, representative: asker };
  const { data, isLoading, isError, isFetching, refetch } = useQuestions({ ...params, limit: LIMIT, offset });
  const rows = data?.data || [];
  const update = (setter) => (e) => { setter(e.target.value); setOffset(0); };
  const filtered = search || ministry || member;

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader title="Lok Sabha questions"
        description={<>
          {stats ? `${num(stats.total)} questions` : 'Questions'} asked by MPs
          {stats?.date_range?.[0] && ` between ${stats.date_range[0]} and ${stats.date_range[1]}`}, each linked to the official answer.
        </>}
        actions={<button onClick={() => window.open(apiUrl('/api/v1/questions', { ...params, export_csv: true }))} className={BUTTON}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
        </button>} />

      <Segmented label="Lok Sabha" value={lokSabha} onChange={(n) => { setLokSabha(n); setOffset(0); }} options={HOUSES} className="self-start" />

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
                    <span className="num text-muted">{num(a.count)}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="text-[12px] text-faint mt-2">A joint question counts once for each member who asked it.</p>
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
                  <a href={q.official_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                    Answer <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="questions" onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={['questions']} />
    </Panel>
  );
}
