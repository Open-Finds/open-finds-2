import { CONTACT_EMAIL, BUSINESS_NAME, DRAFT_NOTE, LEGAL, type LegalId } from './legal';

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** The blanks are easy to see until they are filled in. */
const words = (text: string) => escape(text).split(escape(CONTACT_EMAIL)).join(`<mark>${CONTACT_EMAIL}</mark>`).split(escape(BUSINESS_NAME)).join(`<mark>${BUSINESS_NAME}</mark>`);

/** One public web page, on its own: it opens without the app, a sign-in or JavaScript. */
export function legalHtml(id: LegalId): string {
  const { title, about, updated, parts } = LEGAL[id];
  const links = (Object.keys(LEGAL) as LegalId[]).map((other) => other === id ? `<span aria-current="page">${LEGAL[other].title}</span>` : `<a href="/${other}">${LEGAL[other].title}</a>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | The Unsaved</title><meta name="description" content="${escape(about)}"><link rel="icon" type="image/png" href="/favicon.png">
<style>:root{color-scheme:light dark;--bg:#fff;--fg:#1a1a1a;--soft:#5c5c5c;--line:#e2e2e2;--link:#1d5bbf;--mark:#ffe9a8}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--fg:#f3f3f3;--soft:#b5b5b5;--line:#333;--link:#8ab8ff;--mark:#5c4a10}}
body{margin:0;background:var(--bg);color:var(--fg);font:1.0625rem/1.6 system-ui,sans-serif;overflow-wrap:anywhere}main{max-width:42rem;margin:0 auto;padding:1.5rem 1rem 4rem}
h1{font-size:2rem;line-height:1.2;margin:.5rem 0}h2{font-size:1.25rem;margin:2rem 0 .5rem}p{margin:.5rem 0}ul{margin:.5rem 0;padding-left:1.25rem}li{margin:.4rem 0}a{color:var(--link)}
.soft{color:var(--soft)}.draft{border:1px solid var(--line);border-radius:12px;padding:.75rem 1rem}mark{background:var(--mark);color:inherit;border-radius:4px;padding:0 .25rem}
nav{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem}nav>*{display:inline-flex;min-height:2.75rem;align-items:center}</style></head>
<body><main><nav aria-label="The Unsaved"><a href="/">The Unsaved</a>${links}</nav><h1>${title}</h1><p>${escape(about)}</p><p class="soft">Last changed ${updated}</p><p class="draft"><strong>Draft.</strong> ${escape(DRAFT_NOTE.replace('This is a draft. ', ''))}</p>
${parts.map(({ heading, text = [], list }) => `<section>${heading ? `<h2>${escape(heading)}</h2>` : ''}${text.map((t) => `<p>${words(t)}</p>`).join('')}${list ? `<ul>${list.map((t) => `<li>${words(t)}</li>`).join('')}</ul>` : ''}</section>`).join('\n')}
</main></body></html>`;
}
export const LEGAL_IDS = Object.keys(LEGAL) as LegalId[];
