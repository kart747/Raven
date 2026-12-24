const group = (n, digits = 0) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Indian digit grouping: 4,00,638 */
export const num = (n) => (n == null ? '—' : group(Number(n)));

/** Shown instead of a figure when the source gave none. A missing value is never drawn as ₹0; a real zero is. */
export const NOT_DISCLOSED = 'Not disclosed';
const isMissing = (val) => val === undefined || val === null || Number.isNaN(Number(val));

/** ₹ in crore with Indian grouping, e.g. ₹12,768.45 Cr; "Not disclosed" for null / undefined */
export const formatCrore = (val, digits = 2) => (isMissing(val) ? NOT_DISCLOSED : `₹${group(val / 1e7, digits)} Cr`);

/** ₹ scaled to Cr / Lakh / rupees depending on size; "Not disclosed" for null / undefined */
export const formatInr = (val) => {
  if (isMissing(val)) return NOT_DISCLOSED;
  if (Math.abs(val) >= 1e7) return `₹${group(val / 1e7, 2)} Cr`;
  if (Math.abs(val) >= 1e5) return `₹${group(val / 1e5, 2)} Lakh`;
  return `₹${group(val)}`;
};

/** Shown wherever an MP has no attendance figure. One place, so every page says the same thing. */
export const ATTENDANCE_SHORT = 'Not recorded';   // for a big figure, with the reason as its caption
export const ATTENDANCE_REASON = 'Ministers and some office-holders (e.g. the Speaker) do not sign the attendance register.';
export const ATTENDANCE_NOT_RECORDED = `Not recorded in the source data. ${ATTENDANCE_REASON}`;

/** "n = 482 of 544 MPs": how many MPs an average is over, out of how many there are */
export const attendanceBase = (recorded, total) => `n = ${num(recorded)} of ${num(total)} MPs`;

/** Chart axis ticks in crore, with the unit given once in the chart's note: 6,000 */
export const axisCrore = (crores) => group(crores);

/** FY start year -> "FY2019-20" */
export const fiscalYear = (year) => `FY${year}-${String((year + 1) % 100).padStart(2, '0')}`;

/** 47.46 -> "47%", 0.4 -> "0.4%" */
export const pct = (v) => (v == null ? '—' : `${v >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(1)}%`);

/** "1 case", "3 cases" */
export const plural = (n, one, many = `${one}s`) => `${(n ?? 0).toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** '2026-08-13' -> '13 Aug 2026' (or '13 Aug' with { year: false }) */
export const day = (iso, { year = true } = {}) => (iso
  ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  : '—');
