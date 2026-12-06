# 2026-12-06 — A class encoded late enrolls its students from its first lesson, and LC101 was corrected once

Owner rulings of 2026-12-04 and 2026-12-06. On 4 December: "just fix it in the backend that all
who register in life class is not made up but ticked", "only in life class class class name is
LC101", "go ahead", then "Yes, run it". On 6 December, from screenshots of the Enrollment page
today beside the proposal, after a look at how Moodle, PeopleSoft Campus Solutions, Canvas and
Google Classroom handle a student entered after a class began: "Admin only".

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
lesson: the earlier of the day it was opened to start and the earliest lesson saved. No lesson
of the class is before they joined, so the Teacher ticks them for every lesson as for anybody
else, and a lesson already saved without them is corrected by its Teacher, or by the Admin once
its week has closed, as any lesson is.

- **The Admin's alone.** It sets a date in the past, which is backdating, and backdating is
  `records.backdate_effective_date` at Whole Church (section 7), held by the Admin alone. The
  Registrar is not offered it and is refused it. A reason is required, and a reason sent without
  it is refused.
- **Only where it is true.** It is refused for a class that has not met yet, for somebody who was
  in another class this term before (they were not in this one from its start), and for somebody
  joining at Lesson 6 (decision 0512), who keeps lessons 1 to 4 from an earlier class.
- **Kept.** The enrollment's `equipping_enrollment.created` audit entry carries the date they are
  in the class from and the reason. Nothing is added to the schema: an enrollment's start was
  always written once and never changed, and it still is.
- **Today stays the default**, so a student who really joined late still owes the lessons held
  before they came, as decision 0503 says.

Previous: [2026-12-05 — A Guide's class card counts their students, and a save of who came says it saved](0523-a-guides-card-counts-their-students-and-a-save-of-who-came-says-it-saved.md)
