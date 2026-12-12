export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 28,
  full: 999,
};

/**
 * Spacing scale on the 8 px grid.
 * Named steps are the source of truth; xs–xl stay as backwards-compatible aliases.
 */
export const space = {
  micro: 4,
  tight: 8,
  default: 16,
  section: 24,
  screenMargin: 16,
  cardPadding: 16,
  touchTarget: 48,
  /** @deprecated Prefer `space.micro` */
  xs: 4,
  /** @deprecated Prefer `space.tight` */
  sm: 8,
  /** @deprecated Prefer `space.default` */
  md: 16,
  /** @deprecated Prefer `space.section` */
  lg: 24,
  /** Larger section rhythm (32 = 4 × 8) */
  xl: 32,
};

export const typeScale = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 24,
  hero: 32,
};

export const layout = {
  tabBarHeight: 64,
  screenMargin: space.screenMargin,
  cardPadding: space.cardPadding,
  touchTarget: space.touchTarget,
};

export const color = {
  /** Cool off-white canvas */
  bg: '#F4F6F9',
  /** Elevated white surfaces on the cool canvas */
  card: '#FFFFFF',
  /** Cool-muted surface / chip fill */
  cardGlass: '#EEF1F5',
  text: '#111827',
  /** Solid ink for primary fills (FAB, active chips, primary CTAs) */
  ink: '#161616',
  textMuted: '#6B7580',
  divider: '#E4E8EE',
  /** Quiet card edge when a hairline is needed (prefer shadow) */
  hairline: 'rgba(22, 22, 22, 0.06)',
  /** Bright brand blue — fills, icons, decorative accents only */
  tint: '#0099FF',
  /** Accessible accent for text/links (≥ 4.5:1 on white and cool off-white) */
  accent: '#0066B8',
};

export const shadow = {
  ios: {
    none: {
      shadowColor: 'rgba(15, 22, 38, 0.04)',
      shadowOpacity: 0,
      shadowRadius: 0,
      shadowOffset: { width: 0, height: 0 },
    },
    micro: {
      shadowColor: '#0F1626',
      shadowOpacity: 0.04,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
    },
    small: {
      shadowColor: '#0F1626',
      shadowOpacity: 0.06,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
    },
    medium: {
      shadowColor: 'rgba(15, 22, 38, 0.12)',
      shadowOpacity: 1,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
    },
    large: {
      shadowColor: 'rgba(15, 22, 38, 0.16)',
      shadowOpacity: 1,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 14 },
    },
    glow: {
      shadowColor: 'rgba(0, 102, 184, 0.16)',
      shadowOpacity: 1,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 12 },
    },
  },
  android: { small: 1, medium: 3, large: 6 },
};
