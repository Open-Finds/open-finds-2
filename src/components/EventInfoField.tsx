/** What guests should know: parking, what to bring (founder, 10 Dec). The database allows 2000 characters. */
export function EventInfoField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return <div>
    <label className="block text-label" htmlFor={id}>Event info <span className="text-small font-normal text-muted-foreground">· optional</span></label>
    <textarea id={id} className="ux-field mt-2 min-h-28 w-full py-3" rows={4} maxLength={2000} value={value}
      placeholder="Bring a plate, park on the street" onChange={(e) => onChange(e.target.value)} />
  </div>;
}
