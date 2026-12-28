import { partyColour } from '../../lib/parties';

const KIND = { mp: 'MP', rs: 'RS', mla: 'MLA', purchaser: 'Bond buyer' };

/** Raven entities named in a headline; each opens its profile (people found automatically open their news). */
export default function MentionChips({ mentions, onOpen }) {
  if (!mentions?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      {mentions.map((m) => (
        <button key={`${m.kind}-${m.ref}`} onClick={() => onOpen(m)}
          className="inline-flex items-center gap-1.5 px-1.5 py-0.5 max-sm:py-1.5 rounded border border-rule bg-surface text-[12px] text-ink-2 hover:border-rule-strong hover:text-ink">
          {m.kind === 'party' && <span className="w-2 h-2 rounded-full" style={{ background: partyColour(m.ref) }} aria-hidden="true" />}
          {KIND[m.kind] && <span className="text-faint">{KIND[m.kind]}</span>}
          {m.label}
        </button>
      ))}
    </div>
  );
}
