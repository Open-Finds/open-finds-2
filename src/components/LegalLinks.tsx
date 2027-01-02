import type { LegalId } from '../lib/legal';

/** "By making an account you agree to our Terms and Privacy policy", or only the two links. */
export function LegalLinks({ onOpen, before }: { onOpen: (id: LegalId) => void; before?: string }) {
  const link = (id: LegalId, name: string) => <button type="button" className="inline-flex min-h-11 items-center font-semibold text-info underline-offset-2 hover:underline" onClick={() => onOpen(id)}>{name}</button>;
  return <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-center text-small text-muted-foreground">{before && <span className="w-full">{before}</span>}{link('terms', 'Terms')}<span>and</span>{link('privacy', 'Privacy policy')}</p>;
}
