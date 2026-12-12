import { color, radius, shadow, space, typeScale } from './tokens';

export const systemPalette = {
  background: color.bg,
  backgroundAlt: '#F5F7FA',
  surface: color.card,
  surfaceAlt: color.cardGlass,
  surfaceTint: '#E8EDF3',
  surfaceGlass: '#F0F3F7',
  /** Accessible accent — safe for text and filled surfaces with inverse text */
  primary: color.accent,
  accent: color.accent,
  /** Bright brand tone for icons/fills where contrast is carried by the fill */
  accentBright: color.tint,
  warning: '#9A631A',
  error: '#BE4444',
  success: '#28724B',
  info: color.accent,
  badge: color.tint,
  textPrimary: color.text,
  textSecondary: '#5C6670',
  textMuted: color.textMuted,
  textDisabled: '#8A93A0',
  textInverse: '#FFFFFF',
  /** Solid primary fill (FAB / active chip / primary CTA) */
  ink: color.ink,
  icon: color.text,
  border: color.divider,
  borderMuted: '#E8EDF3',
  hairline: color.hairline,
  overlay: 'rgba(15, 22, 38, 0.28)',
};

export const systemStatus = {
  feeding: '#A65E34',
  cleaning: color.accent,
  riderAway: '#9A631A',
  /** Accessible amber for text/labels; pair with an icon in UI */
  farrierAway: '#A66A00',
  farrierAwayBright: '#FFAB00',
  vetAway: '#287C79',
  evening: '#5B2FCC',
  neutral: '#28724B',
};

export const systemGradients = {
  background: [color.bg, '#F5F7FA'] as const,
  action: [color.card, color.cardGlass] as const,
  weather: [color.card, '#EEF2F7'] as const,
};

export const systemFonts = {
  regular: 'Inter',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
};

export const systemTypography = {
  headingXL: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.xl,
    fontWeight: '500' as const,
    lineHeight: 30,
    color: systemPalette.textPrimary,
  },
  headingLg: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.lg,
    fontWeight: '500' as const,
    lineHeight: 26,
    color: systemPalette.textPrimary,
  },
  headingMd: {
    fontFamily: systemFonts.semibold,
    fontSize: typeScale.md,
    fontWeight: '600' as const,
    lineHeight: 22,
    color: systemPalette.textPrimary,
  },
  /** Shared section title (replaces divergent sectionTitle / workspaceSectionTitle) */
  sectionTitle: {
    fontFamily: systemFonts.semibold,
    fontSize: typeScale.md,
    fontWeight: '600' as const,
    lineHeight: 22,
    letterSpacing: -0.2,
    color: systemPalette.textPrimary,
  },
  title: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.md,
    fontWeight: '600' as const,
    lineHeight: 22,
    color: systemPalette.textPrimary,
  },
  body: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.md,
    fontWeight: '400' as const,
    lineHeight: 24,
    color: systemPalette.textSecondary,
  },
  bodySm: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.sm,
    fontWeight: '400' as const,
    lineHeight: 20,
    color: systemPalette.textSecondary,
  },
  caption: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.xs,
    fontWeight: '400' as const,
    lineHeight: 17,
    color: systemPalette.textMuted,
  },
  label: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.xs,
    fontWeight: '600' as const,
    letterSpacing: 0.4,
    textTransform: 'uppercase' as const,
    color: systemPalette.textSecondary,
  },
  hero: {
    fontFamily: systemFonts.semibold,
    fontSize: typeScale.hero,
    fontWeight: '600' as const,
    lineHeight: 38,
    color: systemPalette.textPrimary,
  },
  tabLabel: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.xs,
    fontWeight: '400' as const,
    lineHeight: 16,
  },
};

export const systemShadows = {
  card: shadow.ios.small,
  cardSoft: shadow.ios.micro,
  cardStrong: shadow.ios.medium,
};

export const systemSpacing = space;
export const systemRadius = radius;
export const systemTypeScale = typeScale;

export const quickActionVariants = {
  primary: {
    gradient: [color.card, color.card] as [string, string],
    icon: color.accent,
    accentBorder: color.divider,
    shadow: 'rgba(0, 102, 184, 0.06)',
  },
  accent: {
    gradient: [color.cardGlass, color.cardGlass] as [string, string],
    icon: color.accent,
    accentBorder: '#E0E5EC',
    shadow: 'rgba(15, 22, 38, 0.04)',
  },
  warning: {
    gradient: ['#FAF2E5', '#FAF2E5'] as [string, string],
    icon: systemPalette.warning,
    accentBorder: '#E9DABC',
    shadow: 'rgba(154, 99, 26, 0.04)',
  },
};

export const surfacePresets = {
  hero: color.cardGlass,
  section: systemPalette.surfaceGlass,
  card: systemPalette.surface,
  subtle: systemPalette.surfaceAlt,
};
