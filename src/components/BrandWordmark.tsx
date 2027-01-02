import { BRAND, brandAssets } from '../lib/brand';
import { useMode } from './ThemeProvider';

/** The logo as a sticker: white letters outlined in black on light, black letters with a white edge on dark (founder, 30 Dec 2026). */
export function BrandWordmark({ className }: { className: string }) {
  return <span className={className}><img src={brandAssets[useMode()].wordmark} alt={BRAND.name} width="1205" height="774" className="block aspect-[1205/774] w-full object-contain" /></span>;
}
