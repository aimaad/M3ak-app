import { Brand, Palette } from '@/constants/theme';

import type { TicketKind } from './model';

/** Couleurs des billets : aucune autre couleur que l'orange BIBIP pour l'urgence. */
export type WalletLook = { bg: string; fg: string; muted: string; track: string; perf: string; chipBg: string; chipFg: string; ghostBorder: string; dark: boolean; ctaBg: string; ctaFg: string };

const DARK = { fg: Brand.white, muted: Brand.mutedOnDark, track: Brand.borderOnDark, perf: Brand.borderOnDark, chipBg: 'rgba(255,255,255,0.08)', chipFg: '#DADDDE', ghostBorder: Brand.borderOnDark, dark: true };

export function lookOf(kind: TicketKind): WalletLook {
  switch (kind) {
    case 'late': case 'close': return { ...DARK, bg: Brand.graphite, ctaBg: Brand.orange, ctaFg: Brand.white };
    case 'run': case 'today': return { ...DARK, bg: Brand.surfaceOnDark, ctaBg: Brand.white, ctaFg: Brand.graphite };
    case 'next': return { bg: Brand.white, fg: Brand.graphite, muted: Palette.textSecondary, track: Palette.border, perf: '#DADDDE', chipBg: '#F1F2F2', chipFg: '#4A5153', ghostBorder: '#DADDDE', dark: false, ctaBg: Brand.graphite, ctaFg: Brand.white };
    default: return { bg: '#ECEDED', fg: Brand.graphite, muted: Palette.textSecondary, track: Palette.border, perf: '#DADDDE', chipBg: '#F1F2F2', chipFg: '#4A5153', ghostBorder: '#DADDDE', dark: false, ctaBg: Brand.graphite, ctaFg: Brand.white };
  }
}
const LIGHT = { bg: Brand.white, fg: Brand.graphite, muted: Palette.textSecondary, track: Palette.border, perf: '#DADDDE', chipBg: '#F1F2F2', chipFg: '#4A5153', ghostBorder: '#DADDDE', dark: false, ctaBg: Brand.graphite, ctaFg: Brand.white };

/** Billet ouvert : l'inverse de son habillage fermé (sombre → clair, clair → sombre) pour bien le distinguer de la pile. */
export function openLookOf(kind: TicketKind): WalletLook {
  return lookOf(kind).dark ? LIGHT : { ...DARK, bg: Brand.graphite, ctaBg: Brand.white, ctaFg: Brand.graphite };
}
