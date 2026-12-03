import { createContext, useContext } from 'react';

export type ElementOverride = {
  x?: number;
  y?: number;
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string | number;
  color?: string;
  letterSpacing?: string;
  lineHeight?: string;
};

export type ElementOverrides = Record<string, ElementOverride>;

export type PageCustomization = {
  id: string;
  page_label: string;
  background_type: string;
  background_url: string | null;
  background_color: string;
  gradient_from: string;
  gradient_to: string;
  primary_color: string | null;
  secondary_color: string | null;
  text_color: string | null;
  card_style: string;
  section_order: string[];
  video_controls: boolean;
  video_muted: boolean;
  overlay_opacity: number;
  element_overrides: ElementOverrides;
};

export const defaultPageCustomization: PageCustomization = {
  id: '',
  page_label: '',
  background_type: 'image',
  background_url: null,
  background_color: '#080B10',
  gradient_from: '#0A0F1A',
  gradient_to: '#1A1A2E',
  primary_color: null,
  secondary_color: null,
  text_color: null,
  card_style: 'rounded',
  section_order: [],
  video_controls: false,
  video_muted: true,
  overlay_opacity: 40,
  element_overrides: {},
};

export const PAGE_KEYS = [
  'home',
  'tournaments',
  'arena',
  'profile',
  'wallet',
  'rewards',
  'clan',
  'team',
  'chats',
  'auth',
  'admin-login',
  'join',
] as const;

export const PAGE_LABELS: Record<string, string> = {
  home: 'Home',
  tournaments: 'Tournaments',
  arena: 'Arena',
  profile: 'Profile',
  wallet: 'Wallet',
  rewards: 'Rewards',
  clan: 'Clan War Room',
  team: 'My Team',
  chats: 'Chats',
  auth: 'Player Login',
  'admin-login': 'Admin Login',
  join: 'Join Tournament',
};

export type CustomizationMap = Record<string, PageCustomization>;

export const CustomizationContext = createContext<CustomizationMap>({});

export function useCustomization(pageKey: string): PageCustomization {
  const map = useContext(CustomizationContext);
  return map[pageKey] ?? { ...defaultPageCustomization, id: pageKey };
}

export function buildPageStyle(custom: PageCustomization): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (custom.primary_color) (style as Record<string, string>)['--page-primary'] = custom.primary_color;
  if (custom.secondary_color) (style as Record<string, string>)['--page-secondary'] = custom.secondary_color;
  if (custom.text_color) (style as Record<string, string>)['--page-text'] = custom.text_color;
  return style;
}

export function buildBackgroundStyle(custom: PageCustomization): { style: React.CSSProperties; isVideo: boolean } {
  switch (custom.background_type) {
    case 'solid':
      return { style: { backgroundColor: custom.background_color }, isVideo: false };
    case 'gradient':
      return { style: { background: `linear-gradient(135deg, ${custom.gradient_from}, ${custom.gradient_to})` }, isVideo: false };
    case 'video':
      return { style: {}, isVideo: true };
    case 'image':
    default:
      if (custom.background_url) return { style: { backgroundImage: `url(${custom.background_url})`, backgroundSize: 'cover', backgroundPosition: 'center' }, isVideo: false };
      return { style: {}, isVideo: false };
  }
}
