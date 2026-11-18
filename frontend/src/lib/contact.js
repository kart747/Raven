// Where corrections go. One place, so the footer, profiles, About page and Sources page never disagree.
// VITE_CORRECTIONS_EMAIL (frontend/.env, or the Docker build arg of the same name) overrides the default.
const DEFAULT_CORRECTIONS_EMAIL = 'ravenosint.contact@gmail.com';
export const CORRECTIONS_EMAIL = import.meta.env.VITE_CORRECTIONS_EMAIL || DEFAULT_CORRECTIONS_EMAIL;
export const HAS_CORRECTIONS_EMAIL = CORRECTIONS_EMAIL.includes('@');

export const RESPONSE_DAYS = 7;
export const OPERATOR = 'Raven project';

export const GITHUB = 'https://github.com/kart747/Raven';
export const GITHUB_CORRECTION_URL = `${GITHUB}/issues/new?template=data-correction.yml`;
