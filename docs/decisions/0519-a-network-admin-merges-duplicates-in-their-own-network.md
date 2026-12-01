# 2026-11-29 — A Network Admin merges duplicates in their own Network

Owner rulings of 2026-11-29, on six questions brought before any code, then on a simpler
package the owner asked for ("please simplify the only allowed to apply merges for now is the
admin and network admin accounts"), then on screenshots of the person page and the merge screen
as they are beside the proposal. This changes decision 0469, point 6, which kept merging with
the whole-church Admin, and decision 0408's "Admin only".

**1. The Admin and a Network Admin merge, and nobody else.** Every Network Admin holds
`people.merge` across their own Network as a role default. There is no tick to give. Senior
Pastors and Leaders still hold nothing of it.

**2. Both records are in their own Network.** The record kept is in it through the route's own
scope check. A duplicate outside it, a record with no Network included, is refused as anybody
outside their scope is (decision 0390). Two records in different Networks, now or in the past,
are already refused for everyone (decision 0408, point 6).

**3. The duplicate holds no account, or a Leader account.** A duplicate holding an Admin, Senior
Pastor, Network Admin or Registrar account is refused, because the merge disables the
duplicate's account and a Network Admin disables only Leader accounts (decision 0470).

**4. No Network Admin record on either side**, their own included.

**5. The record kept is no Network root's and holds no Admin or Senior Pastor account** (owner,
"No, refuse it", and on the root, "No"), since a Network Admin reads those records and never
changes them (decision 0469, point 7; `SKILL.md` §7), and a merge gives the record kept the
duplicate's history and may copy a birthday or mobile number into it. A root's record is refused
with or without an account. The Admin may still keep one (decision 0408, point 7). A first
version of this ruling let a Network Admin keep a root's record; `architecture-guardian` found it
contradicted §7, and the owner refused it the same day.

**6. These limits show as the merge's other refusals do** (owner, "Red box"): listed in the
preview, and a merge made anyway answers `INVARIANT_VIOLATION` (409), where §7's other narrowings
of a Network Admin answer `SCOPE_DENIED`. The merge screen then says what stops the merge before
anything is pressed. A duplicate outside their Network is still `SCOPE_DENIED` (point 2).

**7. Every other refusal is the Admin's** (decision 0408): a duplicate who pastors anyone, leads
a Cell or is a Network root, a record kept that is archived, a record already merged away or
that has absorbed another, and the actor's own record as the duplicate. A Registrar account's
record on either side answers a Network Admin `NOT_FOUND`, as on its page (decision 0499, point
13), once their scope admits it; outside their Network it is refused as anybody there is.

**8. Nobody is told, and the Audit Log is as it was.** Each merge is one `person.merged` entry
naming who merged and why, whoever merged.

**9. The screens are the Admin's.** The person page offers *Merge a duplicate* to a Network Admin
on a record of their Network they may change, other than their own, and the merge screen is the Admin's, saying what
is refused and why. The person page's line reads *Only an administrator can merge two records of
one person. It cannot be undone.*, true of both.

**What this does not settle.** Whether the Admin may merge a record holding `NETWORK_ADMIN`
stays open in `CLAUDE.md`; this ruling answers it for a Network Admin alone.

Previous: [2026-11-28 — The Registration list is a number, the name and the Cell Leader, with short labels](0518-the-registration-list-is-a-number-a-name-and-the-cell-leader.md)
