import { formatCrore, plural } from '../../lib/format';
import AttendanceGap from '../ui/AttendanceGap';
import { useRajyaSabha, useStateCandidates, useStateLegislative, useStateNgoSummary } from '../../lib/queries';
import { STATUS_COLORS, statusLabel } from '../ngos/constants';
import { ErrorNote, SkeletonRows } from '../ui/Panel';

function Stat({ label, value, tone = 'text-ink' }) {
  return (
    <div>
      <strong className={`figure block text-[20px] font-semibold leading-tight ${tone}`}>{value}</strong>
      <span className="text-[12px] text-muted">{label}</span>
    </div>
  );
}

const ROW = 'py-2 border-b border-rule last:border-0 flex items-center justify-between gap-3 text-[13px]';
const LIST = 'flex flex-col max-h-[240px] overflow-y-auto pr-1';
const STATS = 'grid grid-cols-2 gap-x-4 gap-y-3 pb-4 border-b border-rule';
const LABEL = 'text-[12px] font-semibold text-muted mb-1';

function Loading() {
  return <SkeletonRows rows={5} />;
}

function Failed() {
  return <ErrorNote>Could not load this panel.</ErrorNote>;
}

export function CandidatesPanel({ state, summary, house = 'Lok Sabha', noun = 'Candidates', onOpenCandidate }) {
  const { data, isLoading, isError } = useStateCandidates(state, house);
  const s = summary || { candidate_count: 0, total_assets: 0, total_cases: 0, candidates_with_cases: 0 };
  const rows = data?.data || [];

  return (
    <div className="flex flex-col gap-4 flex-1">
      <div className={STATS}>
        <Stat label={noun} value={s.candidate_count.toLocaleString('en-IN')} />
        <Stat label="Total declared assets" value={formatCrore(s.total_assets, 0)}  />
        <Stat label="With declared criminal cases" value={`${s.candidates_with_cases} (${s.candidate_count ? ((100 * s.candidates_with_cases) / s.candidate_count).toFixed(0) : 0}%)`} tone="text-neg" />
        <Stat label="Cases declared (total)" value={s.total_cases.toLocaleString('en-IN')}  />
      </div>
      <div className="flex-1">
        <h3 className={LABEL}>Highest declared assets</h3>
        {isLoading ? <Loading /> : isError ? <Failed /> : (
          <div className={LIST}>
            {rows.length === 0 ? (
              <div className="text-center text-[13px] text-muted py-4">No {noun === "Candidates" ? "candidates" : noun} imported for this state (source: MyNeta).</div>
            ) : rows.map((c) => (
              <button key={c.id} onClick={() => onOpenCandidate?.(c.id)} className={`${ROW} w-full text-left group`}>
                <div>
                  <span className="font-semibold text-ink block truncate max-w-[200px] group-hover:underline">
                    {c.name}{c.is_winner && house === 'Lok Sabha' && <span className="ml-1.5 text-[11px] font-semibold text-pos">Won</span>}
                  </span>
                  <span className="text-[12px] text-muted">{c.constituency} · {c.party_name}</span>
                </div>
                <div className="text-right">
                  <span className="num text-ink font-semibold block">{formatCrore(c.assets)}</span>
                  <span className={`text-[12px] ${c.criminal_cases ? 'text-neg' : 'text-faint'}`}>{plural(c.criminal_cases, 'case')} declared</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function NgoPanel({ state }) {
  const { data: s, isLoading, isError } = useStateNgoSummary(state);
  if (isLoading) return <Loading />;
  if (isError || !s) return <Failed />;
  const verified = ['Active', 'Suspended', 'Cancelled'].reduce((n, k) => n + (s.status_counts[k] || 0), 0);

  return (
    <div className="flex flex-col gap-4 flex-1">
      <div className={STATS}>
        <Stat label="NGOs" value={s.ngos_count.toLocaleString('en-IN')} />
        <Stat label="Foreign contributions" value={formatCrore(s.total_funding)}  />
        <Stat label="Annual returns" value={s.total_donations.toLocaleString('en-IN')}  />
        <Stat label="Registration status" 
          value={verified === 0 ? 'Unverified' : `${s.status_counts.Suspended || 0} susp. / ${s.status_counts.Cancelled || 0} canc.`} />
      </div>
      <div className="flex-1">
        <h3 className={LABEL}>Largest recipients</h3>
        <div className={LIST}>
          {s.top_ngos.length === 0 ? (
            <div className="text-center text-[13px] text-muted py-4">No NGOs in this state.</div>
          ) : s.top_ngos.map((n) => (
            <div key={n.id} className={ROW}>
              <div>
                <span className="font-semibold text-ink block truncate max-w-[200px]" title={n.name}>{n.name}</span>
                <span className="text-[12px] text-faint">FCRA {n.fcra_registration_number}</span>
              </div>
              <div className="text-right">
                <span className="num text-ink font-semibold block">{formatCrore(n.total_foreign_funding)}</span>
                <span className={`inline-block px-1.5 text-[12px] font-bold rounded border ${STATUS_COLORS[n.registration_status]}`}>
                  {statusLabel(n.registration_status)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const BILL_COLORS = {
  Passed: 'bg-pos-soft border-pos/30 text-pos',
  Introduced: 'bg-subtle border-rule text-ink-2',
  Pending: 'bg-subtle border-rule text-muted',
};

export function LegislativePanel({ state, onOpenMp, onOpenRs }) {
  const { data: s, isLoading, isError } = useStateLegislative(state);
  const { data: rs } = useRajyaSabha();
  const rsMembers = (rs?.data || []).filter((m) => m.state === state);
  if (isLoading) return <Loading />;
  if (isError || !s) return <Failed />;

  return (
    <div className="flex flex-col gap-4 flex-1">
      <div className={STATS}>
        <Stat label="Lok Sabha MPs" value={s.total_mps} />
        <Stat label="Rajya Sabha" value={rsMembers.length} />
        <Stat label="Private member bills" value={s.total_bills}  />
      </div>
      <div>
        <h3 className={LABEL}>MPs</h3>
        <div className={LIST}>
          {s.mps.length === 0 ? <div className="text-center text-[13px] text-muted py-4">No MPs for this state.</div> : s.mps.map((mp) => (
            <div key={mp.id} className={ROW}>
              <div>
                <button onClick={() => onOpenMp?.(mp.id)} className="text-ink hover:underline font-semibold block truncate max-w-[200px] text-left" title={mp.mp_name}>{mp.mp_name}</button>
                <span className="text-[12px] text-muted">{mp.constituency} · {mp.party_name}</span>
              </div>
              <div className="text-right">
                {mp.attendance_pct != null
                  ? <span className="num text-ink block">{`${mp.attendance_pct.toFixed(1)}% attendance`}</span>
                  : <AttendanceGap className="block max-w-[17rem] ml-auto" />}
                <span className="text-[12px] text-faint">{mp.debates_count} debates · {mp.questions_count} questions</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      {rsMembers.length > 0 && (
        <div>
          <h3 className={LABEL}>Rajya Sabha members</h3>
          <div className={LIST}>
            {rsMembers.map((m) => (
              <div key={m.id} className={ROW}>
                <button onClick={() => onOpenRs?.(m.id)} className="text-ink hover:underline font-semibold truncate max-w-[220px] text-left" title={m.name}>
                  {m.name}{m.is_minister ? ' · Minister' : ''}
                </button>
                <span className="text-[12px] text-faint flex-shrink-0">{m.party_id || m.party} · until {m.term_end?.slice(0, 4)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <h3 className={LABEL}>Private member bills</h3>
        <div className={LIST}>
          {s.bills.length === 0 ? <div className="text-center text-[13px] text-muted py-4">No bills from this state's MPs.</div> : s.bills.map((bill) => (
            <a key={bill.id} href={bill.official_url} target="_blank" rel="noopener noreferrer" className={`${ROW} items-start group`}>
              <div className="min-w-0">
                <span className="font-semibold text-ink block group-hover:underline" title={bill.bill_title}>{bill.bill_title}</span>
                <span className="text-[12px] text-faint block mt-0.5">Introduced by {bill.introduced_by}</span>
              </div>
              <span className={`flex-shrink-0 px-1.5 py-0.5 text-[12px] font-bold rounded border ${BILL_COLORS[bill.current_status] || BILL_COLORS.Pending}`}>
                {bill.current_status}
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
