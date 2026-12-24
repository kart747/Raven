import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { day, num, plural } from '../lib/format';
import { useParliamentLatest } from '../lib/queries';
import { BarRow } from './DashboardStats';
import { EmptyNote, ErrorNote, Panel, PanelHeader, Segmented, Skeleton, SkeletonRows, Subhead } from './ui/Panel';
import SourceNote from './ui/SourceNote';

const HOUSES = [['lok_sabha', 'Lok Sabha'], ['rajya_sabha', 'Rajya Sabha']];

/** "20 Jul – 13 Aug 2026", or one date when a session sat for a day */
const span = (start, end) => (start === end ? day(start) : `${day(start, { year: start.slice(0, 4) !== end.slice(0, 4) })} – ${day(end)}`);

/** How far a bill has got, in the order it happened. */
export function billProgress(b, { act = true } = {}) {
  const steps = [];
  if (b.introduced_on) steps.push(`Introduced in the ${b.house} ${day(b.introduced_on)}`);
  if (b.passed_lok_sabha_on) steps.push(`passed by the Lok Sabha ${day(b.passed_lok_sabha_on)}`);
  if (b.passed_rajya_sabha_on) steps.push(`by the Rajya Sabha ${day(b.passed_rajya_sabha_on)}`);
  if (b.assented_on) steps.push(`assented ${day(b.assented_on)}${act && b.act_number ? `, Act ${b.act_number}` : ''}`);
  return steps.join(' · ');
}

function Figure({ value, label }) {
  return (
    <div className="py-4 sm:px-5 first:pl-0">
      <div className="figure text-[26px] sm:text-[30px] font-semibold leading-none">{value}</div>
      <div className="mt-2 text-[13px] text-ink-2">{label}</div>
    </div>
  );
}

function BillList({ bills, empty, initial = 5 }) {
  const [all, setAll] = useState(false);
  if (!bills.length) return <p className="py-3 text-[13px] text-muted">{empty}</p>;
  const shown = all ? bills : bills.slice(0, initial);
  return (
    <>
    <ul className="mt-1">
      {shown.map((b) => (
        <li key={b.id} className="py-2.5 border-b border-rule last:border-0">
          <a href={b.passed_url || b.text_url || b.source_url} target="_blank" rel="noopener noreferrer"
            className="text-[14px] font-semibold text-ink leading-snug hover:underline">{b.title}</a>
          <div className="mt-0.5 text-[12px] text-muted">
            {b.type === 'Government' ? b.ministry : `Private member's bill${b.introduced_by ? `, ${b.introduced_by}` : ''}`}
          </div>
          <div className="text-[12px] text-faint">{billProgress(b)}</div>
        </li>
      ))}
    </ul>
    {bills.length > shown.length && (
      <button onClick={() => setAll(true)} className="mt-2 text-[13px] text-accent hover:underline">Show all {bills.length}</button>
    )}
    </>
  );
}

function Asker({ person, kind, onOpenEntity }) {
  const ref = kind === 'mp' ? person.mp_id : person.member_id;
  if (ref == null || !onOpenEntity) return <span>{person.name}</span>;
  return <button onClick={() => onOpenEntity({ kind, ref })} className="link">{person.name}</button>;
}

/** The calendar gives a session's whole list of sitting days, so while it is on some are still to come. */
const sittings = (s) => (s?.sitting_days ? `, ${s.sitting_days} sittings${s.sitting_now ? ' planned' : ''}` : '');

/** The latest session of each house, read from sansad.in: when it sat, what was asked and which bills moved. */
export default function LatestInParliament({ onOpenEntity, onShowBills }) {
  const { data, isLoading, isError, refetch } = useParliamentLatest();
  const [house, setHouse] = useState('lok_sabha');

  if (isError) return <Panel><ErrorNote onRetry={refetch}>Could not load the latest session.</ErrorNote></Panel>;
  if (isLoading) {
    return (
      <Panel aria-busy="true">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-3.5 w-96 max-w-full mt-3" />
        <SkeletonRows rows={6} className="mt-6" />
      </Panel>
    );
  }
  const ls = data?.lok_sabha;
  const rs = data?.rajya_sabha;
  const bills = data?.bills;
  if (!ls && !rs) {
    return (
      <Panel>
        <PanelHeader title="Latest session" />
        <EmptyNote>No session records yet. They are read from sansad.in by <code>python -m app.cli ingest-parliament</code>.</EmptyNote>
      </Panel>
    );
  }

  const sittingNow = [ls, rs].some((h) => h?.session.sitting_now);
  const sameDates = ls && rs && ls.session.start === rs.session.start && ls.session.end === rs.session.end;
  const when = sameDates
    ? `${sittingNow ? 'Both houses have been sitting since' : 'Both houses last sat'} ${sittingNow ? day(ls.session.start) : span(ls.session.start, ls.session.end)}`
    : [ls && `the Lok Sabha ${span(ls.session.start, ls.session.end)}`, rs && `the Rajya Sabha ${span(rs.session.start, rs.session.end)}`]
      .filter(Boolean).join('; ');
  const sessionNames = [ls && `Lok Sabha session ${ls.session.number} of the ${ls.session.lok_sabha}th Lok Sabha`,
    rs && `Rajya Sabha session ${rs.session.number}`].filter(Boolean).join(', ');
  const current = house === 'lok_sabha' ? ls : rs;
  const kind = house === 'lok_sabha' ? 'mp' : 'rs';
  const passedOnly = (bills?.passed || []).filter((b) => !b.assented_on);
  // Bills that became law are listed once, on the left; the right column has the rest
  const notYetLaw = (bills?.introduced_government || []).filter((b) => !b.assented_on && !passedOnly.some((p) => p.id === b.id));

  return (
    <Panel className="flex flex-col gap-6">
      <PanelHeader title={sittingNow ? 'Parliament is sitting' : 'Latest session'}
        description={<>
          {sameDates ? when : `Parliament last sat: ${when}`} ({sessionNames}). Questions, bills and dates are read directly
          from sansad.in{data.loaded ? `, last on ${day(data.loaded)}` : ''}; each links to the official record.
        </>} />

      <section aria-label="Latest session figures" className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 border-y border-rule lg:divide-x divide-rule">
        <Figure value={ls ? num(ls.questions) : '—'} label={`Questions in the Lok Sabha${sittings(ls?.session)}`} />
        <Figure value={rs ? num(rs.questions) : '—'} label={`Questions in the Rajya Sabha${sittings(rs?.session)}`} />
        <Figure value={num(bills?.introduced_government.length ?? 0)} label="Government bills introduced" />
        <Figure value={num(bills?.became_law.length ?? 0)} label={`Bills that became law since ${day(bills?.from, { year: false })}`} />
      </section>

      {bills && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div>
            <Subhead>Became law</Subhead>
            <p className="text-[12px] text-faint">Assented to by the President since {day(bills.from)}.</p>
            <BillList bills={bills.became_law} empty="No bills assented to yet." />
            {passedOnly.length > 0 && <>
              <Subhead className="mt-5">Passed, not yet law</Subhead>
              <BillList bills={passedOnly} empty="" />
            </>}
          </div>
          <div>
            <Subhead>Introduced this session, not yet law</Subhead>
            <p className="text-[12px] text-faint">
              Government bills introduced in either house, {span(bills.from, bills.to)}.
              {bills.introduced_private > 0 && <> Members also introduced {plural(bills.introduced_private, "private member's bill", "private members' bills")}.</>}
            </p>
            <BillList bills={notYetLaw} empty="None: every government bill introduced this session has become law." />
            {onShowBills && (
              <button onClick={onShowBills} className="mt-3 text-[13px] text-accent hover:underline">All bills since June 2024</button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-4 border-t border-rule pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Subhead>Questions this session</Subhead>
          <Segmented label="House" value={house} onChange={setHouse} options={HOUSES.filter(([id]) => data[id])} />
        </div>
        {current && (current.questions === 0 ? <p className="text-[13px] text-muted">No answers published for this session yet.</p> : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7">
              <p className="text-[13px] text-muted">
                {num(current.questions)} questions from {num(current.members_asking)} members. Most asked about:
              </p>
              <div className="mt-2">
                {current.by_ministry.map((m) => (
                  <BarRow key={m.ministry || '—'} label={m.ministry || 'Ministry not given'} value={m.count}
                    max={current.by_ministry[0].count} display={num(m.count)} valueWidth="sm:w-14" />
                ))}
              </div>
            </div>
            <div className="lg:col-span-5">
              <p className="text-[13px] text-muted">Asked the most</p>
              <ol className="mt-1">
                {current.top_askers.map((a, i) => (
                  <li key={a.name} className="flex items-baseline gap-3 py-1.5 border-b border-rule text-[13px]">
                    <span className="num w-4 text-right text-[12px] text-faint">{i + 1}</span>
                    <span className="flex-1 min-w-0 truncate text-ink"><Asker person={a} kind={kind} onOpenEntity={onOpenEntity} /></span>
                    <span className="num text-muted">{num(a.count)}</span>
                  </li>
                ))}
              </ol>
              {house === 'lok_sabha' && <p className="text-[12px] text-faint mt-2">A joint question counts once for each member who asked it.</p>}
            </div>
          </div>
        ))}
        {current?.recent.length > 0 && (
          <div>
            <p className="text-[13px] text-muted">Answered last</p>
            <ul className="mt-1">
              {current.recent.map((q) => (
                <li key={q.id} className="flex items-baseline justify-between gap-4 py-2.5 border-b border-rule last:border-0">
                  <div className="min-w-0">
                    <div className="text-[14px] text-ink leading-snug">
                      {q.title}
                      {q.question_type === 'Starred' && <span className="ml-2 text-[11px] font-semibold text-warn" title="Starred questions are answered orally in the House">Starred</span>}
                    </div>
                    <div className="mt-0.5 text-[12px] text-faint">
                      {day(q.date)} · {q.ministry} ·{' '}
                      {q.askers.map((p, i) => (
                        <span key={p.name}>{i > 0 && ', '}<Asker person={p} kind={kind} onOpenEntity={onOpenEntity} /></span>
                      ))}
                    </div>
                  </div>
                  {q.official_url ? (
                    <a href={q.official_url} target="_blank" rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 text-[12px] text-accent hover:underline">
                      Answer <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : <span className="text-[12px] text-faint whitespace-nowrap" title="The source lists no document for this question">No link</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <SourceNote ids={['parliament_sessions', house === 'lok_sabha' ? 'questions' : 'rajya_sabha_questions', 'parliament_bills']} />
    </Panel>
  );
}
