import { num } from '../../lib/format';
import { useLiveUnrest } from '../../lib/queries';
import { itemTime } from '../../lib/time';

const pct = (x) => `${(100 * x).toFixed(x < 0.1 ? 1 : 0)}%`;

/** Why the desk is showing, in the API's own counts. */
function reasons(d) {
  const out = [];
  if (d.big_stories) out.push(`${d.big_stories} ${d.big_stories === 1 ? 'story is' : 'stories are'} each carried by ${d.rules.big_story_outlets} or more publishers`);
  if (d.top_story_outlets >= 5) out.push(`the widest by ${d.top_story_outlets}`);
  return out.join(', ');
}

function Story({ story, lead }) {
  const t = itemTime(story.lead);
  return (
    <article className={lead ? '' : 'py-3 border-b border-rule last:border-0'}>
      <a href={story.lead.url} target="_blank" rel="noopener noreferrer" lang={story.lead.language}
        className={`font-serif font-semibold text-ink hover:underline ${lead ? 'text-[22px] sm:text-[26px] leading-[1.2] decoration-2 underline-offset-4' : 'text-[16px] leading-snug'}`}>
        {story.lead.title}
      </a>
      <div className="mt-1 text-[12px] text-faint">
        <span className="font-semibold text-ink-2">{story.outlets} publishers</span> · {story.lead.source} ·{' '}
        <span title={t.title}>{t.text}</span>
        {story.states.length > 0 && <> · <span className="text-warn">{story.states.join(', ')}</span></>}
      </div>
      {lead && story.items.length > 1 && (
        <ul className="mt-2 flex flex-col gap-1 text-[13px] text-ink-2 border-l-2 border-warn/40 pl-3">
          {story.items.filter((i) => i.id !== story.lead.id).slice(0, 2).map((i) => (
            <li key={i.id}>
              <a href={i.url} target="_blank" rel="noopener noreferrer" lang={i.language} className="hover:underline">{i.title}</a>
              <span className="text-faint"> · {i.source}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Where: states the unrest headlines name, by how many publishers. Opens the state on the map. */
function States({ states, onOpenState }) {
  const shown = states.filter((s) => s.outlets >= 2).slice(0, 8);
  if (!shown.length) return <p className="text-[13px] text-muted">No state is named by two or more publishers yet.</p>;
  const max = shown[0].outlets;
  return (
    <ol>
      {shown.map((s) => (
        <li key={s.state}>
          <button onClick={() => onOpenState(s.state)} className="group w-full text-left py-2 border-b border-rule">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-semibold text-ink group-hover:underline">{s.state}</span>
              <span className="num text-[12px] text-muted whitespace-nowrap">{s.outlets} publishers · {s.headlines} headlines</span>
            </span>
            <span className="block h-1 mt-1.5 bg-subtle rounded-sm overflow-hidden">
              <span className="block h-full bg-warn" style={{ width: `${(100 * s.outlets) / max}%` }} />
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * Protests and unrest, at the top of the front page only while they are prominent in the news (the API's `level`).
 * On an ordinary day nothing is shown here.
 */
export default function UnrestDesk({ onOpenState }) {
  const { data } = useLiveUnrest(24);
  if (!data || data.level === 'normal' || !data.stories.length) return null;
  const high = data.level === 'high';
  const [lead, ...rest] = data.stories;
  const ratio = data.baseline_share ? data.share / data.baseline_share : null;
  return (
    <section aria-labelledby="unrest-title"
      className={`border-t-4 border-warn pt-4 ${high ? 'bg-warn-soft -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 pb-5' : ''}`}>
      <h2 id="unrest-title" className="flex items-start gap-2.5 font-serif text-[20px] sm:text-[22px] font-semibold text-ink">
        <span className="w-2.5 h-2.5 mt-[0.5em] rounded-full bg-warn flex-shrink-0" aria-hidden="true" />
        {high ? 'Protests and unrest are leading the news today' : 'Protests and unrest are prominent in the news today'}
      </h2>
      <p className="mt-1 text-[13px] text-ink-2 max-w-3xl">
        {num(data.headlines)} of {num(data.all_headlines)} news headlines in the last 24 hours report protests, strikes,
        bandhs or clashes in India ({pct(data.share)}
        {data.baseline_share != null && <>; {pct(data.baseline_share)} over the {data.baseline_days} days before{ratio >= 1.5 ? `, ${ratio.toFixed(1)}× usual` : ''}</>}).
        {reasons(data) && <> {reasons(data).charAt(0).toUpperCase() + reasons(data).slice(1)}.</>}
      </p>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
        <div className="lg:col-span-8">
          <Story story={lead} lead />
          {rest.length > 0 && (
            <div className="mt-4 border-t border-rule">
              {rest.slice(0, 4).map((s) => <Story key={s.lead.id} story={s} />)}
            </div>
          )}
        </div>
        <div className="lg:col-span-4 lg:border-l lg:border-rule lg:pl-10">
          <h3 className="font-serif text-[17px] font-semibold text-ink">Where</h3>
          <p className="mt-0.5 mb-2 text-[12px] text-faint">States these headlines name. Many headlines name none.</p>
          <States states={data.states} onOpenState={onOpenState} />
        </div>
      </div>
      <p className="mt-4 text-[12px] text-faint max-w-3xl">
        {data.note} This section appears only when {data.rules.elevated}.
      </p>
    </section>
  );
}
