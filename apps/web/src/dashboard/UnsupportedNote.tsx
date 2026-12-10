// A card whose numbers cannot follow the Dashboard filters yet. Not an error, not an empty result: the data exists, this item just ignores filters,
// so it says so (role="status" + its own heading) instead of showing a number that would not match the filters.
import { useId } from 'react';
import { Info } from 'lucide-react';

export function UnsupportedNote({ title, message, testId }: { title: string; message: string; testId?: string }) {
  const id = useId();
  return <section className="card" data-testid={testId} data-state="unsupported" aria-labelledby={`${id}t`}>
    <h3 id={`${id}t`}>{title}</h3>
    <p role="status" className="m-0 flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/40 px-3 py-3 text-sm text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{message}</span>
    </p>
  </section>;
}
