import { Fragment } from 'react';

/** **bold** spans within one line of text; everything else stays plain text (never HTML). */
function inline(text, key) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4
    ? <strong key={`${key}-${i}`} className="font-semibold text-ink">{p.slice(2, -2)}</strong>
    : <Fragment key={`${key}-${i}`}>{p}</Fragment>));
}

/**
 * The small subset of Markdown the AI brief uses: "## " headings, "- " lists, **bold**, paragraphs and "---".
 * Returns sections (one per heading) so the page can lay them out.
 */
export function markdownSections(text) {
  const sections = [];
  let current = { title: null, blocks: [] };
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) { current.blocks.push({ type: 'p', text: para.join(' ') }); para = []; } };
  const flushList = () => { if (list) { current.blocks.push({ type: 'ul', items: list }); list = null; } };

  (text || '').split('\n').forEach((raw) => {
    const line = raw.trimEnd();
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    if (heading) {
      flushPara(); flushList();
      if (current.title || current.blocks.length) sections.push(current);
      current = { title: heading[1].trim(), blocks: [] };
    } else if (/^\s*[-*•]\s+/.test(line)) {
      flushPara();
      list = list || [];
      list.push(line.replace(/^\s*[-*•]\s+/, '').trim());
    } else if (/^\s*(---+|\*\*\*+)\s*$/.test(line) || !line.trim()) {
      flushPara(); flushList();
    } else if (/^\*\*[^*]+\*\*:?$/.test(line.trim())) {
      flushPara(); flushList();
      current.blocks.push({ type: 'h4', text: line.trim().replace(/^\*\*|\*\*:?$/g, '') });
    } else {
      flushList();
      para.push(line.trim());
    }
  });
  flushPara(); flushList();
  if (current.title || current.blocks.length) sections.push(current);
  return sections;
}

export function MarkdownBlocks({ blocks }) {
  return blocks.map((b, i) => {
    if (b.type === 'ul') {
      return (
        <ul key={i} className="list-disc pl-5 space-y-1 marker:text-faint">
          {b.items.map((item, j) => <li key={j}>{inline(item, `${i}-${j}`)}</li>)}
        </ul>
      );
    }
    if (b.type === 'h4') return <h4 key={i} className="font-semibold text-ink mt-2">{b.text}</h4>;
    return <p key={i}>{inline(b.text, i)}</p>;
  });
}
