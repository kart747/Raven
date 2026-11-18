// Where corrections go. One place, so the footer, profiles, About page and Sources page never disagree.
// Set VITE_CORRECTIONS_EMAIL in frontend/.env (or the build environment) before deploying.
export const PLACEHOLDER_EMAIL = '<PUT_EMAIL_HERE>';
export const CORRECTIONS_EMAIL = import.meta.env.VITE_CORRECTIONS_EMAIL || PLACEHOLDER_EMAIL;
export const HAS_CORRECTIONS_EMAIL = CORRECTIONS_EMAIL.includes('@');

export const RESPONSE_DAYS = 7;
export const OPERATOR = 'Raven project';

export const GITHUB = 'https://github.com/kart747/Raven';
export const GITHUB_CORRECTION_URL = `${GITHUB}/issues/new?template=data-correction.yml`;
