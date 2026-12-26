/** The photographer's name, which Google asks for wherever one of its photos is shown. */
export function PhotoCredit({ credit, className = '' }: { credit: { name: string; uri: string | null }; className?: string }) {
  return (
    <p className={`truncate text-xs text-muted-foreground ${className}`.trim()}>
      Photo: {credit.uri
        ? <a href={credit.uri} target="_blank" rel="noopener noreferrer" draggable={false} className="underline" onClick={(e) => e.stopPropagation()}>{credit.name}</a>
        : credit.name}
    </p>
  );
}
