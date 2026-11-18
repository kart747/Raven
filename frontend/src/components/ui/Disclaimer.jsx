import { CORRECTIONS_EMAIL, HAS_CORRECTIONS_EMAIL, RESPONSE_DAYS } from '../../lib/contact';

/** The corrections address, as a mailto link once a real address is configured. */
export function EmailLink({ className = 'underline underline-offset-2 hover:text-ink' }) {
  return HAS_CORRECTIONS_EMAIL
    ? <a href={`mailto:${CORRECTIONS_EMAIL}?subject=${encodeURIComponent('Raven correction request')}`} className={className}>{CORRECTIONS_EMAIL}</a>
    : <span>{CORRECTIONS_EMAIL}</span>;
}

/** The sitewide statement: shown in the footer and at the foot of every profile. */
export default function Disclaimer({ className = '' }) {
  return (
    <p role="note" className={`text-[12px] leading-relaxed text-muted ${className}`}>
      Raven compiles public records from official and third-party sources. Inclusion is not an allegation of wrongdoing.
      Declared criminal cases are pending cases, not convictions. Spot an error? Email <EmailLink />; we aim to respond
      within {RESPONSE_DAYS} days.
    </p>
  );
}
