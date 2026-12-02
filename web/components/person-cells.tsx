'use client';

import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { BeforeSystemNote } from '@/components/before-system';
import { MoveCellDialog } from '@/components/move-cell-dialog';
import { Button } from '@/components/ui/button';
import { FailureNotice } from '@/components/ui/failure-notice';
import { FRAME } from '@/components/ui/frame';
import { attendedLine, getPersonCellStage } from '@/lib/before-system';
import { cellShortName, getPersonCells } from '@/lib/cells';
import { classificationLabel } from '@/lib/dcc';
import { getMe } from '@/lib/me';
import { describeFailure } from '@/lib/messages';

/**
 * Where a person stands in the Cells, and the one thing to do about it (SKILL.md
 * section 10; decision 0248).
 *
 * **Belonging and leading are shown apart**, because the route returns them apart. A
 * Cell's leader holds no membership row, and whether they should is open, so a leader
 * reads as leading their Cell and is not offered a Cell to join.
 *
 * **No link into the Cell.** Decision 0248 shows a Cell led outside the reader's scope,
 * and the routes under `/cells/{id}` resolve through that Cell's leader, so a link
 * would open a refusal.
 */
export function PersonCells({
  personId,
  personName,
  note,
  className = 'mt-8',
}: {
  personId: string;
  personName: string;
  /** Spacing from what comes before; the person page's column sets its own. */
  className?: string;
  /** A line under the heading, for a screen where a move could be mistaken for part of Save. */
  note?: string;
}) {
  const headingId = useId();
  const [moving, setMoving] = useState(false);

  const cells = useQuery({
    queryKey: ['person-cells', personId],
    queryFn: ({ signal }) => getPersonCells(personId, signal),
  });
  const me = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => getMe(signal) });
  // The person's Cell stage (decision 0521), under `cell.view_subtree` as their Cell is; a
  // reader refused it sees no stage rather than an error.
  const stage = useQuery({
    queryKey: ['person-cell-stage', personId],
    queryFn: ({ signal }) => getPersonCellStage(personId, signal),
    retry: false,
  });
  const mayMoveMembers = (me.data?.capabilities ?? []).some(
    (grant) => grant.capability === 'cell.move_members',
  );
  // Adding needs `cell.manage_membership`, which a Senior Pastor does not hold (decision 0326):
  // offering it would end in a refusal. The route still decides the Cell's scope.
  const mayAddMembers = (me.data?.capabilities ?? []).some(
    (grant) => grant.capability === 'cell.manage_membership',
  );
  // The line names the Primary, so it is for a Leader; a Senior Pastor has no Primary.
  const isLeader = me.data?.roles.includes('LEADER') ?? false;

  return (
    <section aria-labelledby={headingId} className={`${FRAME} ${className}`}>
      <h2 id={headingId} className="field-label">
        Cell Group Information
      </h2>
      {note ? <p className="text-muted mt-1 text-sm leading-relaxed">{note}</p> : null}

      {cells.isPending ? (
        <p className="text-muted mt-3 text-sm">Loading&hellip;</p>
      ) : cells.isError ? (
        <div className="mt-3">
          <FailureNotice failure={describeFailure(cells.error)} />
        </div>
      ) : (
        <>
          {cells.data.membership ? (
            <p className="mt-3 text-sm">
              <span className="font-medium">{cellShortName(cells.data.membership)}</span>
              <span className="text-muted">
                {cells.data.membership.leader
                  ? ` · led by ${cells.data.membership.leader.full_name}`
                  : ''}
              </span>
            </p>
          ) : cells.data.leads.length === 0 ? (
            <p className="text-muted mt-3 text-sm">Not in a Cell.</p>
          ) : null}

          {cells.data.leads.length > 0 ? (
            <p className="mt-3 text-sm">
              Leads{' '}
              {cells.data.leads.map((cell) => cellShortName(cell)).join(', ')}
            </p>
          ) : null}

          {/*
            A move needs `cell.move_members`, which a Leader holds only when ticked Moves
            people (decision 0357): anybody else is offered no button and asks for nothing.
            Adding somebody in no Cell stays every leader's, and is offered to nobody else.
          */}
          {cells.data.membership ? (
            me.data === undefined ? null : mayMoveMembers ? (
              <Button variant="secondary" className="mt-4" onClick={() => setMoving(true)}>
                Change Cell
              </Button>
            ) : isLeader ? (
              <p className="text-muted mt-3 text-sm">Moves to another Cell are made by your Primary.</p>
            ) : null
          ) : cells.data.leads.length === 0 && mayAddMembers ? (
            <Button variant="secondary" className="mt-4" onClick={() => setMoving(true)}>
              Add to Cell
            </Button>
          ) : null}

          {stage.data ? (
            <div className="mt-4">
              <p className="field-label">CG stage</p>
              <p className="mt-1 text-xl font-bold">
                {stage.data.classification
                  ? classificationLabel(stage.data.classification)
                  : 'No stage yet'}
              </p>
              <p className="text-muted mt-1 text-sm">
                {attendedLine(stage.data.attended, stage.data.before_system, 'meeting', 'meetings')}
              </p>
              <BeforeSystemNote personId={personId} />
            </div>
          ) : null}

          <MoveCellDialog
            open={moving}
            onClose={() => setMoving(false)}
            personId={personId}
            personName={personName}
            current={cells.data.membership}
          />
        </>
      )}
    </section>
  );
}
