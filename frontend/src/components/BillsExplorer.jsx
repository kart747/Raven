import { useState } from 'react';
import { Download, ExternalLink, Search } from 'lucide-react';
import { apiUrl } from '../api';
import { day, num } from '../lib/format';
import { useBills, useDebounced } from '../lib/queries';
import { billProgress } from './LatestInParliament';
import Pagination from './ui/Pagination';
import SourceNote from './ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const LIMIT = 25;
const STAGES = [['', 'All'], ['law', 'Became law'], ['passed', 'Passed a house'], ['pending', 'Pending'], ['ended', 'Withdrawn or defeated']];
const TYPES = [['', 'All bills'], ['Government', 'Government'], ['Private Member', "Private members'"]];

/** Every bill introduced in either house since the 18th Lok Sabha first sat, from sansad.in. */
export default function BillsExplorer({ onOpenEntity }) {
  const [stage, setStage] = useState('');
  const [type, setType] = useState('Government');
  const [house, setHouse] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const words = useDebounced(search.trim());
  const params = { stage, bill_type: type, house, search: words };
  const { data, isLoading, isError, isFetching, refetch } = useBills({ ...params, limit: LIMIT, offset });
  const rows = data?.data || [];
  const counts = data?.counts;
  const set = (setter) => (v) => { setter(v); setOffset(0); };

  return (
    <Panel id="bills" className="flex flex-col gap-5 scroll-mt-24">
      <PanelHeader title="Bills since June 2024"
        description="Every bill introduced in the Lok Sabha or the Rajya Sabha since the 18th Lok Sabha first sat, with how far it has got and its text on sansad.in. Private members' bills are introduced by MPs who are not ministers; few are ever debated."
        actions={<button onClick={() => window.open(apiUrl('/api/v1/parliament/bills', { ...params, export_csv: true }))} className={BUTTON}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
        </button>} />

      <div className="flex flex-wrap gap-3">
        <Segmented label="Type" value={type} onChange={set(setType)} options={TYPES} />
        <Segmented label="Stage" value={stage} onChange={set(setStage)}
          options={STAGES.map(([id, label]) => [id, counts ? `${label} (${num(counts[id || 'all'])})` : label])} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" placeholder="Words in the title" aria-label="Words in the bill's title" value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }} className={`${INPUT} pl-9`} />
        </div>
        <select value={house} onChange={(e) => set(setHouse)(e.target.value)} className={INPUT} aria-label="House introduced in">
          <option value="">Introduced in either house</option>
          <option value="Lok Sabha">Introduced in the Lok Sabha</option>
          <option value="Rajya Sabha">Introduced in the Rajya Sabha</option>
        </select>
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Introduced</th>
              <th className={TH}>Bill</th>
              <th className={TH}>Progress</th>
              <th className={TH}><span className="sr-only">Text</span></th>
            </tr>
          </thead>
          <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
            {isLoading ? (
              <tr><td colSpan="4" className="px-3"><SkeletonRows rows={8} /></td></tr>
            ) : isError ? (
              <tr><td colSpan="4"><ErrorNote onRetry={refetch}>Could not load bills.</ErrorNote></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan="4" className="py-10 text-center text-muted">No bills match.</td></tr>
            ) : rows.map((b) => (
              <tr key={b.id} className="hover:bg-subtle/60">
                <td className={`${TD} num text-muted whitespace-nowrap`}>{day(b.introduced_on)}</td>
                <td className={TD}>
                  <div className="text-ink font-semibold leading-snug">{b.title}</div>
                  <div className="text-[12px] text-faint">
                    {b.type === 'Government' ? `Government · ${b.ministry || 'ministry not given'}` : <>
                      Private member{b.introduced_by && <>{' · '}{(b.mp_id != null || b.member_id != null) && onOpenEntity
                        ? <button className="link" onClick={() => onOpenEntity(b.mp_id != null ? { kind: 'mp', ref: b.mp_id } : { kind: 'rs', ref: b.member_id })}>{b.introduced_by}</button>
                        : b.introduced_by}</>}
                    </>}
                    {' · '}{b.house}
                  </div>
                </td>
                <td className={`${TD} text-[12px] text-ink-2 min-w-[14rem]`}>
                  {b.assented_on ? <span className="font-semibold text-ink">Law{b.act_number ? `: Act ${b.act_number}` : ''}</span> : b.status}
                  <div className="text-faint">{billProgress(b, { act: false }).replace(/^Introduced in the [^·]+· ?/, '') || 'Introduced'}</div>
                </td>
                <td className={`${TD} text-right`}>
                  {(b.passed_url || b.text_url) && (
                    <a href={b.passed_url || b.text_url} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                      Text <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="bills" onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={['parliament_bills']} />
    </Panel>
  );
}
