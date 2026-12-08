'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useId, useState } from 'react';

import { PAGE_WIDTH } from '@/components/app-shell';
import { FieldPair, FormActions, FormSection } from '@/components/form-section';
import { SectionFrame } from '@/components/section-frame';
import { CellPicker } from '@/components/cell-picker';
import { NameFields } from '@/components/name-fields';
import { PersonPicker } from '@/components/person-picker';
import { PossibleMatches } from '@/components/possible-matches';
import { Button, buttonClasses } from '@/components/ui/button';
import { FailureNotice } from '@/components/ui/failure-notice';
import { Field } from '@/components/ui/field';
import { RadioGroup } from '@/components/ui/radio-group';
import { TextLink } from '@/components/ui/text-link';
import { MatchLink, MatchNote } from '@/components/archived-match';
import { ApiRequestError } from '@/lib/api-client';
import { addCellMember, cellShortName, type CellSummary, membershipFailure } from '@/lib/cells';
import { getPastoralPath } from '@/lib/hierarchy';
import { getMe, holdsWholeChurch } from '@/lib/me';
import { formatMobile } from '@/lib/mobile';
import { idempotencyKeyFor } from '@/lib/idempotency';
import { describeFailure, fieldErrorFor, type Failure } from '@/lib/messages';
import {
  EARLIEST_BIRTHDAY,
  CIVIL_STATUS_OPTIONS,
  SEX_OPTIONS,
  createRegistrar,
  createNetworkAdmin,
  createPerson,
  getPerson,
  networkLabel,
  networkOfSex,
  type CivilStatus,
  shownOnly,
  type DuplicateCandidate,
  type ShownCandidate,
  type PersonFull,
  type Sex,
} from '@/lib/people';
import { todayInManila } from '@/lib/reporting-month';

/**
 * Adding a person (SKILL.md sections 3 and 9).
 *
 * **The duplicate rule is the whole shape of this screen.** Section 3 never
 * auto-merges and never blocks creation; what it does is refuse to create
 * silently past a strong candidate. So the API answers `409` with the candidates
 * it found, this screen shows them, and the encoder either opens one — because it
 * is the same person — or says these are different people and resubmits.
 *
 * **A candidate outside the viewer's scope carries no tier and no reasons, and
 * that is a security rule rather than a gap.** Three rulings record three
 * attempts at it: withholding the reasons left the tier, which is derived from
 * which rule fired and leaks the same fact; withholding the tier left membership
 * of the list, which leaks it again. What may be said is that the person is a
 * possible match — which is all section 3 needs, because the answer is to ask the
 * leader who holds them.
 *
 * **Birthday and mobile number are required, unless *Not given yet* is ticked**
 * (decision 0328). The tick is what keeps a required field from being filled with a
 * guess, which for a birthday would make false Tier 1 matches that refuse real people.
 */
export default function NewPersonPage() {
  return (
    <>
      <NewPersonForm />
    </>
  );
}

/** *Not given yet* under a required detail (decision 0328). A 24px box, so 2.5.8 holds. */
function NotGivenTick({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-3">
      <input
        id={id}
        type="checkbox"
        className="accent-accent size-6 shrink-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id} className="text-sm">
        Not given yet
      </label>
    </div>
  );
}

const EMPTY = {
  title: '',
  first_name: '',
  middle_name: '',
  last_name: '',
  sex: '' as Sex | '',
  civil_status: '' as CivilStatus | '',
  birth_date: '',
  mobile_number: '',
};

function NewPersonForm() {
  const router = useRouter();
  const [values, setValues] = useState(EMPTY);
  // Whether the duplicate check is paused, which holds the save (decision 0449).
  const [checkPaused, setCheckPaused] = useState(false);
  const [leaderId, setLeaderId] = useState<string | null>(null);
  const [leaderName, setLeaderName] = useState<string | null>(null);
  const [leaderTouched, setLeaderTouched] = useState(false);

  // **The leader starts as the person adding, where they hold an assignment or a root seat**
  // (owner's design, 2026-09-19), and only while the new person's sex allows it: a leader
  // leads within their own Network (sections 4 and 5), so a default the server would refuse
  // is not offered. An administrator outside the pastoral structure is not offered at all,
  // which `CLAUDE.md` records as open. The picker still changes it.
  const me = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => getMe(signal) });
  // **Only the Admin is shown the title and sends it** (decision 0374): `people.set_title`.
  const mayTitle = holdsWholeChurch(me.data, 'people.set_title');
  // **The one form that gives a Network Admin account** (section 7, decision 0469): this form
  // with no leader, no Cell, and an email. The server refuses anybody else.
  const search = useSearchParams();
  const asked = search.get('as');
  const mayGiveAccounts = holdsWholeChurch(me.data, 'accounts.manage');
  // **And the one that gives a Registrar account** (decision 0499): the same form, its own
  // record outside the tree, in no count of people, kept apart from any record the person has.
  const forRegistrar = asked === 'registrar' && mayGiveAccounts;
  const forNetworkAdmin = (asked === 'network-admin' && mayGiveAccounts) || forRegistrar;
  const [email, setEmail] = useState('');
  const myPath = useQuery({
    queryKey: ['pastoral-path', me.data?.person_id],
    queryFn: ({ signal }) => getPastoralPath(me.data?.person_id ?? '', signal),
    enabled: me.data?.person_id !== undefined,
    retry: false,
  });
  const mine = useQuery({
    queryKey: ['person', me.data?.person_id],
    queryFn: ({ signal }) => getPerson(me.data?.person_id ?? '', signal),
    enabled: me.data?.person_id !== undefined,
    retry: false,
  });
  const myEntries = myPath.data?.data ?? [];
  // **Sex is already decided for a leader under a leader** (section 4, decision 0373, replacing
  // decision 0305's pre-selected choice): a path of two or more. Everyone they may place the new
  // person under is in their own Network (section 5), so the server accepts their own sex alone
  // and a choice could only be refused. A Network root and anybody outside the tree add people
  // to both Networks, so they choose. Decided by the tree, never by the role.
  const decidedSex: Sex | null =
    myEntries.length >= 2 && mine.data !== undefined ? mine.data.sex : null;
  const sex: Sex | '' = decidedSex ?? values.sex;
  // Until the tree has answered, neither is shown, so a leader never sees the choice flash.
  const sexSettled =
    !me.isPending &&
    (me.data?.person_id === undefined ||
      ((myPath.isSuccess || myPath.isError) &&
        (myEntries.length < 2 || mine.isSuccess || mine.isError)));
  const self =
    (myEntries.length >= 2 || myEntries[0]?.network_root) &&
    mine.data !== undefined &&
    (sex === '' || sex === mine.data.sex)
      ? myEntries[myEntries.length - 1]
      : null;
  const chosenLeaderId = leaderTouched ? leaderId : (self?.id ?? null);
  const chosenLeaderName = leaderTouched ? leaderName : self ? `${self.full_name} (you)` : null;
  const [candidates, setCandidates] = useState<ShownCandidate[] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});

  /**
   * The Cell to place the new person in, if any.
   *
   * **A second write, after the person exists** (`docs/DESIGN_RECONCILIATION.md`). A
   * membership needs a person to belong, so the Cell is added once creation succeeds,
   * under `cell.manage_membership`. If that refusal comes, the person is still created,
   * and `cellRefused` says so rather than leaving the Cell silently unset.
   */
  const [pickedCell, setCell] = useState<CellSummary | null>(null);
  const [cellRefused, setCellRefused] = useState<{ person: PersonFull; failure: Failure } | null>(
    null,
  );
  // Their Network follows the sex chosen above (section 4), so the Cells narrow to it; with no
  // sex chosen yet nothing is narrowed. A Cell chosen and then narrowed away is no longer chosen.
  const network = networkOfSex(sex);
  const cell = pickedCell !== null && (network === null || pickedCell.network === network)
    ? pickedCell
    : null;
  // The leader's name as the search reads it: never the "(you)" the field shows.
  const chosenLeaderSearchName = leaderTouched ? leaderName : (self?.full_name ?? null);

  /**
   * **Accumulated, never replaced.** Each refusal carries only the Tier 1
   * candidates still unacknowledged, so acknowledging the newest set alone drops
   * the earlier ones and the next attempt is refused on those again. With a
   * second candidate appearing between two attempts — which section 2 names
   * initial encoding across many hands as the likeliest source of — the button
   * alternates for ever, and section 3's rule that the system never blocks
   * creation is broken by the screen meant to satisfy it.
   */
  const [acknowledged, setAcknowledged] = useState<string[]>([]);

  /**
   * The idempotency key for the write as it currently stands.
   *
   * **One key per body, not one key per attempt** — and the difference is the
   * whole rule. A key exists so that a *bare retry of an unchanged body* replays
   * the stored answer instead of writing twice (section 23). A body that has
   * changed is a different logical write, and section 22 makes reusing a key
   * with a different body `IDEMPOTENCY_KEY_REUSED`, which it defines as
   * permanent and never to be retried.
   *
   * Holding one key across the acknowledgement round trip therefore does not
   * merely fail to help — it makes creation past a Tier 1 candidate impossible.
   * The refusal is a 409, section 22 stores a 4xx against the key, and the
   * resubmission adds `acknowledged_duplicate_ids`, so the fingerprint differs
   * and the second request is refused permanently with no way forward. That was
   * a real defect here, introduced by the fix for the opposite one.
   *
   * So every change to what will be sent mints a new key: the fields, the two
   * radio groups, the pastoral leader, and the acknowledgement set.
   */
  const [writeKey, setWriteKey] = useState(() => crypto.randomUUID());

  /** Call wherever the body changes. See `writeKey`. */
  function beginNewWrite() {
    setWriteKey(crypto.randomUUID());
  }

  function set(key: keyof typeof EMPTY, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    beginNewWrite();
  }

  const [notGiven, setNotGiven] = useState({ birth_date: false, mobile_number: false });

  function tickNotGiven(key: keyof typeof notGiven, checked: boolean) {
    setNotGiven((current) => ({ ...current, [key]: checked }));
    beginNewWrite();
  }

  // The decided sex arrives after the page loads and changes the body, so it takes a new key
  // like any other change (see `writeKey`), adjusted during render rather than in an effect.
  const [keyedDecidedSex, setKeyedDecidedSex] = useState(decidedSex);
  if (keyedDecidedSex !== decidedSex) {
    setKeyedDecidedSex(decidedSex);
    beginNewWrite();
  }

  const create = useMutation({
    // The key travels with the attempt rather than being read from state.
    // `setWriteKey` does not apply until the next render, so a mutation started
    // in the same handler that reset the key would still send the old one —
    // which is exactly the permanent refusal this is here to avoid.
    mutationFn: async ({ acknowledgedIds, key }: { acknowledgedIds: string[]; key: string }) => {
      const fields = {
        ...(mayTitle ? { title: values.title.trim() || null } : {}),
        first_name: values.first_name.trim(),
        middle_name: values.middle_name.trim() || null,
        last_name: values.last_name.trim(),
        sex: sex as Sex,
        civil_status: values.civil_status as CivilStatus,
        birth_date: notGiven.birth_date ? null : values.birth_date || null,
        birth_date_not_given: notGiven.birth_date || undefined,
        mobile_number: notGiven.mobile_number ? null : values.mobile_number.trim() || null,
        mobile_number_not_given: notGiven.mobile_number || undefined,
        acknowledged_duplicate_ids: acknowledgedIds.length > 0 ? acknowledgedIds : undefined,
      };
      if (forNetworkAdmin) {
        const made = await (forRegistrar ? createRegistrar : createNetworkAdmin)(
          { ...fields, email: email.trim() },
          key,
        );
        router.push(`/people/${made.person_id}?view=account`);
        return null;
      }
      return createPerson({ ...fields, pastoral_leader_id: chosenLeaderId as string }, key);
    },
    onSuccess: async (person) => {
      if (person === null) {
        return;
      }
      if (cell) {
        try {
          await addCellMember(cell.id, person.id, idempotencyKeyFor('add', cell.id, person.id));
        } catch (error) {
          setCellRefused({
            person,
            failure: membershipFailure(
              error,
              person.full_name,
              cellShortName({ ...cell, day_of_week: cell.schedule.day_of_week }),
            ),
          });
          return;
        }
      }

      router.push(`/people/${person.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'DUPLICATE_ACKNOWLEDGEMENT_REQUIRED') {
        // Only a candidate in scope is ever refused on (section 3), so none is withheld.
        setCandidates(shownOnly((error.details.candidates as DuplicateCandidate[]) ?? []));
        setFailure(null);
        return;
      }

      const next: Record<string, string | null> = {};
      for (const field of [
        'first_name',
        'last_name',
        'birth_date',
        'birth_date_not_given',
        'mobile_number',
        'mobile_number_not_given',
        'email',
      ]) {
        next[field] = fieldErrorFor(error, field);
      }
      setFieldErrors(next);
      setFailure(Object.values(next).some(Boolean) ? null : describeFailure(error));
    },
  });

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    setFieldErrors({});
    setCandidates(null);
    create.mutate({ acknowledgedIds: [], key: writeKey });
  }

  if (cellRefused) {
    return (
      <main id="main" className={PAGE_WIDTH.READING}>
      <SectionFrame section="people">
        <h1 className="text-xl font-semibold tracking-tight">
          {cellRefused.person.full_name} was added
        </h1>
        <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed">
          They were not added to the Cell you chose. You can add them to a Cell from their
          record.
        </p>

        <div className="mt-6">
          <FailureNotice failure={cellRefused.failure} />
        </div>

        <div className="mt-6">
          <Link
            href={`/people/${cellRefused.person.id}`}
            className={buttonClasses('primary')}
          >
            Open their record
          </Link>
        </div>
      </SectionFrame>
      </main>
    );
  }

  if (candidates) {
    return (
      <main id="main" className={PAGE_WIDTH.READING}>
      <SectionFrame section="people">
        <h1 className="text-xl font-semibold tracking-tight">Is this someone already recorded?</h1>
        <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed">
          Before {values.first_name} {values.last_name} is added, check these. Recording one
          person twice splits their history in two, and the two records are hard to put back
          together.
        </p>

        <ul className="border-line divide-line mt-6 divide-y border-t border-b">
          {candidates.map((candidate) => (
            <li key={candidate.id} className="py-4">
              <p className="font-medium">{candidate.full_name}</p>
              <p className="text-muted font-mono text-sm">{candidate.member_id}</p>

              {/*
                Withheld is read from the API's own flag, not inferred from a
                missing tier: section 8 protects every field the matching rules
                read, and the API already states which candidates it redacted.
                Guessing that from the shape of the payload would render
                "visible to their own leaders" for somebody the viewer pastors,
                the first time a rule matches without pushing a reason.
              */}
              <MatchNote candidate={candidate} adding className="mt-2" />

              <MatchLink candidate={candidate} className="mt-2 text-sm" />
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap gap-3">
          <Button
            disabled={create.isPending}
            onClick={() => {
              // Union, not replace. See `acknowledged` above.
              const union = Array.from(
                new Set([...acknowledged, ...candidates.map((candidate) => candidate.id)]),
              );
              setAcknowledged(union);
              // A new key, because this body differs from the one the refusal
              // was stored against. See `writeKey`.
              const key = crypto.randomUUID();
              setWriteKey(key);
              create.mutate({ acknowledgedIds: union, key });
            }}
          >
            {create.isPending ? 'Adding…' : 'These are different people — add anyway'}
          </Button>
          <Button variant="secondary" onClick={() => setCandidates(null)}>
            Back
          </Button>
        </div>
      </SectionFrame>
      </main>
    );
  }

  return (
    <main id="main" className={PAGE_WIDTH.READING}>
      {/* The plain form is the Add People tab (decision 0526), so it needs no way back. */}
      <SectionFrame section="people" peopleTab={forNetworkAdmin || forRegistrar ? undefined : '/people/new'}>
      {forNetworkAdmin ? (
        <p className="text-sm">
          <TextLink href="/admin?tab=accounts">Back to Accounts</TextLink>
        </p>
      ) : null}
      <h1 className={forNetworkAdmin ? 'mt-4 text-xl font-semibold tracking-tight' : 'text-xl font-semibold tracking-tight'}>
        {forRegistrar ? 'Add a Registrar account' : forNetworkAdmin ? 'Add a Network Admin' : 'Add a person'}
      </h1>
      <p className="text-muted mt-2 max-w-2xl text-sm leading-relaxed">
        {forRegistrar
          ? 'A record of its own, under their real name, kept apart from any record they already have. It has no leader and no Cell, and is in no count of people. The match check below will find their own record: that is expected.'
          : forNetworkAdmin
          ? 'Their Network is set from their sex. They have no leader and no Cell, and are in no count of people.'
          : 'As you type their name, DREAMS checks the whole church for a record already there, so nobody is added twice.'}
      </p>

      <form onSubmit={onSubmit} className="mt-8 flex flex-col" data-form-layout noValidate>
        <FailureNotice failure={failure} />

        <FormSection title="Name" description="As they write it, so they can be found again.">
          <NameFields
            values={values}
            errors={fieldErrors}
            onChange={(key, value) => set(key, value)}
            note="Middle name is optional. A generational suffix such as Jr or III belongs with the last name."
            showTitle={mayTitle}
          />
        </FormSection>

        <FormSection
          title="About them"
          description="Tick Not given yet where they would rather not say."
        >
          <FieldPair>
            {/*
              Section 4 assigns the Network from sex rather than proposing it, and the
              mapping is total — so the consequence is stated here as a fact rather
              than as a step to confirm. A confirmation of a tautology gets clicked
              unread.
            */}
            {!sexSettled ? (
              <div>
                <p className="field-label">Sex</p>
                <p className="text-muted mt-1.5 text-sm">Loading&hellip;</p>
              </div>
            ) : decidedSex !== null ? (
              // Stated, not offered (decision 0373): the one answer the server would accept.
              <div>
                <p className="field-label">Sex</p>
                <p className="mt-1.5">
                  <strong>{decidedSex === 'MALE' ? 'Male' : 'Female'}</strong> ·{' '}
                  {networkLabel(networkOfSex(decidedSex))}
                </p>
                <p className="text-muted mt-1 text-sm leading-relaxed">
                  Set from your Network. A {decidedSex === 'MALE' ? 'woman' : 'man'} is added by a
                  leader in the {networkLabel(networkOfSex(decidedSex === 'MALE' ? 'FEMALE' : 'MALE'))}.
                </p>
              </div>
            ) : (
              <RadioGroup
                legend="Sex"
                name="sex"
                required
                description="This decides their Network: men join the Men’s Network and women the Women’s. Correcting it later is a separate, recorded action."
                descriptionBelow
                options={SEX_OPTIONS}
                value={sex}
                onChange={(next) => set('sex', next)}
              />
            )}

            <RadioGroup
              legend="Civil status"
              name="civil_status"
              required
              options={CIVIL_STATUS_OPTIONS}
              value={values.civil_status}
              onChange={(next) => set('civil_status', next)}
            />
          </FieldPair>

          <FieldPair>
            {/* Both required unless Not given yet is ticked, and nothing stores the tick (decision 0328). */}
            <div className="flex flex-col gap-2">
              <Field
                label="Birthday (required)"
                type="date"
                // From 1900 to today, so the year takes four digits (decision 0487).
                min={EARLIEST_BIRTHDAY}
                max={todayInManila()}
                name="birth_date"
                autoComplete="off"
                value={notGiven.birth_date ? '' : values.birth_date}
                disabled={notGiven.birth_date}
                error={fieldErrors.birth_date ?? fieldErrors.birth_date_not_given}
                onChange={(event) => set('birth_date', event.target.value)}
              />
              {/* Hidden once something is typed, so a value and a tick never show together. */}
              {notGiven.birth_date || values.birth_date === '' ? (
                <NotGivenTick
                  checked={notGiven.birth_date}
                  onChange={(checked) => tickNotGiven('birth_date', checked)}
                />
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Field
                label="Mobile number (required)"
                type="tel"
                name="mobile_number"
                autoComplete="off"
                value={notGiven.mobile_number ? '' : values.mobile_number}
                disabled={notGiven.mobile_number}
                error={fieldErrors.mobile_number ?? fieldErrors.mobile_number_not_given}
                onChange={(event) => set('mobile_number', event.target.value)}
                // Written with hyphens as the box is left (lib/mobile.ts), so it is seen before saving.
                onBlur={(event) => {
                  const next = formatMobile(event.target.value);
                  if (next !== event.target.value) {
                    set('mobile_number', next);
                  }
                }}
              />
              {notGiven.mobile_number || values.mobile_number.trim() === '' ? (
                <NotGivenTick
                  checked={notGiven.mobile_number}
                  onChange={(checked) => tickNotGiven('mobile_number', checked)}
                />
              ) : null}
            </div>
          </FieldPair>

          {/*
            **The pre-flight lookup, which is why section 3 has that endpoint.**
            Creation can only ever refuse on Tier 1, so without this every Tier 2
            match would be "computed and discarded" — section 3's own words for the
            failure it exists to prevent, and section 9 makes it the first step of
            registering a VIP.

            Advisory, never blocking: section 3 says the system never blocks
            creation, and a weaker match is something for the encoder to look at
            rather than something to answer.
          */}
          {forNetworkAdmin ? (
            <Field
              label="Email address (required)"
              type="email"
              name="email"
              autoComplete="off"
              value={email}
              error={fieldErrors.email}
              onChange={(event) => {
                setEmail(event.target.value);
                beginNewWrite();
              }}
            />
          ) : null}

          <PossibleMatches
            firstName={values.first_name}
            lastName={values.last_name}
            birthDate={notGiven.birth_date ? '' : values.birth_date}
            mobileNumber={notGiven.mobile_number ? '' : values.mobile_number}
            onPausedChange={setCheckPaused}
          />
        </FormSection>

        {forNetworkAdmin ? null : (
        <FormSection
          title="Where they belong"
          description="Choose the leader first: their Cell Groups are listed first."
        >
          <FieldPair>
            <PersonPicker
              legend="Their leader"
              description="The person who disciples them. Only this leader and the leaders above can see and edit their details."
              searchLabel="Search for a leader by name"
              describeWhenChosen
              selectedId={chosenLeaderId}
              selectedName={chosenLeaderName}
              onSelect={(person) => {
                setLeaderTouched(true);
                setLeaderId(person?.id ?? null);
                setLeaderName(person?.full_name ?? null);
                // The leader is in the body, so changing it is a different write.
                // Without this, a `SCOPE_DENIED` or a cross-Network refusal — both
                // 4xx, both stored — left the key spent, and picking a valid leader
                // then met `IDEMPOTENCY_KEY_REUSED` with no way to finish the record.
                beginNewWrite();
              }}
            />

            {/* It follows the leader field above, so changing the leader changes whose Cells come first. */}
            <CellPicker
              label="Their Cell Group"
              description="The Cell Group they will attend. Optional; you can add it later from their record."
              describeWhenChosen
              leaderId={chosenLeaderId}
              leaderName={chosenLeaderSearchName}
              network={network}
              selected={cell}
              onSelect={setCell}
            />
          </FieldPair>
        </FormSection>
        )}

        {/* A stage is worked out from Sundays and never set by hand (section 9, decision 0247). */}
        {forNetworkAdmin ? null : (
        <FormSection title="DCC stage">
            <p className="text-muted text-sm leading-relaxed">
              None yet. VIP, 2nd Timer, up to Regular: set automatically from the Sundays they
              attend, so there is nothing to choose.
            </p>
        </FormSection>
        )}

        <FormActions>
          {/* Held while the duplicate check is paused (decision 0449): a match in another branch
              is shown only by that check. */}
          <Button
            type="submit"
            disabled={
              create.isPending ||
              checkPaused ||
              (forNetworkAdmin ? email.trim() === '' : !chosenLeaderId)
            }
          >
            {create.isPending
              ? 'Adding…'
              : checkPaused
                ? 'Add Person (after the check)'
                : forNetworkAdmin
                  ? 'Add and send activation email'
                  : 'Add Person'}
          </Button>
        </FormActions>
      </form>
    </SectionFrame>
      </main>
  );
}
