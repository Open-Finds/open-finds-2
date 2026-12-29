import { BRAND } from '../lib/brand';

/**
 * The logo as a sticker, with the quokka's white edge (founder, 28 Dec 2026). The same black letters in light and dark: white
 * letters with a white edge could not be read, and the edge is what makes black ones stand out on dark.
 */
export function BrandWordmark({ className }: { className: string }) {
  return <span className={className}><img src="/brand/wordmark-light-sticker.webp" alt={BRAND.name} width="578" height="386" className="block aspect-[578/386] w-full object-contain" /></span>;
}
