# 2026-12-01 — Attendance before the system counts toward a person's stage

Owner rulings of 2026-11-30 and 2026-12-01, asked one at a time, each after a look at how
other systems handle a balance carried in from before them (ERPNext, Zoho, Planning Center,
ChurchApps) and screenshots of the running screens beside the proposal.

The owner asked that the Admin and Network Admins can change a person's tag, VIP to Regular,
because somebody who has attended DCC and their Cell Group for years shows as a VIP until four
more Sundays are recorded. Section 9 says classification is derived from attendance and never
maintained by hand. So the stage is not set by hand: what is recorded is the attendance the
system never saw, and the stage goes on being derived.

## The ruling

**1. A count of attendance before the system, not a tag** (owner, "A, starting count"). The
Admin or a Network Admin records how many DCC Sundays and how many Cell Group meetings a person
attended before their attendance was recorded here: None, 1, 2, 3 or 4 or more. Each stage
counts it together with what is recorded here. Two before and one recorded is a 3rd Timer.
"4 or more" counts as four, which with one recorded is a Regular, the top of the ladder.

**2. Both counts in one dialog, with one reason** (owner, "Both"). The reason is required every
time, and the save is audited as `attendance_before_system.recorded`, with the old and new
counts. The person's page shows each stage with a line such as *2 Sundays attended here, and
4 or more before the system*. The Cell Group card gains a *CG stage*, which no screen showed
before, read at `GET /api/v1/cells/people/{id}/attendance` under `cell.view_subtree` against the
person, as their Cell is (decision 0248).

**3. Open months only** (owner, "A, open months only"). A count takes effect from the earliest
month still open when it is saved: last month while its last week is open, otherwise this month.
A month reads the latest count whose month is that month or earlier, so a closed month keeps
the stages it was reported with (sections 3 and 20). The count adds nobody to a month's
population and moves no monthly-attendance bucket. It moves only the person's stage, so both
views still sum to the unique-people total.

**4. No fixed end. The Admin closes it, and may reopen it with a reason** (owner, "C no end, but
i will close it next year until i see that everything is recorded", then "Reopen with reason").
Admin › Settings has a *Before the system* section. While it is closed, nobody sets or changes a
count, and the counts already saved still count. Closing needs no reason; reopening does. Each
is audited as `setting.changed`. This differs from initial encoding (decision 0425), which
closes once.

**5. The Admin chooses who may change a saved count, with a switch** (owner, "2, a switch in
Settings", then "Yes, as shown"). *Who can change a saved count*: *Admin only*, or *Admin and
Network Admins (their own Network)*. It starts on the second, as the approved screen showed. A
Network Admin may always set a count the first time; the switch decides only a change. Every
change needs a reason, either way. A Network Admin who may not change one reads who set it and
when, and the line *Only the Admin can change it now*.

**6. A merged pair takes the larger count** (owner, "The larger one"). The DCC count and the Cell
count are each the larger of the record kept's and the merged record's. Both describe one
person's attendance before the system, so adding them would count it twice.

## How it is held

- **Who.** The Admin, and a Network Admin over a person of their own Network. The routes declare
  `dcc.take_attendance` against the person; the role is then required, as decision 0492 requires
  it for a Cell created directly, because a Leader or a Senior Pastor holding the capability is
  not who sets a count. A Network Admin must also cover the person under `cell.take_attendance`.
  They are refused a Network root, a Senior Pastor and an administrator (section 7). An archived
  record, or one merged into another, is refused. A refusal about scope comes before anything
  about the person (section 8, decision 0390).
- **The table.** `attendance_before_system`, owned by `attendance`, is append-only: a change is a
  new row, and a trigger refuses any update or delete. A save that changes neither count writes
  nothing (decision 0442). A save sends how many counts it saw, and a count saved meanwhile is
  answered `VERSION_CONFLICT` with both sides (section 14).
- **Stored months.** A new row moves its effective month and every later stored month (decision
  0320). Its month is open when written, so no stored month is moved in practice, and the
  trigger keeps that from resting on the argument.
- **Equipping.** Section 29 counts *Regular in DCC* and *Regular in a Cell Group* "as the
  person's own page counts them", so the counts reach the school's requirements too.

## Not settled here

Section 16's *DCC VIPs* and *Cell VIPs* count people "whose first DCC attendance falls in the
selected period". Nothing computes them yet. Once the system counts attendance from before it,
the first attendance recorded here is not the person's first, and whether such a person is
counted as a VIP in that period is not decided. It is recorded in `CLAUDE.md` as open.

Previous: [2026-11-29 — A Network Admin merges duplicates in their own Network](0519-a-network-admin-merges-duplicates-in-their-own-network.md)
