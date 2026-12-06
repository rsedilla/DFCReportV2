'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { useAwaitingLeader } from '@/components/awaiting-lists';
import { TAB_GRID, TAB_PANE, TAB_ROW, countClasses, tabClasses } from '@/components/ui/frame';
import { getMe } from '@/lib/me';
import { useOffered } from '@/lib/screen-guard';
import { cn } from '@/lib/utils';

/**
 * The tabs of the People item: Add People, the add form, for an account holding `people.create`,
 * and Edit People, the search (decision 0526); then No Leader Yet (decision 0381) and
 * Family Tree (decision 0341) on Full view screens alone. *# of People* is a report and is under Reports (decision 0376). Each is its own
 * address, so Back, a reload and every existing link keep working. The chosen tab opens into
 * the pane that holds everything of it (owner's choice of 2026-10-05). *Absent 3+ Months* is the
 * fourth, on the Full view screens too (decision 0397).
 */
const TABS = [
  // Named for what the tab is for (owner, 2026-10-15, decision 0354); the sidebar item stays
  // People. Add People opens on the form itself, and the search is Edit People (owner, 2026-12-06,
  // decision 0526): a leader tapping Add People met a search box and did not find the form.
  { href: '/people/new', label: 'Add People', name: undefined, fullOnly: false, recordingOnly: false },
  { href: '/people', label: 'Edit People', name: undefined, fullOnly: false, recordingOnly: false },
  // A leader without Full view's people two levels down (decision 0422); a Full view leader
  // reads the same list inside Family Tree.
  { href: '/people/mine', label: 'My People', name: undefined, fullOnly: false, recordingOnly: true },
  // Moved here from Record (decision 0381), with its count.
  { href: '/people/awaiting-leader', label: 'No Leader Yet', name: undefined, fullOnly: true, recordingOnly: false },
  { href: '/family-tree', label: 'Family Tree', name: undefined, fullOnly: true, recordingOnly: false },
  // No count (owner, 2026-10-16, decision 0397).
  { href: '/people/absent', label: 'Absent 3+ Months', name: undefined, fullOnly: true, recordingOnly: false },
] as const;

export function PeopleTabs({
  current,
  children,
}: {
  /**
   * `/network`, Branch, opens for no account since decision 0379 and marks no tab; nor does
   * `null`, a person's page, which no tab lists.
   */
  current: (typeof TABS)[number]['href'] | '/network' | null;
  children: ReactNode;
}) {
  const me = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => getMe(signal) });
  const awaiting = useAwaitingLeader(me.data?.screens === 'FULL');
  // A tab whose page is not on this account's screens is not offered (decision 0379): the
  // Senior Pastors reach a person's page from a name and have no People item, so no tab.
  const offered = useOffered();
  // Add People only for an account that may add a person (decision 0350).
  const mayAdd = (me.data?.capabilities ?? []).some((grant) => grant.capability === 'people.create');
  const shown = TABS.filter(
    (tab) =>
      (tab.href !== '/people/new' || mayAdd) &&
      (!tab.fullOnly || me.data?.screens === 'FULL') &&
      (!tab.recordingOnly || me.data?.screens === 'RECORDING') &&
      offered(tab.href),
  );

  // **The recording screens have the People tab and My People** (decisions 0323 and 0422);
  // Family Tree is the Full view screens' (decision 0341), keyed
  // on the screens the server names and never on a
  // capability. No tabs until the server names the screens either, so no tab flashes (owner,
  // 2026-10-11). The pane stays where it is either way, so the screen inside it is not
  // remounted when the answer arrives and nothing typed into it is lost.
  const tabbed = !me.isPending;

  return (
    <>
      {tabbed && shown.length > 0 ? (
        // Every tab one size (decision 0416).
        <nav aria-label="People" className={cn('mt-6', TAB_GRID, TAB_ROW)}>
          {shown.map((tab) => {
            const active = tab.href === current;

            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                aria-label={tab.name}
                className={tabClasses(active)}
              >
                {tab.label}
                {/* Its count, as it had on Record; a 0 shows no box (decision 0349). */}
                {tab.href === '/people/awaiting-leader' &&
                awaiting.count !== null &&
                awaiting.count !== '0' ? (
                  <span className={countClasses(active)}>{awaiting.count}</span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      ) : null}
      <div className={tabbed && shown.length > 0 ? TAB_PANE : 'mt-6'}>{children}</div>
    </>
  );
}
