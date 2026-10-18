import { useState } from 'react';
import { Download, ExternalLink, Search } from 'lucide-react';
import { apiUrl } from '../../api';
import { fiscalYear, formatInr } from '../../lib/format';
import { useDebounced, useNgoDonations } from '../../lib/queries';
import Pagination from '../ui/Pagination';
import SourceNote from '../ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from '../ui/Panel';
import { FISCAL_YEARS } from './constants';

const LIMIT = 25;

export default function NgoLedger({ onOpenNgo }) {
  const [search, setSearch] = useState('');
  const [year, setYear] = useState('');
  const [offset, setOffset] = useState(0);
  const query = useDebounced(search.trim());
  const { data, isLoading, isError, isFetching, refetch } = useNgoDonations({ search: query, year, limit: LIMIT, offset });
  const rows = data?.data || [];

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader title="Annual returns" description="The foreign contribution each NGO declared for each fiscal year, largest first."
        actions={<button onClick={() => window.open(apiUrl('/api/v1/ngo-donations', { export_csv: true, search: query, year }))} className={BUTTON}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
        </button>} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" placeholder="NGO name or FCRA number" aria-label="Search returns" value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }} className={`${INPUT} pl-9`} />
        </div>
        <select value={year} onChange={(e) => { setYear(e.target.value); setOffset(0); }} className={INPUT} aria-label="Fiscal year">
          <option value="">All years</option>
          {FISCAL_YEARS.map((y) => <option key={y} value={y}>{fiscalYear(y)}</option>)}
        </select>
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>NGO</th>
              <th className={TH}>Fiscal year</th>
              <th className={`${TH} text-right`}>Declared</th>
              <th className={TH}><span className="sr-only">Source</span></th>
            </tr>
          </thead>
          <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
            {isLoading ? (
              <tr><td colSpan="4" className="px-3"><SkeletonRows rows={10} /></td></tr>
            ) : isError ? (
              <tr><td colSpan="4"><ErrorNote onRetry={refetch}>Could not load the returns.</ErrorNote></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan="4" className="py-10 text-center text-muted">No returns match these filters.</td></tr>
            ) : rows.map((don) => (
              <tr key={don.id} className="hover:bg-subtle/60">
                <td className={TD}>
                  <button onClick={() => onOpenNgo(don.ngo_id)} className="font-semibold text-ink text-left hover:underline">{don.ngo_name}</button>
                  <div className="text-[12px] text-faint">FCRA {don.fcra_registration_number}</div>
                </td>
                <td className={`${TD} num text-ink-2`}>{fiscalYear(don.year)}</td>
                <td className={`${TD} num text-right text-ink font-semibold whitespace-nowrap`}>{formatInr(don.amount)}</td>
                <td className={`${TD} text-right`}>
                  <a href={don.source_url} target="_blank" rel="noopener noreferrer" title={don.source_name}
                    className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                    Source <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="returns" onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={['fcra']} />
    </Panel>
  );
}
