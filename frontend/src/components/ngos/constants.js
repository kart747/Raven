export const STATUS_COLORS = {
  Active: 'bg-pos-soft border-pos/30 text-pos',
  Suspended: 'bg-warn-soft border-warn/30 text-warn',
  Cancelled: 'bg-neg-soft border-neg/30 text-neg',
  Unknown: 'bg-subtle border-rule text-muted',
};

export const statusLabel = (status) => (status === 'Unknown' ? 'Unverified' : status);

export const SECTOR_COLORS = {
  'Social Relief / Other': '#8a8478',
  'Education': '#d08a2e',
  'Healthcare & Research': '#3b7dd8',
  'Policy & Advocacy': '#6a5acd',
  'Human Rights Advocacy': '#c0475d',
  'Environmental Advocacy': '#2e9a8f',
  'Media & Policy': '#b5642e',
};

export const FALLBACK_COLORS = ['#3b7dd8', '#d08a2e', '#3f8f5a', '#c0475d', '#6a5acd'];

export const FISCAL_YEARS = [2016, 2017, 2018, 2019, 2020];

export { INPUT } from '../ui/Panel';
export const RESET_BTN =
  'px-3 py-2 rounded-lg border border-rule bg-surface text-[13px] text-muted hover:text-ink hover:border-rule-strong transition-colors';

/** Shown beside a return the API marks unusual (crud.unusual_years). */
export const UNUSUAL_NOTE = "at least 30 times this NGO's usual figure, so it may be a typing error in the return. Shown as declared.";
