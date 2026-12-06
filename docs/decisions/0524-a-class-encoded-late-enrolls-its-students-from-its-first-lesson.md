# 2026-12-06 — A class encoded late enrolls its students from its first lesson, and LC101 was corrected once

Owner rulings of 2026-12-04 and 2026-12-06. On 4 December: "just fix it in the backend that all
who register in life class is not made up but ticked", "only in life class class class name is
LC101", "go ahead", then "Yes, run it". On 6 December, from screenshots of the Enrollment page
today beside the proposal, after a look at how Moodle, PeopleSoft Campus Solutions, Canvas and
Google Classroom handle a student entered after a class began: "Admin only". Then, on two
questions `architecture-guardian` raised on the build, both settled by the owner the same day as
recommended: "Yes, A and A" (points 3 and 4). Point 5, and the day point 3 may go back to,
were answered the same day on later reviews, each recorded where it lands.

## What happened

LC101, Life Class in Term 3, 2026, began meeting before it was entered in DREAMS. Its students
were enrolled weeks after its first lesson, and the day a student joins a class is the day they
were enrolled (decision 0503). So lessons 1 to 4 were all *before they joined*: the Teacher's
ticks were refused or kept as make-ups, and three or more of lessons 1 to 4 made up meant
*Can't go* for the Men's Encounter, which was that same day. Nobody could fix it from a screen:
an enrollment keeps the moment it started (migration 0050).

## The ruling

**1. The LC101 correction, made once.** On 4 December 2026 a script run on the production
database, in one transaction, closed (and kept) each make-up of lessons 1 to 4 in LC101 that
stood for a lesson held before the student was enrolled, and recorded in its place a mark that
they came, with the reason *Encoded late: attended before being enrolled in DREAMS (owner, 2026-12-04)*. A make-up of
a real absence was left alone. Each lesson changed wrote an `equipping_lesson.corrected` audit
entry. The same script enrolled the seventeen students cleared for it in the Men's Encounter of
that weekend, each with an `equipping_encounter_enrollment.created` entry, because the weekend
had begun and enrolling had closed. It is a correction of one class, not a rule: no other class
was touched, and nothing about how a lesson before joining is read changed.

**2. In the class from its first lesson, from now on.** Enrolling into a class that has already
met, the Admin may choose *In the class from: Its first lesson* instead of *Today*, with a
reason. The student is then in the class from the first moment, Manila time, of its first
lesson. No lesson is dated before a class's first lesson, so none is before they joined: the
Teacher ticks them for every lesson as for anybody else, and a lesson already saved without them is corrected by its Teacher, or by the Admin once
its week has closed, as any lesson is.

- **The Admin's alone**, by owner ruling. It is checked as `records.backdate_effective_date` at
  Whole Church, which the Admin alone holds, and section 7's list of what that capability reaches
  now names it. That rests on the ruling, not on reading the list as a rule: whether it is a rule
  or an enumeration stays open. The Registrar is not offered it and is refused it. A reason is
  required, and a reason sent without it is refused.
- **Only where it is true.** It is refused for a class whose first lesson is not before today, for
  somebody joining at Lesson 6 (decision 0512), who keeps lessons 1 to 4 from an earlier class,
  and for somebody who was in a class this term while it met (point 4).
- **Kept.** The enrollment's `equipping_enrollment.created` audit entry carries the date they are
  in the class from and the reason. Nothing is added to the schema: an enrollment's start was
  always written once and never changed, and it still is.
- **Today stays the default**, so a student who really joined late still owes the lessons held
  before they came, as decision 0503 says. A student already enrolled is not changed to it:
  nothing here moves an enrollment's start once written.

**3. The first lesson is not moved before the day a student joined from it.** Decision 0510
lets the Coordinator correct a class's first lesson until a lesson is saved. Corrected to a day
before the Admin's students from the first lesson joined, it would leave the day they joined
after it, which is what this ruling exists to prevent. So that correction is refused while the
class holds an open enrollment from its first lesson that began after the new day. A correction
to a later day stays allowed, since they were in the class before it, and so does going back as
far as the day they joined, so a later day given by mistake can be undone (owner, 2026-12-06,
"proceed in your recommendation", after `architecture-guardian` found the refusal as first
built kept a mistaken later day for good). Such an enrollment is recognised by its start, the
first moment of a Manila day, which only this option writes, not by the first lesson as it
stands, so a later correction does not open the way to a day before they joined.

**4. An earlier enrollment counts only where its class met.** Somebody withdrawn from a class
before it saved any lesson was in no class that met: a wrong class, or this one, entered by
mistake. They may be enrolled from the first lesson. An enrollment counts against it when its
class saved a lesson held on or before the day it ended.

**5. A lesson saved later in the earlier class changes nothing.** Point 4 is checked when the
student is enrolled. An earlier class encoded late may save a lesson afterwards, held while the
student was still in it, and so become a class that met. The enrollment from the first lesson is
left as it is, and the earlier class keeps what it records for them; the save is not refused and
nothing is flagged (owner, 2026-12-06, "proceed in your recommendation"). The same holds where the
save and the enrollment land together, the two locking different classes. Raised as a Stop
Condition by `architecture-guardian`'s second review of this ruling.

Previous: [2026-12-05 — A Guide's class card counts their students, and a save of who came says it saved](0523-a-guides-card-counts-their-students-and-a-save-of-who-came-says-it-saved.md)
