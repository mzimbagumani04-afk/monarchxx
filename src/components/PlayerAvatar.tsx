import type { ReactNode } from 'react';
import '@/player-avatar.css';

type PlayerAvatarProps = {
  url?: string | null;
  name?: string;
  fallback: ReactNode;
};

export default function PlayerAvatar({ url, name, fallback }: PlayerAvatarProps) {
  if (!url) return <>{fallback}</>;
  return <img className="player-avatar-photo" src={url} alt={name ? `${name}'s photo` : ''} loading="lazy" />;
}
