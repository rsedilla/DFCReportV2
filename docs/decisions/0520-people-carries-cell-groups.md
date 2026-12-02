# 2026-11-30 — *People* carries *Cell Groups* beside *# of People*

Owner ruling, 2026-11-30, from screenshots of the Senior Pastors' *People* and the Admin's and a
Network Admin's *Counts › People*, on a laptop and a phone, today beside the change, after a
comparison with Planning Center, Rock RMS, Breeze, Tithely, ChurchSuite, TouchPoint, ChurchTrac
and a G12 leaders' form. The owner asked whether Bishop Oriel's report shows, for each Primary,
the number of Cell Members and the number of Cell Groups together; it showed them on two pages.
Shown the proposal, the owner answered "yes add Cell Groups and also can you add this feature to
super admin and network admin", and then "Yes, all three".

## The ruling

**1. *# of People* carries *Cell Groups* on three screens**: the two Senior Pastors' *People*
(decision 0490), and the Admin's and a Network Admin's *Reports › Counts › People* (decisions
0433 and 0469), which show the same panel (decision 0498, point 6).

**2. It is that month's # of Cell Groups** (Section 19), the figure *Cells › # of Cell Groups*
shows, read from the same answer as the four and so at the same instant: a month that has ended at
its final millisecond, the current month as of now, a Cell closed `CREATED_IN_ERROR` in no month's
count (decision 0330).

**3. Where it is shown**: a fifth box after *Total*, the five on one line from `sm` up and two by
two on a phone, the fifth alone in its row (amending decision 0498, point 6, on these three
screens); a column after *Total* in every root's table, headed *CGs* on a phone because the word
does not fit the fifth column at 320px, with *CGs = Cell Groups* under the table and the full name
said to a screen reader (decision 0451),
on each Primary's row, on the root's own row and on the Total row where the Senior Pastors' tables
carry them (decisions 0490 and 0491); and on the *Others* line. A line sets the column apart from
*Total*, because it counts Cells and is in no sum with the four, which still add up to *Total*
(decision 0498, point 2). The column adds up down each table, and the tables and *Others* add up
to the box, as *# of Cell Groups* does.

**4. Each reader sees it over the scope they already read**: the Admin the whole church, a Network
Admin their own Network only, the Senior Pastors *Men*, *Women* or *Both*. No route, capability or
figure changes; `GET /api/v1/reports/church-counts` already carries each row's `cell_groups`.

**5. Not on a branch view.** A Primary's 12 opened from *People* and a Full view leader's *# of
People* read `GET /api/v1/reports/people/branch`, which counts no Cells, and do not carry it.

## Why

A pastor reading *People* wants to know, for each Primary, how many people are in their care and
how many Cell Groups care for them, on one line. Both figures cover the same Primaries, the same
Network choice and the same month, so they belong in one table. Planning Center shows groups and
their people in one Reports view, and gives administrators and group type managers that same view
over their own part; the Admin's and a Network Admin's *Counts* follow it.

Considered and rejected: putting *Cell Groups* among the four, which would read as part of their
sum; adding *Cell Members* to *# of Cell Groups* instead, which keeps the split by category on a
page about Cells; and leaving the two pages as they were.

---

Decision 0520, indexed in [CLAUDE.md](../../CLAUDE.md) and amended into [SKILL.md](../../SKILL.md)
Section 19.

Previous: [2026-11-29 — A Network Admin merges duplicates in their own Network](0519-a-network-admin-merges-duplicates-in-their-own-network.md)
