import { Fragment } from 'react';
import { BUSINESS_NAME, CONTACT_EMAIL, DRAFT_NOTE, LEGAL, type LegalId } from '../lib/legal';
import { FullPage } from './FullPage';

/** The blanks stand out until they are filled in. */
const words = (text: string) => text.split(/(\[business name\]|\[contact email\])/).map((part, i) => part === BUSINESS_NAME || part === CONTACT_EMAIL ? <mark key={i} className="rounded-sm bg-warning-soft px-1 text-foreground">{part}</mark> : <Fragment key={i}>{part}</Fragment>);

/** The privacy policy, the terms, or how to delete an account. The same words are on the website (lib/legal.ts). */
export function LegalPage({ id, onBack }: { id: LegalId; onBack: () => void }) {
  const { title, about, updated, parts } = LEGAL[id];
  return <FullPage title={title} onBack={onBack}>
    <p className="mt-2 text-body">{about}</p>
    <p className="mt-1 text-small text-muted-foreground">Last changed {updated}</p>
    <p className="mt-4 rounded-lg border border-border bg-card p-4 text-small">{DRAFT_NOTE}</p>
    {parts.map(({ heading, text = [], list }) => <section key={heading} className="mt-8">
      <h3 className="text-heading">{heading}</h3>
      {text.map((t) => <p key={t} className="mt-2 text-body">{words(t)}</p>)}
      {list && <ul className="mt-2 list-disc space-y-2 pl-5 text-body">{list.map((t) => <li key={t}>{words(t)}</li>)}</ul>}
    </section>)}
  </FullPage>;
}
