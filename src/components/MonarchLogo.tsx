import { useLogo } from '@/lib/logo-context';

type MonarchLogoProps = { compact?: boolean; className?: string };

export default function MonarchLogo({ compact = false, className = '' }: MonarchLogoProps) {
  const logoUrl = useLogo();
  return <div className={`monarch-logo ${compact ? 'compact' : ''} ${className}`.trim()} aria-label="Monarch Gaming">
    <img src={logoUrl} alt="Monarch Gaming" />
  </div>;
}
