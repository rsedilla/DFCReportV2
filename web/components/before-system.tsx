'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { FailureNotice } from '@/components/ui/failure-notice';
import { RadioGroup } from '@/components/ui/radio-group';
import {
  beforeCountLabel,
  getBeforeSystem,
  saveBeforeSystem,
  stageFor,
  type BeforeSystem,
} from '@/lib/before-system';
import { classificationLabel, type PersonDccAttendance } from '@/lib/dcc';
import { idempotencyKeyFor, useWriteKey } from '@/lib/idempotency';
import { getMe } from '@/lib/me';
import { describeFailure } from '@/lib/messages';

const COUNTS = ['0', '1', '2', '3', '4', '5'] as const;
type Count = (typeof COUNTS)[number];
const OPTIONS = COUNTS.map((value) => ({ value, label: beforeCountLabel(Number(value)) }));

/**
 * The count before the system, as the Admin or a Network Admin reads it, or nothing for
 * anybody else (decision 0521). Only those two roles ask, so nobody else sends a request the
 * server would refuse; a Network Admin outside the person's Network is refused and sees
 * nothing either.
 */
export function useBeforeSystem(personId: string) {
  const me = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => getMe(signal) });
  const asks =
    (me.data?.roles ?? []).includes('ADMIN') || (me.data?.roles ?? []).includes('NETWORK_ADMIN');

  return useQuery({
    queryKey: ['before-system', personId],
    queryFn: ({ signal }) => getBeforeSystem(personId, signal),
    enabled: asks,
    retry: false,
  });
}

/**
 * Who set the count and when, and the link that changes it, under a stage (decision 0521).
 * Shown to the Admin and a Network Admin alone.
 */
export function BeforeSystemNote({ personId }: { personId: string }) {
  const queryClient = useQueryClient();
  const count = useBeforeSystem(personId);
  const [open, setOpen] = useState(false);

  // What is recorded here, for the dialog's stage previews: read from the two cards' own
  // queries, which the person page has already made, and left out where a reader has neither.
  const recorded = {
    dcc:
      queryClient.getQueryData<InfiniteData<PersonDccAttendance>>(['person-dcc', personId])
        ?.pages[0]?.attended ?? null,
    cell:
      queryClient.getQueryData<{ attended: number }>(['person-cell-stage', personId])?.attended ??
      null,
  };

  if (!count.data) {
    return null;
  }
  const data = count.data;

  return (
    <>
      {data.set ? (
        <p className="text-muted mt-1 text-sm">
          Set by {data.set.by.name} on {longDay(data.set.at)}
          {data.open && !data.may_change ? '. Only the Admin can change it now.' : ''}
        </p>
      ) : null}
      {data.may_change ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-accent focus-visible:outline-accent mt-1 inline-flex min-h-11 items-center rounded-md text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Change before the system
        </button>
      ) : null}
      <BeforeSystemDialog
        open={open}
        onClose={() => setOpen(false)}
        personId={personId}
        current={data}
        recorded={recorded}
      />
    </>
  );
}

/**
 * Setting or changing the counts (decision 0521): DCC Sundays and Cell Group meetings before
 * the system, each None to "Regular", one reason for both, and each stage as it will read.
 */
function BeforeSystemDialog({
  open,
  onClose,
  personId,
  current,
  recorded,
}: {
  open: boolean;
  onClose: () => void;
  personId: string;
  current: BeforeSystem;
  recorded: { dcc: number | null; cell: number | null };
}) {
  const queryClient = useQueryClient();
  const reasonId = useId();
  const [dcc, setDcc] = useState<Count>(String(current.dcc_count) as Count);
  const [cell, setCell] = useState<Count>(String(current.cell_count) as Count);
  const [reason, setReason] = useState('');
  const changing = current.set !== null;

  const [writeKey, renewWriteKey] = useWriteKey();
  const save = useMutation({
    mutationFn: () =>
      saveBeforeSystem(
        personId,
        {
          dcc_count: Number(dcc),
          cell_count: Number(cell),
          reason: reason.trim(),
          version: current.version,
        },
        idempotencyKeyFor('before-system', writeKey, personId, dcc, cell, reason.trim()),
      ),
    onSuccess: async () => {
      renewWriteKey();
      await queryClient.invalidateQueries({ queryKey: ['before-system', personId] });
      await queryClient.invalidateQueries({ queryKey: ['person-dcc', personId] });
      await queryClient.invalidateQueries({ queryKey: ['person-cell-stage', personId] });
      close();
    },
  });

  function close() {
    save.reset();
    setDcc(String(current.dcc_count) as Count);
    setCell(String(current.cell_count) as Count);
    setReason('');
    onClose();
  }

  const preview = (label: string, here: number | null, before: number, one: string, many: string) =>
    here === null ? null : (
      <p className="text-sm">
        <span className="font-semibold">
          {label}: {labelOf(stageFor(here + before))}
        </span>
        , with the {here} {here === 1 ? one : many} recorded here.
      </p>
    );

  return (
    <Dialog
      open={open}
      onClose={close}
      title={changing ? 'Change before the system' : 'Before the system'}
    >
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim() !== '') {
            save.mutate();
          }
        }}
      >
        <p className="text-muted text-sm leading-relaxed">
          {current.set
            ? `Set by ${current.set.by.name} on ${longDay(current.set.at)}: “${current.set.reason}”`
            : 'How many times did this person attend before it was recorded here? Each stage counts these and every time recorded here.'}
        </p>

        <div className="flex flex-col gap-2">
          <RadioGroup
            legend="DCC Sundays before the system"
            name="before-system-dcc"
            options={OPTIONS}
            value={dcc}
            onChange={setDcc}
            columns={2}
          />
          {preview('DCC stage', recorded.dcc, Number(dcc), 'Sunday', 'Sundays')}
        </div>

        <div className="flex flex-col gap-2">
          <RadioGroup
            legend="Cell Group meetings before the system"
            name="before-system-cell"
            options={OPTIONS}
            value={cell}
            onChange={setCell}
            columns={2}
          />
          {preview('CG stage', recorded.cell, Number(cell), 'meeting', 'meetings')}
        </div>

        <div>
          <label htmlFor={reasonId} className="field-label block">
            {changing ? 'Why are you changing it? (required)' : 'Reason (required)'}
          </label>
          <textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            maxLength={500}
            className="border-edge focus-visible:outline-accent mt-2 w-full border px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
          />
        </div>

        {save.isError ? <FailureNotice failure={describeFailure(save.error)} /> : null}

        <DialogActions>
          <Button type="submit" disabled={reason.trim() === '' || save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          {reason.trim() === '' ? (
            <p className="text-muted text-sm lg:self-center">Give the reason first.</p>
          ) : null}
        </DialogActions>
      </form>
    </Dialog>
  );
}

function labelOf(stage: ReturnType<typeof stageFor>): string {
  return stage === null ? 'No stage yet' : classificationLabel(stage);
}

/** "1 December 2026", in Manila. */
function longDay(instant: string): string {
  return new Date(instant).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Manila',
  });
}
