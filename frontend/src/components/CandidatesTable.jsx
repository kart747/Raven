import { useEffect, useState } from 'react';
import { Download, ExternalLink, Search } from 'lucide-react';
import { apiUrl } from '../api';
import { formatInr } from '../lib/format';
import { useCandidateParties, useCandidates, useDebounced, useElections } from '../lib/queries';
import { STATES } from '../lib/states';
import Pagination from './ui/Pagination';
import SourceNote from './ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const LIMIT = 25;
const VIEWS = [
  { id: 'ls', label: 'Lok Sabha 2024 candidates', params: { house: 'Lok Sabha', election: 'Lok Sabha 2024' } },
  { id: 'mp', label: 'Winners (MPs)', params: { house: 'Lok Sabha', election: 'Lok Sabha 2024', winners_only: true } },
  { id: 'bye', label: 'By-elections', params: { house: 'Lok Sabha', election_prefix: 'Lok Sabha by-election' } },
  { id: 'mla', label: 'MLAs (latest election)', params: { house: 'Vidhan Sabha' } },
];

export default function CandidatesTable({ initialFilterState, onOpenCandidate }) {
  const [view, setView] = useState('ls');
  const [election, setElection] = useState('');
  const [search, setSearch] = useState('');
  const [party, setParty] = useState('');
  const [state, setState] = useState(initialFilterState || '');
  const [sortBy, setSortBy] = useState('');
  const [offset, setOffset] = useState(0);

  useEffect(() => { setState(initialFilterState || ''); setOffset(0); }, [initialFilterState]);

  const { data: elections = [] } = useElections();
  const assemblies = elections.filter((e) => e.house === 'Vidhan Sabha');

  const query = useDebounced(search.trim());
  const filters = {
    ...VIEWS.find((v) => v.id === view).params,
    ...(view === 'mla' ? { election } : {}),
    search: query, party_id: party, state, sort_by: sortBy,
  };
  const { data, isLoading, isError, isFetching, refetch } = useCandidates({ ...filters, limit: LIMIT, offset });
  const { house, winners_only: winnersOnly, election: electionFilter, election_prefix: electionPrefix } = filters;
  const { data: parties = [] } = useCandidateParties({
    house, winners_only: winnersOnly, election: electionFilter, election_prefix: electionPrefix,
  });
  const rows = data?.data || [];
  const update = (setter) => (e) => { setter(e.target.value); setOffset(0); };

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader
        title="Candidate affidavits"
        description={<>
          Assets, liabilities, education and pending criminal cases as each candidate declared them in their nomination
          papers, compiled by ADR on MyNeta. Cases are declared by the candidate and are not convictions.
        </>}
        actions={<button onClick={() => window.open(apiUrl('/api/v1/candidates', { ...filters, export_csv: true }))} className={BUTTON}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
        </button>} />

      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Which candidates" value={view} onChange={(id) => { setView(id); setOffset(0); }} options={VIEWS.map((v) => [v.id, v.label])} />
        {view === 'mla' && (
          <select value={election} onChange={update(setElection)} className={`${INPUT} w-auto py-1.5`} aria-label="Assembly">
            <option value="">All assemblies ({assemblies.length})</option>
            {assemblies.map((e) => <option key={e.election} value={e.election}>{e.election} · {e.count} MLAs</option>)}
          </select>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" placeholder="Name or constituency" aria-label="Search name or constituency" value={search} onChange={update(setSearch)}
            className={`${INPUT} pl-9`} />
        </div>
        <select value={state} onChange={update(setState)} className={INPUT} aria-label="State">
          <option value="">All states</option>
          {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={party} onChange={update(setParty)} className={INPUT} aria-label="Party">
          <option value="">All parties</option>
          {parties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.count})</option>)}
        </select>
        <select value={sortBy} onChange={update(setSortBy)} className={INPUT} aria-label="Sort">
          <option value="">Sort by name</option>
          <option value="assets">Assets, highest first</option>
          <option value="criminal_cases">Declared cases, most first</option>
        </select>
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Candidate</th>
              <th className={TH}>Seat</th>
              <th className={TH}>Education</th>
              <th className={`${TH} text-right`}>Cases</th>
              <th className={`${TH} text-right`}>Assets</th>
              <th className={`${TH} text-right`}>Liabilities</th>
              <th className={TH}><span className="sr-only">Source</span></th>
            </tr>
          </thead>
          <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
            {isLoading ? (
              <tr><td colSpan="7" className="px-3"><SkeletonRows rows={10} /></td></tr>
            ) : isError ? (
              <tr><td colSpan="7"><ErrorNote onRetry={refetch}>Could not load candidates.</ErrorNote></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan="7" className="py-10 text-center text-muted">No candidates match these filters.</td></tr>
            ) : rows.map((c) => (
              <tr key={c.id} className="hover:bg-subtle/60">
                <td className={TD}>
                  <button onClick={() => onOpenCandidate?.(c.id)} className="font-semibold text-ink text-left hover:underline">{c.name}</button>
                  {c.is_winner && <span className="ml-2 text-[11px] font-semibold text-pos">Won</span>}
                  <div className="text-[12px] text-muted">{c.party_name}</div>
                </td>
                <td className={TD}>
                  <div className="text-ink-2">{c.constituency}</div>
                  <div className="text-[12px] text-faint">{c.state} · {c.election || c.year}</div>
                </td>
                <td className={`${TD} text-ink-2`}>{c.education}</td>
                <td className={`${TD} num text-right ${c.criminal_cases > 0 ? 'text-neg font-semibold' : 'text-faint'}`}>{c.criminal_cases}</td>
                <td className={`${TD} num text-right text-ink font-semibold whitespace-nowrap`}>{formatInr(c.assets)}</td>
                <td className={`${TD} num text-right text-muted whitespace-nowrap`}>{formatInr(c.liabilities)}</td>
                <td className={`${TD} text-right`}>
                  <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline">
                    MyNeta <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="candidates" onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={[view === 'mla' ? 'mlas' : 'candidates']} />
    </Panel>
  );
}
