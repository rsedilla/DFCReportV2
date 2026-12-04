# 2026-12-04 — Attendance before the system tops at Regular

Owner ruling of 2026-12-04, amending point 1 of decision 0521.

Decision 0521 offered None, 1, 2, 3 and "4 or more", held as 4. Section 12's ladder makes 5
or more a Regular, so a count alone reached a 4th Timer at most. The owner met it registering
somebody for Life Class: their DCC stage was Regular, four Sundays recorded and four before,
while their CG stage, no meeting recorded and "4 or more" before, read 4th Timer, so *Regular
in a Cell Group* was not met for somebody the Admin had meant to count as Regular.

## The ruling

**1. The top choice is Regular** (owner, "it should be 5 or more (Regular)", then "i think
theres no 5, 5 is actually the Regular"). *Regular* is held as 5, which is enough for Regular
by itself, so a count alone can now make somebody Regular. There is no choice reading 5.

**2. Each choice is named for the stage it gives** (owner, "change it from 4 or more to just
4th timer", then "can it be like VIP, 2nd Timer, 3rd Timer, 4th Timer and Regular"). The
choices are *None*, *VIP*, *2nd Timer*, *3rd Timer*, *4th Timer* and *Regular*, held as 0 to 5.
*None* stays first so a count saved by mistake can be cleared. The name is the stage the count
gives on its own; the stage shown is always the count added to what is recorded here, so
*VIP* before the system and two Sundays recorded is a 3rd Timer. *4th Timer* counts as 4, as
"4 or more" always did.

**3. A count already saved as 4 stays 4.** No row is rewritten. Reading a saved 4 as Regular
would raise stages in weeks already reported, a backdated change nobody made (Section 7). An
Admin or Network Admin who meant Regular saves the count again, with a reason, and it takes
effect from the earliest week still open, as every count does (decision 0521, point 3).

**4. Where the count is written in a sentence** it reads as a number up to 4 and as *Regular*
at the top: *0 meetings attended here, and Regular before the system*. The Audit Log shows each
saved count by its choice's name, an entry saved under decision 0521 as "4 or more" now reading
*4th Timer*, the number stored being unchanged.

## What it changes

Migration 0068 widens the two checks on `attendance_before_system` from 0–4 to 0–5. The write
route accepts 0 to 5. Nothing else about who sets a count, the reason, the switch, merged
pairs or which weeks a count reaches changes.

Previous: [2026-12-01 — Attendance before the system counts toward a person's stage](0521-attendance-before-the-system.md)
