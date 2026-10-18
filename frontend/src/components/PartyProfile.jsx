import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisCrore, fiscalYear, formatCrore, plural } from '../lib/format';
import { partyColour } from '../lib/parties';
import { usePartyProfile } from '../lib/queries';
import InTheNews from './live/InTheNews';
import ProfileSheet, { CHART_AXIS, ChartTip, SHEET_ROW, SheetFigures, SheetSection } from './ui/ProfileSheet';

const share = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : '—');

export default function PartyProfile({ partyId, onClose, onOpenDonor, onOpenCandidate, onOpenRs }) {
  const { data: p, isLoading, isError, refetch } = usePartyProfile(partyId);
  if (!partyId) return null;
  const years = p ? p.bonds.by_fiscal_year.map((y) => ({ fy: fiscalYear(y.year), crore: y.amount / 1e7, amount: y.amount, count: y.count })) : [];

  return (
    <ProfileSheet onClose={onClose} width="max-w-5xl" isLoading={isLoading} isError={isError || (!isLoading && !p)} onRetry={refetch}
      errorText="Could not load this party."
      kicker={<span className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: partyColour(partyId) }} aria-hidden="true" />Party · {partyId}</span>}
      title={p?.name}>
      {p && <>
        <SheetFigures items={[
          { label: 'Electoral bonds received', value: p.bonds.total ? formatCrore(p.bonds.total, 0) : '—', sub: p.bonds.count ? `${p.bonds.count.toLocaleString('en-IN')} bonds` : 'None recorded' },
          { label: 'Lok Sabha 2024 seats won', value: p.lok_sabha_2024.winners, sub: `of ${p.lok_sabha_2024.candidates} candidates` },
          { label: 'Sitting MLAs', value: p.assemblies.mlas.toLocaleString('en-IN'), sub: `${p.assemblies.by_state.length} assemblies` },
          { label: 'Rajya Sabha members', value: p.rajya_sabha.members, sub: p.parliament.avg_attendance_pct != null ? `Lok Sabha MPs' attendance ${p.parliament.avg_attendance_pct}%` : undefined },
        ]} />

        {p.bonds.count > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <SheetSection title="Bonds encashed each year"
              note={`₹ crore, by fiscal year.${p.bonds.undisclosed_purchaser_amount > 0
                ? ` ${formatCrore(p.bonds.undisclosed_purchaser_amount)} came from bonds whose purchaser the disclosure does not name.` : ''}`}>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={years} margin={{ top: 20, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="rgb(var(--c-rule))" vertical={false} />
                    <XAxis dataKey="fy" tick={CHART_AXIS} tickLine={false} axisLine={{ stroke: 'rgb(var(--c-rule-strong))' }} tickFormatter={(l) => l.replace('FY', '')} />
                    <YAxis tick={CHART_AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={axisCrore} />
                    <Tooltip cursor={{ fill: 'rgb(var(--c-subtle))' }} content={(t) => <ChartTip {...t} render={(d) => (
                      <><div className="font-semibold text-ink">{d.fy}</div><div className="num">{formatCrore(d.amount)} · {d.count.toLocaleString('en-IN')} bonds</div></>
                    )} />} />
                    <Bar dataKey="crore" fill={partyColour(partyId)} radius={[2, 2, 0, 0]} maxBarSize={48} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SheetSection>
            <SheetSection title="Largest identified purchasers">
              <ol className="max-h-60 overflow-y-auto pr-1">
                {p.bonds.top_purchasers.map((d, i) => (
                  <li key={d.id}>
                    <button onClick={() => onOpenDonor(d.id)} className={`${SHEET_ROW} group`}>
                      <span className="min-w-0 truncate"><span className="num text-faint mr-2">{i + 1}</span><span className="text-ink group-hover:underline">{d.name}</span></span>
                      <span className="num text-ink font-semibold flex-shrink-0">{formatCrore(d.amount)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </SheetSection>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <SheetSection title={`MPs elected in 2024 (${p.lok_sabha_2024.mps.length})`}
            note={`${share(p.lok_sabha_2024.candidates_declaring_cases, p.lok_sabha_2024.candidates)} of the party's 2024 candidates declared pending criminal cases; their average declared assets were ${formatCrore(p.lok_sabha_2024.avg_declared_assets)}.`}>
            {p.lok_sabha_2024.mps.length === 0 ? <p className="text-[13px] text-muted">None.</p> : (
              <div className="max-h-72 overflow-y-auto pr-1">
                {p.lok_sabha_2024.mps.map((m) => (
                  <button key={m.id} onClick={() => onOpenCandidate(m.id)} className={`${SHEET_ROW} group`}>
                    <span className="min-w-0"><span className="text-ink group-hover:underline">{m.name}</span> <span className="text-faint">· {m.constituency}, {m.state}</span></span>
                    <span className="num text-[12px] text-muted flex-shrink-0 whitespace-nowrap">
                      {formatCrore(m.assets, 1)}{m.criminal_cases > 0 && <span className="text-neg"> · {plural(m.criminal_cases, 'case')}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </SheetSection>
          <SheetSection title="MLAs by assembly"
            note={`${share(p.assemblies.mlas_declaring_cases, p.assemblies.mlas)} of the party's sitting MLAs declared pending criminal cases.`}>
            {p.assemblies.by_state.length === 0 ? <p className="text-[13px] text-muted">None.</p> : (
              <div className="max-h-72 overflow-y-auto pr-1">
                {p.assemblies.by_state.map((st) => (
                  <div key={st.election} className={SHEET_ROW}>
                    <span className="text-ink-2">{st.election}</span>
                    <span className="num text-muted">{st.mlas} MLAs</span>
                  </div>
                ))}
              </div>
            )}
          </SheetSection>
        </div>

        {p.rajya_sabha.members > 0 && (
          <SheetSection title={`Rajya Sabha members (${p.rajya_sabha.members})`}>
            <div className="max-h-60 overflow-y-auto pr-1 grid grid-cols-1 md:grid-cols-2 gap-x-8">
              {p.rajya_sabha.list.map((m) => (
                <button key={m.id} onClick={() => onOpenRs(m.id)} className={`${SHEET_ROW} group`}>
                  <span className="text-ink group-hover:underline truncate">{m.name}{m.is_minister ? ' · Minister' : ''}</span>
                  <span className="text-[12px] text-faint flex-shrink-0">{m.state}</span>
                </button>
              ))}
            </div>
          </SheetSection>
        )}

        <InTheNews kind="party" refId={p.id} />

        <ul className="text-[12px] text-faint list-disc pl-4 space-y-0.5">
          {p.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </>}
    </ProfileSheet>
  );
}
