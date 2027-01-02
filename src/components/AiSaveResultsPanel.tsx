import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ThumbsDown } from 'lucide-react';
import { Button } from './ui/button';
import { copyToClipboard } from '../lib/invite';
import {
  dislikedVenues, fetchAiSaveResults, fromStart, REASON_LABELS, rightFirstTimeRate, savedRate, SEARCH_OUTCOME_LABELS,
  searchOutcomes, summarize, testSetRows, wasSaved, type AiSaveResult, type Tally,
} from '../lib/aiSaveResults';
import { QuokkaLoading } from './Quokka';

const pct = (value: number | null) => (value === null ? '–' : `${value}%`);

function TallyTable({ title, groups }: { title: string; groups: Record<string, Tally> }) {
  const names = Object.keys(groups).sort((a, b) => groups[b].total - groups[a].total);
  if (!names.length) return null;
  return <section className="grid gap-2">
    <h3 className="text-heading text-foreground">{title}</h3>
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-small">
        <thead className="text-left text-muted-foreground">
          <tr><th className="p-3 font-medium">Group</th><th className="p-3 font-medium">Saves</th><th className="p-3 font-medium">Marked wrong</th>
            <th className="p-3 font-medium">Right first time (est.)</th></tr>
        </thead>
        <tbody>
          {names.map(name => {
            const tally = groups[name];
            return <tr key={name} className="border-t border-border tabular-nums">
              <td className="p-3 capitalize text-foreground">{name}</td>
              <td className="p-3">{tally.total}</td>
              <td className="p-3">{tally.dislikes}</td>
              <td className="p-3">{pct(rightFirstTimeRate(tally))}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </section>;
}

/** Every attempt since attempts were recorded from the start: how many ended saved, and how the searches ended. */
function AttemptsSection({ rows }: { rows: AiSaveResult[] }) {
  const started = fromStart(rows);
  if (!started.length) return null;
  const outcomes = searchOutcomes(rows);
  const keys = (Object.keys(outcomes) as (keyof typeof outcomes)[]).sort((a, b) => (outcomes[b] ?? 0) - (outcomes[a] ?? 0));
  return <section className="grid gap-2">
    <h3 className="text-heading text-foreground">Every attempt</h3>
    <p className="text-small text-muted-foreground">
      <span className="tabular-nums">{started.filter(wasSaved).length}</span> of <span className="tabular-nums">{started.length}</span> attempts
      ended with a venue saved (<span className="tabular-nums">{pct(savedRate(rows))}</span>), screenshots included. Counts every search
      started since 1 December 2026, including ones that found nothing and were closed.
    </p>
    <ul className="grid gap-1 text-small" aria-label="How the searches ended">
      {keys.map(key => <li key={key} className="flex justify-between gap-3 rounded-md border border-border bg-card px-3 py-2">
        <span className="text-foreground">{SEARCH_OUTCOME_LABELS[key]}</span><span className="tabular-nums text-muted-foreground">{outcomes[key]}</span>
      </li>)}
    </ul>
  </section>;
}

/** The latest attempts that showed an error code (Code: SIGNED-OUT …), newest first, so a report can be looked up. */
function ErrorCodesSection({ rows }: { rows: AiSaveResult[] }) {
  const failed = rows.filter(row => row.error_code).slice(0, 30);
  if (!failed.length) return null;
  return <section className="grid gap-2">
    <h3 className="text-heading text-foreground">Error codes shown</h3>
    <ul className="grid gap-2" aria-label="Attempts that showed an error code">
      {failed.map(row => <li key={`${row.user_id}:${row.attempt_id}`} className="rounded-lg border border-border bg-card p-3 text-small">
        <p className="flex flex-wrap items-center gap-2 text-foreground">
          <span className="font-medium">{row.error_code}</span>
          <span className="capitalize text-muted-foreground">· {row.platform}</span>
          <span className="tabular-nums text-muted-foreground">· {new Date(row.updated_at).toLocaleString()}</span>
        </p>
        {row.link && <a className="break-all text-info underline" href={row.link} target="_blank" rel="noopener noreferrer">{row.link}</a>}
      </li>)}
    </ul>
  </section>;
}

/** The admin "AI Save results" tab: the success rate, by site and by how the venue was found, and the 👎 posts to turn into tests. */
export function AiSaveResultsPanel() {
  const [rows, setRows] = useState<AiSaveResult[]>();
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setRows(await fetchAiSaveResults()); }
    catch { setError('Could not load the results. Only an admin can see them.'); setRows([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const summary = useMemo(() => summarize(rows ?? []), [rows]);
  const disliked = useMemo(() => dislikedVenues(rows ?? []), [rows]);
  if (!rows) return <QuokkaLoading />;

  const { all } = summary;
  const stats: [string, string, string][] = [
    ['Saves tracked', String(all.total), 'The latest 1,000 AI Save results.'],
    ['Venues marked wrong', String(all.dislikes), 'What people told us.'],
    ['Right first time (est.)', pct(rightFirstTimeRate(all)), 'Saves that needed no help, less the ones marked wrong.'],
  ].map(([a, b, c]) => [a as string, b as string, c as string]);

  return <div className="grid gap-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-title text-foreground">AI Save results</h2>
      <Button type="button" size="sm" variant="outline" onClick={() => void load()}><RefreshCw aria-hidden="true" /> Refresh</Button>
    </div>
    {error && <p role="alert" className="rounded-md border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-text">{error}</p>}
    {!error && all.total === 0 && <p className="rounded-lg border border-border bg-card p-6 text-center text-muted-foreground">No results yet. They appear as people use AI Save.</p>}
    {all.total > 0 && <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map(([label, value, hint]) => <div key={label} className="rounded-lg border border-border bg-card p-4">
          <p className="text-small text-muted-foreground">{label}</p>
          <p className="text-title tabular-nums text-foreground">{value}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>)}
      </div>
      <AttemptsSection rows={rows} />
      <ErrorCodesSection rows={rows} />
      <TallyTable title="By site and kind of post" groups={summary.byGroup} />
      <TallyTable title="By how the venue was found" groups={summary.byFoundBy} />
      <section className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-heading text-foreground">Marked wrong ({disliked.length})</h3>
          <Button type="button" size="sm" variant="outline" disabled={!disliked.some(({ row }) => row.link)}
            onClick={async () => setCopied(await copyToClipboard(testSetRows(rows).join('\n')))}>
            {copied ? 'Copied' : 'Copy as test-set rows'}
          </Button>
        </div>
        {disliked.length === 0 ? <p className="text-small text-muted-foreground">Nothing marked wrong yet.</p> : <ul className="grid gap-2">
          {disliked.slice(0, 30).map(({ row, key, name, reason, note }) => <li key={key} className="rounded-lg border border-border bg-card p-3 text-small">
            <p className="flex items-center gap-2 text-foreground"><ThumbsDown size={14} aria-hidden="true" />
              <span className="capitalize">{row.platform}{row.post_kind !== 'unknown' ? ` ${row.post_kind}` : ''}</span>
              <span className="text-muted-foreground">· {name ?? 'nothing saved'} ({row.outcome}, {row.found_by.replace('_', ' ')})</span></p>
            <p className="text-muted-foreground">{reason ? REASON_LABELS[reason] : 'No reason given'}{note ? ` · “${note}”` : ''}</p>
            {row.link && <a className="break-all text-info underline" href={row.link} target="_blank" rel="noopener noreferrer">{row.link}</a>}
          </li>)}
        </ul>}
      </section>
    </>}
  </div>;
}
