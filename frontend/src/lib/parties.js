// Party colours for charts and maps: close to each party's own colours where they are distinct enough to tell apart,
// mid-tone so they read on both the light and the dark theme. Parties not listed are drawn in OTHER_PARTY.
export const PARTY_COLOURS = {
  BJP: '#f28b2c',
  INC: '#2b8fd6',
  SP: '#d6304a',
  AITC: '#2ea35f',
  DMK: '#8f2d2d',
  TDP: '#e2b100',
  JDU: '#79a83a',
  'SS(UBT)': '#c9681f',
  'NCP(SP)': '#159ca3',
  SHS: '#e9a15c',
  RJD: '#2a7f6f',
  'CPI(M)': '#b91c1c',
  YSRCP: '#3d6fd8',
  BJD: '#1f7a3f',
  BRS: '#d63c8f',
  AAP: '#6c63d6',
  BSP: '#2d4aa8',
  JMM: '#4f8f2f',
  IND: '#9a958a',
};

export const OTHER_PARTY = '#b5afa2';

export const partyColour = (id) => PARTY_COLOURS[id] || OTHER_PARTY;
