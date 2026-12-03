export type NavItemSetting = { key: string; label: string; icon: string; visible: boolean };

export type HomepageTheme = {
  id: string;
  background_preset: string;
  background_url: string | null;
  background_color: string;
  primary_accent: string;
  secondary_accent: string;
  border_style: string;
  glow_intensity: number;
  text_color: string;
  overall_theme: string;
  logo_url: string | null;
  nav_items: NavItemSetting[];
  prize_pool: number;
  banner_url: string | null;
  banner_title: string;
  banner_subtitle: string;
  banner_overlay_enabled: boolean;
  color_saturation: number;
  display_mode: string;
  font_family: string;
  button_style: string;
};

export const defaultTheme: HomepageTheme = {
  id: 'global',
  background_preset: 'war-city',
  background_url: null,
  background_color: '#080B10',
  primary_accent: '#F5C518',
  secondary_accent: '#E8B923',
  border_style: 'gold',
  glow_intensity: 55,
  text_color: '#F7F4EE',
  overall_theme: 'dark-war',
  logo_url: null,
  nav_items: [
    { key: 'home', label: 'Home', icon: 'home', visible: true },
    { key: 'tournaments', label: 'Tournaments', icon: 'trophy', visible: true },
    { key: 'rewards', label: 'Rewards', icon: 'gift', visible: true },
    { key: 'wallet', label: 'Wallet', icon: 'wallet', visible: true },
    { key: 'profile', label: 'Profile', icon: 'user', visible: true },
  ],
  prize_pool: 250000,
  banner_url: null,
  banner_title: 'SEASON 3 PRIZE POOL',
  banner_subtitle: 'Monarch Invitational • Johannesburg',
  banner_overlay_enabled: true,
  color_saturation: 75,
  display_mode: 'dark',
  font_family: 'Orbitron',
  button_style: 'pill',
};

export const battlefieldImage = 'https://images.pexels.com/photos/10932512/pexels-photo-10932512.jpeg?auto=compress&cs=tinysrgb&h=650&w=940';

export function themeBackground(theme: HomepageTheme): string {
  if (theme.background_url) return theme.background_url;
  if (theme.background_preset === 'solid') return '';
  return battlefieldImage;
}
