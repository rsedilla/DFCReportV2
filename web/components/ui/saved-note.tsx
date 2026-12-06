'use client';

import { cn } from '@/lib/utils';

/**
 * A save confirmed where it was made (SKILL.md section 29, decision 0525): a line beginning ✓
 * that says what was saved, and stays until the next change rather than fading, so nobody
 * misses it.
 *
 * The live region is always in the page and only its words change, so a screen reader announces
 * each save, which a status element mounted with its words already in it may not be. `boxed`
 * sets it out on its own, for a save made in a dialog that has closed; without it the line sits
 * beside the button that saved.
 */
export function SavedNote({
  text,
  boxed = false,
  className,
}: {
  text: string | null;
  boxed?: boolean;
  className?: string;
}) {
  return (
    <div aria-live="polite" aria-atomic="true" className={cn(text === null && 'sr-only', className)}>
      {text === null ? null : (
        <p
          role="status"
          className={cn(
            'text-ink text-sm font-semibold',
            boxed && 'border-accent bg-surface mt-2 rounded-xl border px-4 py-3',
          )}
        >
          ✓ {text}
        </p>
      )}
    </div>
  );
}

/** The time a save landed, Manila time, as "9:31 pm" (decision 0525). */
export function savedTime(at: Date = new Date()): string {
  return at
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
    .replace('AM', 'am')
    .replace('PM', 'pm');
}
