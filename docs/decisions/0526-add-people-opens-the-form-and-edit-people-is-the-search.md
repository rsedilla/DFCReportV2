# 2026-12-06 — Add People opens the form, and Edit People is the search

On 6 Dec the owner sent a screenshot of the People screen and reported that one of the leaders
was confused trying to add people: the tab read *Add People* (decision 0354), but it opened on a
search box (decisions 0348 and 0385), and the form sat behind a small *Add* button at the end of
the search bar. The leader looked at the tab for the form and did not find it.

The owner was shown the screen as it is beside the proposal below, running on test data, and how
PeopleSoft, Moodle, Canvas and Google Classroom separate finding a record from adding one, and
chose the first of three answers: "1".

## The ruling

1. **The *Add People* tab opens the add form itself** (owner, 2026-12-06), at `/people/new`,
   the form decision 0354's *Add* button opened. It is offered only to an account holding
   `people.create`, as the button was (decision 0350), so an account that may not add a person
   does not see the tab. The form keeps its heading *Add a person*, its duplicate check as the
   name is typed (Section 3), and everything else it asks.
2. **A new *Edit People* tab, second, holds the search** (owner, 2026-12-06), at `/people`,
   opening on the search alone as decision 0385 has it, its label reading *Find someone to
   edit, by name or Member ID*. A name found opens the person's page, where the person is
   edited. **It carries no *Add* button**, adding being the first tab.
3. **The `People` sidebar item opens on *Add People* for an account holding `people.create`**,
   and on *Edit People* for one that does not. The tabs after these two are unchanged: *My
   People*, *No Leader Yet*, *Family Tree* and *Absent 3+ Months*, as each account has them.
4. **The form says why it needs no separate search first**: its line under the heading reads
   that as the name is typed the whole church is checked for a record already there, so nobody
   is added twice. The search's ⓘ and its empty answer point to *Add People* for the same
   reason. *Back to people* leaves the form, it being a tab now; the Network Admin's and the
   Registrar's forms, reached from Accounts, keep *Back to Accounts* and show no People tab.

Nothing the API decides changes: who may add a person, whom a search finds, and what the
duplicate check shows are as before. This replaces decision 0354's point 2 (the *Add* button)
and narrows decision 0385 to the second tab.

Decision 0526, indexed in [CLAUDE.md](../../CLAUDE.md).

Previous: [2026-12-06 — Every Equipping save says it is saving, and then what it saved](0525-every-equipping-save-says-it-is-saving-and-then-what-it-saved.md)
