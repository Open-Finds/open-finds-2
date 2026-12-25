import { MapPin } from 'lucide-react';

export function ShopPicture({ url, className }: { url: string | null; className: string }) {
  return <span data-picture className={`block shrink-0 overflow-hidden rounded-md bg-muted ${className}`}>{url ? <img src={url} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" className="pointer-events-none size-full object-cover" /> : <span className="grid size-full place-items-center text-muted-foreground"><MapPin size={22} aria-hidden /></span>}</span>;
}
