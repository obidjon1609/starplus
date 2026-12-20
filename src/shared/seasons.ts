export type SeasonKey = 'qish' | 'bahor' | 'yoz' | 'kuz';
export type SeasonPreference = 'auto' | SeasonKey;

export interface SeasonThemeConfig {
  key: SeasonKey;
  label: string;
  subtitle: string;
  monthsLabel: string;
  accentHex: string;
  accentHoverHex: string;
  accentDarkHex: string;
  tintLightHex: string;
  tintDarkHex: string;
  ambientGradientLight: string;
  ambientGradientDark: string;
}

export const SEASONS: Record<SeasonKey, SeasonThemeConfig> = {
  qish: {
    key: 'qish',
    label: 'Qish',
    subtitle: 'Sokin qishki nafislik',
    monthsLabel: 'Dekabr – Fevral',
    accentHex: '#1D5FD6',
    accentHoverHex: '#174EB5',
    accentDarkHex: '#4E8EFF',
    tintLightHex: '#EDF3FC',
    tintDarkHex: 'rgba(78, 142, 255, 0.14)',
    ambientGradientLight:
      'radial-gradient(60% 60% at 85% 0%, rgba(29, 95, 214, 0.08) 0%, rgba(251, 249, 245, 0) 100%)',
    ambientGradientDark:
      'radial-gradient(60% 60% at 85% 0%, rgba(78, 142, 255, 0.13) 0%, rgba(14, 16, 21, 0) 100%)',
  },
  bahor: {
    key: 'bahor',
    label: 'Bahor',
    subtitle: 'Yangi bahoriy uyg‘unlik',
    monthsLabel: 'Mart – May',
    accentHex: '#157A5B',
    accentHoverHex: '#106249',
    accentDarkHex: '#34B88E',
    tintLightHex: '#EBF6F1',
    tintDarkHex: 'rgba(52, 184, 142, 0.14)',
    ambientGradientLight:
      'radial-gradient(60% 60% at 85% 0%, rgba(21, 122, 91, 0.08) 0%, rgba(251, 249, 245, 0) 100%)',
    ambientGradientDark:
      'radial-gradient(60% 60% at 85% 0%, rgba(52, 184, 142, 0.13) 0%, rgba(14, 16, 21, 0) 100%)',
  },
  yoz: {
    key: 'yoz',
    label: 'Yoz',
    subtitle: 'Quyoshli yozgi kayfiyat',
    monthsLabel: 'Iyun – Avgust',
    accentHex: '#0B7299',
    accentHoverHex: '#085B7B',
    accentDarkHex: '#38B2D8',
    tintLightHex: '#EAF5FA',
    tintDarkHex: 'rgba(56, 178, 216, 0.14)',
    ambientGradientLight:
      'radial-gradient(60% 60% at 85% 0%, rgba(217, 130, 43, 0.08) 0%, rgba(251, 249, 245, 0) 100%)',
    ambientGradientDark:
      'radial-gradient(60% 60% at 85% 0%, rgba(56, 178, 216, 0.13) 0%, rgba(14, 16, 21, 0) 100%)',
  },
  kuz: {
    key: 'kuz',
    label: 'Kuz',
    subtitle: 'Iliq kuzgi ohang',
    monthsLabel: 'Sentabr – Noyabr',
    accentHex: '#B24B1D',
    accentHoverHex: '#923B14',
    accentDarkHex: '#E57B48',
    tintLightHex: '#FAEEE8',
    tintDarkHex: 'rgba(229, 123, 72, 0.14)',
    ambientGradientLight:
      'radial-gradient(60% 60% at 85% 0%, rgba(178, 75, 29, 0.08) 0%, rgba(251, 249, 245, 0) 100%)',
    ambientGradientDark:
      'radial-gradient(60% 60% at 85% 0%, rgba(229, 123, 72, 0.13) 0%, rgba(14, 16, 21, 0) 100%)',
  },
};

export const SEASON_LIST: SeasonThemeConfig[] = [
  SEASONS.qish,
  SEASONS.bahor,
  SEASONS.yoz,
  SEASONS.kuz,
];

/**
 * Returns the meteorological season for any Date (Northern Hemisphere / Uzbekistan).
 */
export function detectCurrentSeason(date: Date = new Date()): SeasonKey {
  const month = date.getMonth() + 1; // 1..12
  if (month === 12 || month <= 2) return 'qish';
  if (month >= 3 && month <= 5) return 'bahor';
  if (month >= 6 && month <= 8) return 'yoz';
  return 'kuz';
}

export function resolveActiveSeason(
  preference: SeasonPreference,
  date: Date = new Date()
): SeasonThemeConfig {
  const key: SeasonKey = preference === 'auto' ? detectCurrentSeason(date) : preference;
  return SEASONS[key];
}

export function clampViewportScale(width: number): 'mobile-sm' | 'mobile' | 'tablet' | 'desktop' {
  if (width < 375) return 'mobile-sm';
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}
