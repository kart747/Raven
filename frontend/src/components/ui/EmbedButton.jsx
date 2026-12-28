import { useState } from 'react';
import { Code2 } from 'lucide-react';

/** Copies an <iframe> snippet that shows just this widget (#embed=<id>), credited to Raven. */
export default function EmbedButton({ id, height = 520 }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const src = `${window.location.origin}${window.location.pathname}#embed=${id}`;
    const code = `<iframe src="${src}" width="100%" height="${height}" style="border:0" loading="lazy" title="Raven: ${id}"></iframe>`;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy the embed code:', code);
    }
  };
  return (
    <button onClick={copy} title="Copy embed code"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 max-sm:min-h-[40px] rounded-lg border border-rule bg-surface text-[13px] text-ink-2 hover:text-ink hover:border-rule-strong">
      <Code2 className="w-3.5 h-3.5" aria-hidden="true" /> {copied ? 'Copied' : 'Embed'}
    </button>
  );
}
