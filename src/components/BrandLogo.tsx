import { BRAND, brandAssets } from '../lib/brand';
import { cn } from '../lib/utils';
import { useMode } from './ThemeProvider';
export function BrandLogo({ size = 32, withName = true, className }: { size?: number; withName?: boolean; className?: string }) {
  const { mark, wordmark } = brandAssets[useMode()];
  return <span className={cn('inline-flex shrink-0 items-center gap-2', withName && 'brand-lockup', className)} aria-hidden={!withName || undefined}>
    {withName ? <img src={wordmark} height={32} style={{ height: 32 }} className="brand-wordmark object-contain" alt={BRAND.name} />
      : <img src={mark} width={size} height={size} className="shrink-0 object-contain" alt="" />}
  </span>;
}
