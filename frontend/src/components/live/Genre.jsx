// Opinion pieces and party publications are shown in grey, apart from reporting, and never counted in Top stories
// or trending. The label comes from the publisher's own section (e.g. /opinion/) or from the feed itself.
const LABEL = { opinion: 'Opinion', party: 'Party publication' };
const TITLE = {
  opinion: "From the publisher's opinion section or labelled opinion by the publisher. Not counted in Top stories or trending.",
  party: 'From a publication run by or tied to a political party. Not counted in Top stories or trending.',
};

/** Text colour for a headline: grey unless it is reporting. */
export const headlineClass = (item) => (item.genre ? 'text-slate-500' : 'text-slate-100');

export default function GenreBadge({ genre }) {
  if (!genre) return null;
  return (
    <span title={TITLE[genre]} className="px-1 rounded border border-slate-700 text-slate-500 uppercase tracking-wider text-[9px] font-bold">
      {LABEL[genre] || genre}
    </span>
  );
}
