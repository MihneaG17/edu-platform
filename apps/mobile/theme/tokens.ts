export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  muted: string;
  primaryBg: string;
  primaryText: string;

  emeraldBg: string;
  emeraldBorder: string;
  emeraldText: string;
  emeraldSolid: string;

  amberBg: string;
  amberBorder: string;
  amberText: string;
  amberSolid: string;

  roseBg: string;
  roseBorder: string;
  roseText: string;
  roseSolid: string;

  indigoBg: string;
  indigoBorder: string;
  indigoText: string;
  indigoSolid: string;
}

export const LIGHT_COLORS: ThemeColors = {
  bg: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceAlt: '#F4F4F5',
  border: '#E4E4E7',
  borderStrong: '#D4D4D8',
  text: '#09090B',
  textSecondary: '#27272A',
  muted: '#52525B',
  primaryBg: '#18181B',
  primaryText: '#FFFFFF',

  emeraldBg: '#ECFDF5',
  emeraldBorder: '#A7F3D0',
  emeraldText: '#047857',
  emeraldSolid: '#10B981',

  amberBg: '#FFFBEB',
  amberBorder: '#FDE68A',
  amberText: '#B45309',
  amberSolid: '#F59E0B',

  roseBg: '#FFF1F2',
  roseBorder: '#FECDD3',
  roseText: '#BE123C',
  roseSolid: '#F43F5E',

  indigoBg: '#EEF2FF',
  indigoBorder: '#C7D2FE',
  indigoText: '#4338CA',
  indigoSolid: '#6366F1',
};

export const DARK_COLORS: ThemeColors = {
  bg: '#09090B',
  surface: '#141417',
  surfaceAlt: '#1F1F24',
  border: '#27272A',
  borderStrong: '#3F3F46',
  text: '#F4F4F5',
  textSecondary: '#E4E4E7',
  muted: '#A1A1AA',
  primaryBg: '#F4F4F5',
  primaryText: '#09090B',

  emeraldBg: 'rgba(16, 185, 129, 0.16)',
  emeraldBorder: 'rgba(16, 185, 129, 0.35)',
  emeraldText: '#6EE7B7',
  emeraldSolid: '#10B981',

  amberBg: 'rgba(245, 158, 11, 0.16)',
  amberBorder: 'rgba(245, 158, 11, 0.35)',
  amberText: '#FCD34D',
  amberSolid: '#F59E0B',

  roseBg: 'rgba(244, 63, 94, 0.16)',
  roseBorder: 'rgba(244, 63, 94, 0.35)',
  roseText: '#FDA4AF',
  roseSolid: '#F43F5E',

  indigoBg: 'rgba(99, 102, 241, 0.18)',
  indigoBorder: 'rgba(99, 102, 241, 0.35)',
  indigoText: '#A5B4FC',
  indigoSolid: '#6366F1',
};

export const CODE_THEME = {
  bg: '#09090B',
  headerBg: '#141417',
  border: '#27272A',
  lineNumber: '#52525B',
  plain: '#E4E4E7',
  keyword: '#C084FC',
  type: '#7DD3FC',
  string: '#6EE7B7',
  number: '#FCD34D',
  comment: '#71717A',
} as const;
