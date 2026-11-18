import { ExternalLink } from 'lucide-react';
import { ATTENDANCE_NOT_RECORDED, ATTENDANCE_REASON, formatCrore } from '../lib/format';
import AttendanceGap from './ui/AttendanceGap';
import { useMpProfile } from '../lib/queries';
import InTheNews from './live/InTheNews';
import ProfileSheet, { SHEET_ROW, SheetFigures, SheetSection } from './ui/ProfileSheet';
import SourceNote, { DataEndsNotice } from './ui/SourceNote';
import { TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

/** One Lok Sabha MP: affidavit (MyNeta) + parliamentary record (Lok Sabha via Vonter). */
export default function MpProfile({ mpId, onClose, onOpenParty }) {
  const { data: m, isLoading, isError, refetch } = useMpProfile(mpId);
  if (mpId == null) return null;
  const change = m?.asset_change_since_2019;

  return (
    <ProfileSheet onClose={onClose} isLoading={isLoading} isError={isError || (!isLoading && !m)} onRetry={refetch} errorText="Could not load this MP."
      kicker="Member of Parliament · 18th Lok Sabha" title={m?.name}
      subtitle={m && <>
        {m.constituency}, {m.state} ·{' '}
        {m.party_id ? <button onClick={() => onOpenParty(m.party_id)} className="link">{m.party}</button> : m.party}
      </>}>
      {m && <>
        <DataEndsNotice id="mp_activity" title="Attendance, debates, questions and bills here end on">
          They come from the Vonter dataset, built from sansad.in, whose latest update stops there.
        </DataEndsNotice>
        <SheetFigures items={[
          { label: 'Attendance', value: m.activity.attendance_pct != null ? `${m.activity.attendance_pct}%` : ATTENDANCE_NOT_RECORDED,
            sub: m.activity.attendance_pct != null ? undefined : ATTENDANCE_REASON },
          { label: 'Debates', value: m.activity.debates },
          { label: 'Questions (18th Lok Sabha)', value: m.activity.questions },
          { label: 'Private member bills', value: m.activity.private_member_bills },
        ]} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <SheetSection title="2024 affidavit">
            {m.affidavit ? (
              <dl>
                <div className={SHEET_ROW}><dt className="text-muted">Declared assets</dt><dd className="num text-ink font-semibold">{formatCrore(m.affidavit.assets)}</dd></div>
                {change && (
                  <div className={SHEET_ROW}>
                    <dt className="text-muted">Declared in 2019</dt>
                    <dd><a href={change.comparison_url} target="_blank" rel="noopener noreferrer" className="num text-ink-2 hover:underline">
                      {formatCrore(change.assets_2019)}{change.assets_2019
                        ? ` (${change.assets_2024 >= change.assets_2019 ? '+' : ''}${Math.round(100 * (change.assets_2024 - change.assets_2019) / change.assets_2019)}% since)`
                        : ''}
                    </a></dd>
                  </div>
                )}
                <div className={SHEET_ROW}><dt className="text-muted">Declared liabilities</dt><dd className="num text-ink-2">{formatCrore(m.affidavit.liabilities)}</dd></div>
                <div className={SHEET_ROW}><dt className="text-muted">Pending criminal cases declared</dt>
                  <dd className={`num ${m.affidavit.criminal_cases ? 'text-neg font-semibold' : 'text-ink-2'}`}>{m.affidavit.criminal_cases}</dd></div>
                <div className={SHEET_ROW}><dt className="text-muted">Education</dt><dd className="text-ink-2">{m.affidavit.education}</dd></div>
                <a href={m.affidavit.source_url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 mt-2 text-[13px]">
                  Full affidavit on MyNeta <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </dl>
            ) : <p className="text-[13px] text-muted">No linked affidavit. Raven shows an affidavit only when the name on it clearly matches this MP.</p>}
          </SheetSection>
          <SheetSection title="Questions by ministry" note={`${m.questions_total.toLocaleString('en-IN')} questions across the linked terms.`}>
            {m.questions_by_ministry.length ? (
              <ul>
                {m.questions_by_ministry.map((x) => (
                  <li key={x.ministry} className={SHEET_ROW}>
                    <span className="text-ink-2 truncate">{x.ministry}</span>
                    <span className="num text-muted">{x.count}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-[13px] text-muted">No questions found under this name.</p>}
          </SheetSection>
        </div>

        <InTheNews kind="mp" refId={m.id} />

        {m.career?.length > 0 && (
          <SheetSection title="Record by Lok Sabha">
            <div className={TABLE_WRAP}>
              <table className={TABLE}>
                <thead><tr>
                  <th className={TH}>Term</th><th className={TH}>Seat · party</th>
                  <th className={`${TH} text-right`}>Attendance</th><th className={`${TH} text-right`}>Debates</th>
                  <th className={`${TH} text-right`}>Questions</th><th className={`${TH} text-right`}>Bills</th>
                </tr></thead>
                <tbody>
                  {m.career.map((t) => (
                    <tr key={t.lok_sabha}>
                      <td className={`${TD} text-ink`}>{t.lok_sabha}th</td>
                      <td className={`${TD} text-ink-2`}>{t.constituency}<span className="text-faint"> · {t.party}</span></td>
                      <td className={`${TD} text-right num`}>{t.attendance_pct != null ? `${t.attendance_pct}%` : <AttendanceGap />}</td>
                      <td className={`${TD} text-right num`}>{t.debates ?? '—'}</td>
                      <td className={`${TD} text-right num`}>{t.questions ?? '—'}</td>
                      <td className={`${TD} text-right num`}>{t.private_member_bills ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SheetSection>
        )}

        {m.recent_questions.length > 0 && (
          <SheetSection title="Recent questions">
            <div className="max-h-72 overflow-y-auto pr-1">
              {m.recent_questions.map((q) => (
                <a key={q.id} href={q.official_url} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group`}>
                  <span><span className="text-ink group-hover:underline">{q.title}</span> <span className="text-faint">· {q.ministry}</span></span>
                  <span className="num text-[12px] text-faint flex-shrink-0">{q.date}</span>
                </a>
              ))}
            </div>
          </SheetSection>
        )}

        {m.bills.length > 0 && (
          <SheetSection title="Private member bills">
            {m.bills.map((b) => (
              <a key={b.official_url + b.title} href={b.official_url} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group`}>
                <span className="text-ink group-hover:underline">{b.title}</span><span className="text-[12px] text-faint flex-shrink-0">{b.status}</span>
              </a>
            ))}
          </SheetSection>
        )}

        <ul className="text-[12px] text-faint list-disc pl-4 space-y-0.5">
          {m.notes.map((n) => <li key={n}>{n}</li>)}
          <li><a href={m.activity.source_url} className="underline hover:text-ink" target="_blank" rel="noopener noreferrer">Activity source</a></li>
        </ul>
        <SourceNote ids={['mp_activity', 'questions', 'candidates']} />
      </>}
    </ProfileSheet>
  );
}
