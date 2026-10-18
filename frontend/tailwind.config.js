/** @type {import('tailwindcss').Config} */

// Colours are CSS variables (src/index.css) so light and dark themes share every class.
const tok = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

// Older components use the slate/cyan/emerald scales; map them onto the theme tokens by role
const scale = (map) => Object.fromEntries(Object.entries(map).map(([shade, name]) => [shade, tok(name)]));
const accent = scale({ 50: 'accent', 100: 'accent', 200: 'accent', 300: 'accent', 400: 'accent', 500: 'accent', 600: 'accent', 700: 'accent', 800: 'accent-soft', 900: 'accent-soft', 950: 'accent-soft' });
const tone = (name) => scale({ 50: name, 100: name, 200: name, 300: name, 400: name, 500: name, 600: name, 700: name, 800: `${name}-soft`, 900: `${name}-soft`, 950: `${name}-soft` });

const tokens = {
  page: tok('page'), surface: tok('surface'), subtle: tok('subtle'), 'subtle-2': tok('subtle-2'),
  rule: tok('rule'), 'rule-strong': tok('rule-strong'),
  ink: tok('ink'), 'ink-2': tok('ink-2'), muted: tok('muted'), faint: tok('faint'),
  accent: tok('accent'), 'accent-soft': tok('accent-soft'),
  neg: tok('neg'), 'neg-soft': tok('neg-soft'), pos: tok('pos'), 'pos-soft': tok('pos-soft'),
  warn: tok('warn'), 'warn-soft': tok('warn-soft'),
};
const legacy = {
  cyan: accent, sky: accent, blue: accent, indigo: accent, violet: accent, purple: accent, fuchsia: accent,
  emerald: tone('pos'), green: tone('pos'), red: tone('neg'), rose: tone('neg'), amber: tone('warn'), orange: tone('warn'),
};

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ...tokens,
        ...legacy,
        transparent: 'transparent',
        current: 'currentColor',
        white: tok('ink'),
        black: tok('page'),
        slate: scale({ 50: 'ink', 100: 'ink', 200: 'ink-2', 300: 'ink-2', 400: 'muted', 500: 'muted', 600: 'faint', 700: 'faint', 800: 'rule', 850: 'rule', 900: 'rule', 950: 'page' }),
      },
      backgroundColor: {
        white: tok('surface'),
        slate: scale({ 50: 'subtle', 100: 'subtle', 200: 'subtle-2', 300: 'rule-strong', 400: 'faint', 500: 'faint', 600: 'faint', 700: 'rule-strong', 800: 'subtle-2', 850: 'subtle', 900: 'subtle', 950: 'surface' }),
      },
      borderColor: {
        slate: scale({ 50: 'rule', 100: 'rule', 200: 'rule', 300: 'rule-strong', 400: 'rule-strong', 500: 'rule-strong', 600: 'rule-strong', 700: 'rule-strong', 800: 'rule', 850: 'rule', 900: 'rule', 950: 'rule' }),
      },
      fontFamily: {
        sans: ['"Public Sans"', '"Noto Sans Devanagari"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        serif: ['"Source Serif 4"', '"Noto Serif Devanagari"', 'Georgia', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        xs: ['0.8125rem', '1.25rem'],
      },
      borderRadius: {
        md: '4px', lg: '5px', xl: '6px', '2xl': '8px',
      },
      boxShadow: {
        sm: 'none', DEFAULT: 'none', md: 'none', lg: 'none', xl: 'none', inner: 'none',
        '2xl': '0 12px 40px rgb(0 0 0 / 0.18)',
      },
    },
  },
  plugins: [],
};
