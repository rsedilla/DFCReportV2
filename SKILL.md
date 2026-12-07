# G12 Church Management System — Architecture Skill

## Purpose
Use this skill when designing, implementing, reviewing, or extending the G12 Church Management System. The system manages people, pastoral hierarchy, Men's and Women's Networks, DCC attendance, Cell Group attendance, Cell Leaders, network development, authentication, authorization, reporting, and drill-down analytics.

The system is web-first and API-first. One web application serves laptops and phones, and on a phone it is installed to the home screen as the phone app; no Android or iOS app is built for the App Store or Play Store (owner ruling of 2026-11-01, decision 0424). Business logic lives in the API, never in the web application.

---

## 1. Non-Negotiable Design Principles

1. Use one master Person record per individual. Section 29 names the one exception, a Registrar account's own record (decision 0499).
2. Never create separate person databases for DCC, Cell, or leadership.
3. Pastoral hierarchy, roles/permissions, Cell leadership, and attendance are separate concepts.
4. All authorization is enforced server-side/API-side, never only in the frontend.
5. A leader can access only their authorized pastoral scope unless a broader role explicitly grants more access.
6. Bishop Oriel Ballano and Pastora Geraldine Ballano are Senior Pastors and can view the entire church: both Men's and Women's Networks, all reports, and all drill-down views allowed to the Senior Pastor role.
7. Avoid negative or judgmental wording throughout the application and analytics.
8. Cell meeting status has exactly three options: `HELD`, `RESCHEDULED`, and `NOT_HELD`. `NOT_HELD` is always declared by the responsible leader with a reason, and is never inferred from missing data. Do not introduce Failed, Excused, Unexcused, Bad Leader, Poor Performance, or similar labels, and never derive a score, rate, or ranking of leaders from meeting status.
9. Store facts and trends; let pastoral leaders interpret them.
10. Totals shown as people must be unique/distinct people, not summed attendance occurrences.
11. Do not hard-code 12 → 144 → 1728 as database roles or fixed hierarchy levels. Model an arbitrary-depth pastoral tree and calculate generations.
12. Preserve history for pastoral assignments, Cell category changes, attendance corrections, and other important changes.
13. Build a modular monolith first. Do not introduce microservices without a demonstrated need.

---

## 2. Platform Architecture

Preferred logical architecture:

```text
Desktop Web  ──┐   two client surfaces, used concurrently
Mobile Web   ──┘   (in the browser, or installed to the home screen)
               |
               v
        REST API /api/v1                  separately deployable
               |
Authentication + Authorization + Pastoral Scope
               |
    Application / Domain Services
               |
          PostgreSQL
               |
Background jobs / email / notifications as needed
```

### Chosen stack

This is settled, not a suggestion.

- **Backend:** NestJS + TypeScript
- **Database:** PostgreSQL
- **Migrations:** hand-written SQL files, applied in order by a runner held in the repository
- **Data access:** a typed query builder over the PostgreSQL driver, not an ORM
- **Frontend:** Next.js + TypeScript, as a pure client
- **Styling:** Tailwind CSS, in the web application only; its palette carries no judgement (Section 13)
- **UI components:** in the web application, headless primitives vendored into the repository; not a component framework carrying its own design system
- **API:** REST, versioned under `/api/v1`
- **Deployment:** containerized, portable across AWS, Hostinger/VPS, or another provider
- **Email:** provider abstraction; business logic must never depend directly on SES or any other provider
- **Redis / queues / workers:** add when needed, not required for the initial release

Two reasons decide the backend, and both come from requirements rather than taste.

**Authorization must be enforced structurally.** Section 7 makes the API the sole authority, and Section 22 sketches roughly forty endpoints, each needing a capability check and a scope check. NestJS guards make that declarative and reviewable in one line, and an endpoint that fails to declare a capability fails closed. On a team, the alternative — remembering to call a check inside every handler — erodes: the check is only as reliable as the least familiar developer writing the newest route.

**The API is deployed apart from the web application.** This was first argued from native apps that cannot be force-updated, and there will be none (decision 0424). The separation stays: the web application holds no API routes and no rules (below), so the API is the one place a rule lives, and an API fix that changes no shape ships without a web build. A change that narrows the API ships with the web application's matching change in one deployment (Section 22).

One reason decides the migration and data-access tooling, and it is the same reason.

**The constraints are the design.** Section 5 requires a partial unique index, a check constraint, and a constraint trigger that is `DEFERRABLE INITIALLY DEFERRED`, and every subtree query carries a `CYCLE` clause. No ORM models any of those. A tool that generates migrations by diffing a model against the database does not merely fail to create them — it proposes dropping what it cannot see, on every migration, forever. So the schema lives in hand-written SQL, and the query layer is a typed builder that composes SQL rather than hiding it.

The cost is accepted deliberately: table types are written and reviewed rather than generated, and the schema tests are what keep them honest.

**A component library may style, and may not judge.** The web application uses headless, accessible primitives — dialog, combobox, menu, tabs, date picker — vendored into the repository as source the team owns, rather than consumed as a versioned dependency with a look attached. Component frameworks that carry their own design system are deliberately not used **in the web application**. There is no native client for it to bind (decision 0424).

The ordinary reason is that they bring a second styling engine, which duplicates and fights the first.

The reason that puts this in the specification rather than in somebody's preferences is the vocabulary they impose. Those frameworks express state as `error`, `success`, `warning` and `severity`, and hand that to every developer as the default way to render a figure.

What is forbidden is precise, and is worth stating precisely here so that nobody reads it as wider than it is. Section 13 forbids value-laden encoding **of meeting status**, red/amber/green named among the examples. Section 17 forbids leaders being ranked, scored **or colour-coded by `NOT_HELD`, by coverage, or by any figure derived from them**. Section 19 forbids a dashboard colour-grading leaders. Colour itself is not prohibited and is not a ranking — this application uses it for structure, hierarchy and legibility, and the palette that shipped with Tailwind does exactly that.

The collision is that those frameworks make the prohibited use the *easy* one. `severity="error"` on a Cell that reported `NOT_HELD` is a five-second change that reads as idiomatic in review. `NOT_HELD` exists so that a leader can report honestly that their Cell could not meet, and if declaring it paints their row red, leaders will record `HELD` instead — ranking the measure destroys the measure (Section 13). A toolkit whose defaults push against a rule this specification cares about has to be resisted on every screen, by everyone, indefinitely, so it is not adopted.

Accessibility is the other half of "headless". A dialog that traps focus, or a menu that cannot be dismissed from a keyboard, is not a styling defect and is not fixed by a stylesheet, and building those behaviours by hand is where the defects come from. The web application conforms to **WCAG 2.2 Level AA**, with one stated exception (Section 23, Accessibility), so the primitives are chosen for whether they meet it rather than for how they look.

### The frontend is a client

The Next.js application contains **no API routes and no server actions**. It consumes `/api/v1` as any client would.

Any logic placed in the web application is logic the API does not enforce. Core business rules live in the backend domain layer so that a laptop and a phone behave identically — and so that a rule fixed once is fixed everywhere.

If this boundary proves hard to hold, replace Next.js with a plain React SPA, which removes the option entirely. The framework matters less than the boundary.

### Two surfaces, used together

Desktop web and mobile web are used concurrently, by the same people and by different people against the same records, so responsive design is a requirement from the first screen. **The web application is the phone app** (owner ruling of 2026-11-01, decision 0424): a leader adds it to the home screen, where it opens full screen with its own icon, and no App Store or Play Store app is built. It keeps no offline copy of itself, so it opens the version on the server every time. The one thing kept on the device is the page shown when it is opened with no connection (decision 0497, Section 23).

The API must therefore be stateless, must support several concurrent sessions per account (Section 6), and must detect write conflicts rather than resolving them silently (Sections 14 and 23).

### Scale

Sized against the church as it stands, not a hypothetical:

- roughly **800 active Cell Groups**
- **3,000 to 4,000 people** attending DCC each Sunday, face to face
- on the order of **10,000 to 15,000 Person records** once members, DCC-only attendees, and archived records are counted
- roughly **3,400 Cell meetings** and **50,000 attendance records per month**, around 600,000 a year

This is a small database. Three million attendance rows after five years is unremarkable for PostgreSQL on a modest instance, and the write pattern is gentle: a few hundred DCC submissions spread across Sunday evening, and around 800 Cell submissions across a week.

**Do not design for a scale problem that does not exist.** Principle 13 stands — a modular monolith, with no service extraction, sharding, or general caching layer introduced without a demonstrated need. Storing closed-month reports is not such a layer: those figures are stable by rule (Section 13) rather than merely assumed to be, and the need is demonstrated below.

Two consequences do follow from these figures, and both are requirements rather than optimisations:

- Reports for closed months are materialized (Section 20). A live whole-church aggregate over a month of attendance, recomputed on every drill-down, is slow enough to be felt.
- The indexes reporting depends on exist in the **first** migration, not once somebody complains: attendance by event and person, attendance by person and date, and pastoral assignment by leader for subtree traversal.

Design headroom for two to three times these figures. The church is growing toward a larger structure, and the tree is arbitrary-depth by rule (Principle 11) precisely so that growth never requires a schema change.

### Modules

Principle 13 requires a modular monolith. These are the modules, and the list is not advisory — a monolith with no named seams is just a monolith, and the option to extract a service later exists only if the seams were drawn at the start.

| Module | Owns |
| --- | --- |
| `people` | Person, Member ID, lifecycle, duplicate matching, merge |
| `networks` | Network assignment and its history |
| `hierarchy` | Pastoral assignments, subtree resolution, the Section 5 invariants |
| `auth` | Accounts, tokens, sessions, the capability and scope guard |
| `cells` | Cells, categories, schedules, membership, leadership, the creation workflow |
| `attendance` | DCC events and attendance, Cell meetings and attendance, attendance before the system, the submission window |
| `reporting` | Classification, monthly attendance, coverage, Network Summary, stored figures |
| `audit` | The audit log |
| `admin` | Settings, the initial-encoding phase, administrative operations |
| `conquest` | The four G12 goals: what a leader confirms about them, and their corrections (Section 27) |
| `suynl` | SUYNL lessons and their corrections (Section 28) |
| `training` | Graduation from the Encounter, Life Class and SOL 1 to 3, and their corrections; the Encounter seasons (Section 28) |
| `equipping` | The church's school: classes, registrations and enrollments (Section 29) |

**A module owns its tables. No other module writes them, ever, and no other module reaches them for anything a service interface can answer.** Cross-module access goes through the owning module's service interface, never through its repository.

**One thing is exempt, and it is named rather than left to interpretation: a read joined onto a query rooted in a table the reading module owns.** `hierarchy` joins `persons` in one place — `openDisciplesOf`, to name a leader's open direct disciples. It starts from `pastoral_assignments`, which `people` does not own and cannot query, so the join cannot move to the owning module; returning identifiers for the caller to resolve moves it rather than removing it, and turns one query into one per row. **`people` anti-joins `cell_memberships`, `cell_leaderships` and `cells` in one place** — `withoutACell`, the attention list Section 15 requires, which asks which people hold no Cell and so is rooted in `persons` (ruling of 2026-09-10). It cannot move to `cells`, which owns no table containing the people who hold none. **Shared infrastructure is a second and narrower exemption, and it is recorded rather than argued** (ruling of 2026-09-11). `src/database` is not a domain module, and `lockCellsWithin` there roots a query in `cells` to take the row lock Section 24 orders — in one place, so that every caller takes the same strength in the same order. The exemption above does not cover it, because it is a root rather than a join. It is named in `api/module-boundaries.json`, nothing else may take that shape without being named there, and **whether this section should admit it at all is open**: the read is answerable by a service interface, which is the ordinary route this section names and the route the `settings` write took the same day (decision 0237). *That said "eight days earlier" until it was checked: both rulings are dated 2026-09-11, and the interval was offered as the force of the argument.* `CLAUDE.md` carries it as a Stop Condition. *It was written into the ledger and into the ruling and not into this section, which is the "all three legs" rule broken by the change that added the check for it.* **The instances are not enumerated here** (ruling of 2026-09-11). `api/module-boundaries.json` holds every one in `api/src`, and `api/scripts/check-module-boundaries.mjs` derives them from the tree on every `npm run lint`, failing on a cross-module read the ledger does not name **and** on a ledger entry that matches no read. The two above are argued because their reasons are the argument for the shape; the list itself lives where something can fail on it. A total in prose is the part of a rule nothing checks, and this one was wrong three times — the third time in this very sentence, which claimed a closed list while `cells` joined `persons` in two places it did not name.

*That was a Stop Condition until 2026-09-11 and is settled by separating the two: this paragraph argues the shape, and the ledger records the instances (decision 0242). The derivation found eight cross-module reads across six methods — the three argued here, the two `cells` joins onto `persons` no home had ever named, and one in shared infrastructure that no clause had mentioned in either direction. Earlier versions of this paragraph asserted a total twice more, "two modules qualify, in three places" and that it had been "widened once", and both were false of the tree. No total is stated here now, because a total is exactly what a paragraph cannot keep true.*

*A first version of this paragraph said the joins were in `hierarchy`'s recursive walks and that asking `people` per row would “turn one query into hundreds”. Neither was true of the two `hierarchy` joins it then exempted: `ancestorsOf` and `subtreeOf` select identifiers only and join nothing, and `directLeaderNameOf`, removed as unused on 2026-10-12, returned at most one row. The category was right and the description was written from what the exemption was for rather than from the queries — in the paragraph added to stop exactly that.*

**`reporting` is the module this rule bites hardest, and it takes the ordinary route** (ruling of 2026-09-05). It owns `report_snapshots`, `report_month_versions` and `notifications` and nothing else, so its code roots no query in attendance, Cell, membership, Person or pastoral-assignment tables, and a whole-church monthly report is therefore not a join. The owning module computes its own aggregates — `hierarchy` the dated subtree walk, `attendance` the DCC and Cell attendance figures, **`cells` the Cell coverage denominator**, whose every input (`cell_schedules`, `cells`, `cell_leaderships`) it owns, and **`people` identity, lifecycle filtering and the drill-down population** (§16 excludes archived and merged Persons from Participation, which needs `person_lifecycle` and `merged_into_id`) — and `reporting` composes them and stores the snapshot. *A first version named two computing modules and directed `attendance` at three tables `cells` owns — the rule this paragraph exists to uphold, broken inside it. The correction then named three while the count in its own next sentence said four, and the missing one was `people`.* Widening the exemption **for `reporting`** was considered and refused: it would reach around eleven tables across four modules, which is not an exemption but this rule reversed for one module.

**One exemption lives in the database rather than in module code** (ruling of 2026-10-06, decision 0320). `reporting`'s migration moves `report_month_versions` when a table a stored report reads changes, and to do it reads those tables in the database and writes nothing but that table (Section 20). It is not the widening refused above: no report query is rooted in another module's tables, and every figure is still computed by the module that owns its rows. It is SQL in a migration rather than code under `api/src`, so `api/module-boundaries.json` does not list it and its check does not see it; the table test Section 20 names is what fails on a table it misses.

**The `Owns` column above names a responsibility, and Section 26 names tables.** The two differ for `reporting` deliberately, and the difference is easy to misread: `reporting` is responsible for classification, monthly attendance, coverage and Network Summary — their definitions, their composition, the snapshot and the API surface — while the SQL aggregating any module's tables lives with those tables. It is the only module where the two readings come apart, because it is the only one whose whole subject matter is other modules' records.

The exemption is deliberately narrow and the asymmetry is the point. A write is what an invariant guards, so the five pastoral-assignment rules have one home only while `hierarchy` is the sole writer of `pastoral_assignments`. A join reads rows the owning module would have returned anyway and changes nothing.

**A standalone lookup in another module's table is the main rule's own case, not the exemption's** (ruling of 2026-09-11). The exemption above is about a read *joined onto a query you root yourself*; a lookup by identifier is joined onto nothing and is precisely what "for anything a service interface can answer" names. Four reads existed and were re-homed rather than admitted, and they were not alike. **Three were standalone lookups** — a name by identifier, a Person by account — and each became an ordinary service call. **The fourth was not a lookup**: a paging query *rooted* in another module's table, which split into a service call for the edge set it is rooted in and a port for the one read whose direction is a cycle. So four calls and one port, chosen by whether the direction was a cycle and by nothing else. *A first version of this paragraph called all four “such reads” and counted three calls, which put the paging query in a category it does not belong to and dropped the `hierarchy` service call from the count entirely.*

**Where the dependency would be a cycle, and only there, it is inverted through a port — and such a port is optional and refuses** (ruling of 2026-09-01). The consuming module declares the interface it needs, the owning module implements it, and a binding module joins the two — which is what keeps this section's dependency direction acyclic where two modules each need something the other owns.

**A dependency that is not a cycle takes the ordinary route above: import the owning module and call its service interface.** Stated because the distinction is easy to lose — a module that does not yet import another looks like one that cannot, and a port declared where a plain import would do adds an indirection, a binding module and a fail-closed branch for nothing. Check the direction before reaching for a port.

An **inversion** port is injected optionally, and the operation **refuses** when it is unbound rather than skipping the check: a fail-open reading turns a wiring fault into a silent hole in whatever rule the port was answering. The process still starts, so an unbound inversion port costs one operation rather than the whole application, which is the reading Section 7 already gives for an *absent* configuration value as against a malformed one.

An **adapter** port — one that exists to swap an implementation, where the owning module ships a default binding — stays mandatory. The difference is what an absent binding means: for an adapter it means the owning module was not imported at all, which is a build fault with no operation to degrade, since every caller needs it.

Because an optional injection cannot fail at startup, the application's module-graph test asserts that every port token resolves, and each inversion port has one case exercising its unbound refusal — that branch is unreachable through a normally built application, so nothing else can reach it. Both are required of a port rather than left to whoever writes the next one.

**This was stated as “reads or writes” and the code never matched it.** `people.module.ts` narrowed the rule in a comment when the module was split, on the reasoning that a rule stated more strongly than the code keeps stops being checkable — which is right about the danger and wrong about the remedy. Narrowing a rule in one module's comment leaves every other module to find that comment or not, and a reviewer to discover that the specification and the code disagree. The rule is narrowed here instead, where it is the rule.

This is what makes "enforced in the domain layer" a statement rather than a hope. The five pastoral-assignment invariants (Section 5) have exactly one place to live because `hierarchy` is the only writer of `pastoral_assignments`. Where four modules write a table, an invariant needs checking in four places, and the fourth is the one somebody forgets — which is also why those invariants carry database constraints as a backstop.

Organise by module, never by layer. A `controllers/`, `services/`, `entities/` layout spreads every feature across four folders and gives no boundary anything can be enforced on.

**That rule is about how the application is divided into modules, and reaches no further.** How one module arranges its own files is a judgement for whoever writes it: the boundary this section cares about is the module's, and it is enforced by table ownership rather than by filenames. A module holding a service for its reads alongside services for its operations breaks nothing here, because none of them can touch a table the module does not own.

Stated because the rule reads as though it governs every seam, and the first module large enough to need dividing — `people`, split into five services in Stage 2 — had no way to answer from this section whether a read/write seam was permitted. The answer is that this section does not ask. What it forbids is a *module* that is a layer, which is the arrangement that leaves an invariant with four homes and no owner.

### Initial data load

The church already exists. Roughly 800 Cells are running under an established leadership structure, and the system's first task is to record what is already there rather than to govern what gets created. Initial encoding is a distinct phase with its own rules.

The two halves of the data live in different places and are loaded differently.

**The leadership tree is known centrally only to its first level.** The two Senior Pastors and their own direct disciples are recorded centrally and can be imported. Below that, nothing is: every leader keeps their own record of the people under their care, and no central roster of them exists to be imported.

This corrects an earlier statement of this section, which said the tree "is known centrally and is small" and put the leaders below the Senior Pastors' direct disciples at "the low thousands" for Admin to import in one pass. That was never true of this church, and building an import against it would have produced a file assembled by somebody who does not hold the facts — the worst kind of source for a structure that decides where every person's attendance is counted.

So the import loads the **spine**: the two Network roots, and each root's direct disciples. It carries names, sex, and each person's direct leader; Network follows from sex (Section 4). Every pastoral assignment created this way takes an effective date of the encoding date, exactly as Section 4 requires for initial Network assignment. Do not fabricate historical dates for relationships that predate the system.

**A birthday is not required of the import.** An earlier version of this section required one of the import, on the stated ground that "the central record already holds one for every leader" — which fails with the premise above. Section 3 governs instead, and its rule is the one that matters: **never fabricate one**. A required field that nobody can fill gets filled, and for a birthday the fabrication is worse than the gap, because two invented dates that collide match at Tier 1 and Tier 1 blocks creation. A birthday is added later by an ordinary edit under `people.edit_basic`, by the leader who holds the person or anyone upline.

**Everyone below the spine is encoded by the leader who holds them**, through the application, level by level. Each leader is given a Cell and an account (Section 6), encodes their own direct disciples, and each of those is then given a Cell and an account in turn.

This is the rule this section already applies to Cell members, applied to the tree itself and for the same reasons. Nobody holds a central, current list; the leader who does hold it is the one who knows it is current; and encoding it is that leader's first real use of the application. It is slower than one import and considerably more accurate, which was already the trade this section accepted one level down.

**Cell members are known only to their own leaders**, and are encoded the same way, by their own Cell Leader once they have an account.

**The cost is that the initial-encoding phase now lasts as long as the cascade does**, and that is stated here rather than discovered. The phase relaxes one rule — Admin creates Cells directly, without request-and-approve (Section 10) — and a relaxation held open for months is a larger thing than one held open for an afternoon. It is still bounded, by the audited Admin action that closes it and by nothing else, so closing it remains a decision somebody takes rather than a date that passes.

The sequence matters. The tree must exist before leaders can be assigned, accounts provisioned, or Cells attached in the right place.

**Admin creates the initial Cells and their leadership assignments.** A leader cannot create their own first Cell: an account is provisioned when a person becomes a Cell Leader (Section 6), and a person becomes a Cell Leader only through an active leadership assignment on an existing Cell (Section 11). Admin therefore creates the Cell and the leadership assignment directly, exercising `cell.approve_leadership` and `cell.manage_leadership` at Whole Church scope, which is also what allows the leader's account to be provisioned. During initial encoding there is nothing to request, because the Cells already exist and are not in dispute; approval is not bypassed, since Admin is the approver. **A Network Admin does the same for their own Network** (ruling of 2026-11-14, decision 0492), exercising the same two capabilities at `NETWORK` scope, for a leader whose Network is theirs; they too approve that Network's requests.

One rule is relaxed for this phase: **the request step is skipped**, and Admin creates Cells directly (Section 10). Approval is not bypassed, since Admin is the approver.

**Initial encoding ends by a deliberate, audited Admin action, and ends once.** The phase flag is held under `settings.manage` (Section 7). While it is open, the direct-create path is available. Once closed, that path is gone and every new Cell goes through request-and-approve. The transition records actor and timestamp (Section 21).

A relaxation attached to a phase with no defined end is a permanent relaxation. The flag is what makes this one temporary, so it is a required part of the design rather than an operational detail.

Everything else holds, and three points are stated because they are where a bulk load is most likely to go wrong.

**Imports execute through the domain services, never as direct database writes.** Every pastoral assignment created by an import is subject to the full set of Section 5 invariants: both endpoints in scope, no cycles, at most one active assignment, no self-assignment, and the same-Network edge. A spreadsheet of a leadership tree is the most likely source of a cycle this system will ever see, and Section 5 says plainly that a script written straight against the database bypasses every service-layer check. The partial unique index and the same-Network constraint trigger must exist **before** the import runs, per the migration policy in `CLAUDE.md`.

**Every record carries its own audit entry.** Admin is the actor on all of them, but a single entry for an import touching thousands of Persons and assignments records no target and no before-and-after values, which Section 21 requires. Write per-record entries linked by an import batch identifier.

**Duplicate matching runs as a separate pass, not inline.** Section 3 fixes two bounds: the system never merges automatically and never blocks creation, and a Tier 1 candidate requires a person to acknowledge it before a new Person is created. An unattended import has nobody present at each row, so it can satisfy neither bound inline. Import therefore runs in two phases: a dry run that produces a candidate report, human adjudication of what it finds, and only then a commit. A large encoding effort spread across many hands is the most likely source of duplicate Person records this system will ever see, and this is the phase where the matcher earns its keep.

Member IDs are assigned by the server from the sequence. Nothing is backdated.

### How the tree import runs

Four things the rules above leave open, and an import cannot avoid answering any of them.

**It is an operator-run script, not an endpoint.** It calls the domain services in process, which is what "through the domain services" requires, and it avoids the shape an endpoint would force: Section 22 makes a write endpoint record its idempotency completion inside the transaction that performs the write, so a bulk import over HTTP is a transaction of minutes holding one of the connections Section 24 bounds.

**The actor is named on the command line and verified, and what that is worth is stated rather than assumed.** The script refuses unless that account **holds the `ADMIN` role**, and holds `people.create` and `people.manage_pastoral_assignment` at Whole Church. This is not authentication: whoever can run the script can already reach the database directly and do anything at all. What it buys is that the audit entries name an account that could legitimately have performed the work, and that an operator cannot attribute several thousand records to a Leader. The same reasoning is written into Section 7 for the Senior Pastor identifiers — the check is about the honesty of the record, not about stopping somebody who already holds everything.

**The role is required, and the capabilities alone are not enough.** This paragraph said "the script is given an Admin account" and then stated the refusal in capabilities, which are not the same requirement — and an implementer following the stated condition accepts a `LEADER` account holding both at Whole Church, which Section 7 lets Admin grant.

What that admits is the escalation Section 5 invariant 4 exists to close. Invariant 4 is the one authorization rule in this system decided by role rather than by capability, precisely so a Whole Church grant cannot satisfy it — and **an import never reaches it**, because every row of a tree is a *first* assignment rather than a change to one. Requiring the role is that same check applied once, at the door, rather than re-derived per row.

**A `SENIOR_PASTOR` account is refused.** This paragraph names an Admin account, and Section 7 keeps the two Senior Pastors away from administrative operations deliberately; admitting them here would be a decision about the role catalog taken inside an import.

**The role check is made again by the module that performs the writes**, not only by the script, and is read from `account_roles` rather than from anything the caller supplies. The service offering Person creation without the Section 3 duplicate gate is reachable by anything that can inject it, so a check made only at the script is a check on one path to it.

**The capabilities are the script's precondition and are not re-checked there.** On the path that exists this costs nothing, because the `ADMIN` role carries both at Whole Church; on a hypothetical path from another module they would not be checked at all. That is stated rather than implied, because an earlier version of this paragraph said "both checks" and the service made one.

The script also refuses unless the initial-encoding phase is open. The phase is what makes the relaxations temporary, so an import that could run after it closed would be a relaxation with no end.

**A row identifies its leader by row identifier, never by name.** The input carries a `row_id` per row and a `leader_row_id` naming another row; the two rows with no `leader_row_id` are the Network roots, and the import refuses unless there are exactly two, one per Network (Section 5). Names are refused as a leader reference outright. Section 3 makes a name not an identity, a congregation of several thousand certainly contains two people who share one, and the failure is the worst available kind — silent, pastoral, and invisible until somebody asks why a person's attendance rolls up under the wrong branch.

**The dry run writes nothing, and adjudication returns as a file.** The dry run validates and reports; it creates no Person, no assignment and no audit entry, so it may be run as often as needed. It emits the duplicate candidates Section 3 requires a person to decide, and that person returns a decisions file saying, per row, whether an existing Person is used or a new one created.

**The decisions file carries a fingerprint of the parsed input, and the commit refuses if it no longer matches.** Otherwise the file can be edited between the dry run and the commit, and decisions about row 41 are applied to a row 41 that is now somebody else. The fingerprint is taken over the parsed and normalized rows in order, never over the file's bytes: re-saving a spreadsheet changes quoting and line endings without changing a single fact, and a byte-level fingerprint would refuse a file nobody meaningfully touched.

**A commit is one transaction, and there is no resume.** A failure writes nothing; the file is corrected and the import run again.

Resuming was rejected for a specific reason rather than for simplicity. A resumed run meets the Persons its own earlier attempt created, each of them a Tier 1 candidate against the row that created it, and Section 3 forbids adjudicating those inline because nobody is present. Escaping that needs the batch and row recorded against every Person created, which is permanent structure for a phase that runs once.

**The dry run therefore carries the validation burden**: cycles, the root count, every `leader_row_id` resolving, sex present and mapping to a Network, and every edge same-Network. A missing birthday is reported and does not refuse the file, since Section 3 permits its absence and this section no longer requires one. A commit should fail for a structural reason only where something changed underneath it, because the dry run already refused everything else.

### The decisions file

The ruling above fixes that adjudication returns a file carrying a fingerprint, and leaves the shape of both open. An import cannot be written without them.

**It is a CSV, for the same reason the ruling chose a file at all.** It is sorted, emailed to the leader who actually knows whether those two are one person, and returned. That person opens a CSV in a spreadsheet; they open a JSON document in a text editor and edit it wrongly.

```text
input_fingerprint,row_id,decision,member_id
```

**The fingerprint is repeated on every row rather than carried once.** A comment line is not CSV, a companion file can be separated from the file it describes, and a spreadsheet round-trip preserves a column while preserving little else. The commit refuses unless every row agrees, which also catches two decisions files spliced together.

**Only rows the dry run matched to a candidate appear.** A row matching nobody has nothing to decide, and asking a person to fill three thousand rows in order to say so produces a file completed without being read — the failure Section 4 gives for asking anyone to confirm a tautology. A row absent from the decisions file is created.

**A row with a Tier 1 candidate must carry an explicit decision, and the commit refuses where it is blank.** Section 3 requires a Tier 1 candidate to be acknowledged before a Person is created, and silence is not acknowledgement. A row carrying only Tier 2 candidates may be left blank, which means create — Section 3 presents Tier 2 in a list and requires nothing of the person reading it.

`decision` is `CREATE` or `USE_EXISTING`. `member_id` names the Person where the decision is `USE_EXISTING` and is empty otherwise. The Member ID rather than the UUID, because the person adjudicating reads it off the dry-run report and may retype it, and `M-000000` survives that where a UUID does not.

**Where a row resolves to an existing Person, that Person receives the pastoral assignment the tree gives them**, and every row naming that `row_id` as its leader resolves to them. No Person is created and no Member ID is drawn from the sequence.

The assignment is recorded as `pastoral_assignment.transferred`, carrying a null previous leader — Section 21 requires a reader looking for transfers to find the entry whether it arose from a reassignment or from anything else, and "this person had no leader and now has one" is the same question answered. A Person the import *creates* needs no such entry, because their leader is among the values `person.created` already records.

**This holds for a root row too.** An existing Person named on a row with no `leader_row_id` is seated as that Network's root, and their Network is read from `network_assignments` rather than derived from their sex — the import writes no Network row for them, so what governs is the row they already carry. Section 5's "a root is created only by the initial import" is about creating the root *row*, which is what this does; it is not a bar on the Person having existed beforehand.

**A decision on a root row cannot be undone, whichever way it goes, and the dry-run report says so on every root row it reports.** Section 5 offers no succession, so a Person seated as a root stays one: reassignment refuses a root, the sex correction refuses a root, the row cannot be deleted, and the Network trigger freezes their Network. `USE_EXISTING` entangles somebody who already exists; `CREATE` mints a new Person into the seat, and where that was a duplicate the real person can never occupy it.

**The report lists root rows separately from the candidate list, because a root row that matched nobody has no entry there** — and `USE_EXISTING` is accepted for any `row_id` in the file with any well-shaped Member ID, whether or not that Person was ever a candidate for that row. A warning printed only beside a candidate would miss the hand-typed case entirely.

A dry run that refuses the file lists no root rows, and needs none: the commit refuses the same file before it reads a decision, so no root decision is reachable against it. That is why the sentence above is "every root row it reports" rather than "every root row" — the two differ only where nothing can be decided anyway.

The warning does not claim the ordinary rows are freely correctable, because they are not quite: a reassignment closes and opens in one operation, so it corrects the **leader** on an edge and cannot remove the subject from the tree. A `USE_EXISTING` naming the wrong Member ID on an ordinary row leaves that Person placed, counted in a subtree that does not contain them, with only their leader correctable. Archival does end an assignment without opening a replacement (invariant 3), and is not a remedy here: the Person on a mis-keyed row has not left the church, and Section 3 forbids archival as a way of correcting a duplicate. The root case therefore differs in degree rather than in kind — the seat is unique and the Network is frozen — and the report says which rows carry that degree.

That Person is also refused where the tree's sex disagrees with the recorded one. Sex decides Network (Section 4), so changing it is a correction under `people.correct_sex` — Admin only, audited, and forcing a pastoral reassignment of its own. An import that applied it silently would move somebody between Networks with no reason recorded and nothing to say it happened.

**The commit refuses where that Person already holds an active pastoral assignment**, naming the row. Section 5 permits exactly one, so proceeding would mean closing the existing one — which is a reassignment, carrying its own authorization and its own audit entry (Section 5). An import must not perform one as a side effect of a duplicate adjudication, because the person who decided these two records are one person was not asked whether to move anybody.

### The fingerprint

Over the parsed rows in file order. Each row contributes its seven trimmed field values; the values are encoded as a JSON array of strings, the rows are joined by a newline, and the digest is SHA-256 written as lowercase hexadecimal.

JSON encoding rather than a delimiter, because a name may legitimately contain any character (Section 3) and no delimiter is safe to assume absent. *Two characters are refused at the edge under Section 22 — a null byte and an unpaired surrogate — and that narrows what a field may hold rather than giving this fingerprint a delimiter it could rely on: neither is a character anyone would separate fields with, and the import reads a file rather than a request.* Trimmed values rather than raw, because surrounding whitespace is precisely what a spreadsheet adds and removes on its own — the class of change this fingerprint exists not to refuse.

The header contributes nothing. It is fixed, and a file whose header differs is refused before any fingerprint is taken.

**Row order is part of the digest, so sorting the input invalidates a decisions file** even though every decision would still apply correctly, since decisions key on `row_id` rather than on position. That is not an oversight. The dry-run report the adjudicator was reading names line numbers, and in a re-sorted file those line numbers point at other people — so the file they answered is no longer the file in front of them. Refusing forces a fresh report, which costs one dry run: it writes nothing and may be run as often as needed.

---

## 3. Person Model

### Required personal information

- First Name — required
- Middle Name — optional
- Last Name — required
- Birthday / date of birth — required when a Person is added, unless *Not given yet* is ticked (decision 0328)
- Sex — required, exactly:
  - `MALE`
  - `FEMALE`
- Civil Status — required, exactly:
  - `SINGLE`
  - `MARRIED`
  - `WIDOWED`
- Mobile Number — required when a Person is added, unless *Not given yet* is ticked (decision 0328)

**Both are asked for every time a Person is added through the application, and either may be left blank by ticking *Not given yet*** (ruling of 2026-10-10, decision 0328). Nothing about the tick is stored. It exists for the reason this section gives for email: a mandatory field that people cannot fill is filled with fictions, which corrupts both the data and duplicate matching — and for a birthday the corruption is worse than for most fields, because two of the three Tier 1 rules below read it. Two unrelated people carrying the same invented date match each other at Tier 1, and Tier 1 *blocks* creation, so a fabricated birthday does not merely weaken the matcher: it refuses to record real people on the strength of a value nobody meant.

Two situations produce a Person with no birthday, and the second is why this is a rule rather than a convenience. A leader meeting somebody for the first time may not know it. And **somebody may decline to give it** — a first conversation is not the moment to press for personal information, and a church that insists serves least the people most guarded about their details.

**Never fabricate one.** A placeholder is indistinguishable from a fact afterwards, and it is the failure this rule exists to prevent rather than a shortcut around it.

**No list of people missing a birthday or a mobile number is offered** (ruling of 2026-09-22, decision 0272). A list would keep pressing the people who chose not to give one. Instead the person's own record offers to add a detail that is not recorded, to a reader who may edit it.

**Absence is honest, and the matcher already accounts for it.** With no birthday on either side, neither of the two Tier 1 rules that read one can fire. Where the first and last names are equal the pair falls to the Tier 2 rule below that names an absent birthday explicitly, which is correct: less is known, so less is claimed. **Except where nothing else was given** (ruling of 2026-10-28, decision 0399): when the person being added or edited has neither a birthday nor a mobile number, equal first and last names are Tier 1, because the names are then all there is and nothing can tell the two apart. The rule reads what was given and never what the other record holds, so it says nothing about either field (Section 8). The tree import does not apply it: its rows carry no *Not given yet* tick.

**The second of those two rules usually falls to nothing at all**, and that is worth saying because the fall-through is not uniform. Tier 1's nickname-or-near-miss rule reads a last name, a first name and a birthday; the Tier 2 rule that catches an absent birthday requires **both** names equal. So two records with the same surname and a first name that is a nickname or a typo — `Mary` against `Maria`, `Jaun` against `Juan` — surface at no tier once the birthday is gone.

**Unless a mobile number is shared**, in which case they surface at Tier 2 under the rule below pairing a matching number with an equal last name — which asks nothing of the first name, and the surname is equal here by construction. That is stated because the exception is easy to miss and because households sharing a number is the ordinary case this section builds on, not a corner: a first draft of the paragraph above claimed no tier unconditionally, and called itself verified on the strength of two probed inputs with the general case inferred from them.

**It does not put a person beyond Tier 1 altogether**, and the difference bites at exactly the moment this rule is for. The third Tier 1 rule reads a **mobile number** — equal first and last names with a matching number — and Section 9 prompts for a number in the same conversation where a birthday is most likely to be declined. Households share numbers, and names are compared with `Jr` and `Sr` stripped, so two relatives on one household number and no birthdays are a Tier 1 refusal. That is the rule working as written rather than a defect, and it is named here because "no birthday, no Tier 1" is the obvious inference and is wrong.

**The larger cost is reach rather than tier, and it is accepted here rather than discovered later.** Three of the Tier 2 rules read a birthday too. The one that matters most is the surname-change rule — same birthday and first name, last name differing — which this section names twice as the case the matcher exists for. A woman whose surname changed on marriage and who has no birthday is not demoted to a weaker tier: **she is invisible to the matcher, and no other rule reaches her.** A shared mobile number does not rescue it, because both mobile rules require an equal last name and this section refuses a number as a match on its own. The remedy is the ordinary one and the only one: her birthday is added later, and the matcher reaches her from then on.

**It is added later by an ordinary edit**, under `people.edit_basic` (Section 7), by the leader who holds the person or anyone upline within scope. Nothing else is gated on it. Age is derived from birthday (Section 25) and is therefore unavailable until one is recorded, which is the accepted cost.

**This section defines adding one and does not define removing one.** An edit that sends `birth_date` explicitly as null is refused as malformed input (`VALIDATION_FAILED`, Section 22) rather than permitted by omission — any explicit null, whether or not a birthday is recorded, since the refusal reads the request and never the stored row. Omitting the field entirely is unaffected and means what it always meant: leave it alone. Making the column nullable was a decision about what may be *recorded at first contact*, and it must not silently become a decision that a recorded birthday may be erased. Whether removal should ever be possible is a separate question, and is not answered here.

**Nothing else requires one.** An edit does not, so a name can be corrected on a record that has no birthday, and neither the initial leadership-tree import (Section 2) nor the first Admin account (Section 6) does. A Person recorded without one before decision 0328 stays valid. The requirement is a question asked at first contact, and the tick is what keeps it from becoming a fabrication.

**A birthday is a day from 1 January 1900 to today in Manila** (ruling of 2026-11-13, decision 0487). Adding a person, editing one, and the Network Admin's form refuse a later or an earlier day as `VALIDATION_FAILED` on `birth_date`, saying *A birthday cannot be in the future* or *cannot be before 1900*, and the leadership-tree import refuses both too. The screens' date boxes stop at those days, so a year takes four digits; the server is the check (Section 7). **The 1900 floor is also a database constraint**, `persons_birth_date_not_before_1900`, added once the live database answered that it held no earlier birthday (`CLAUDE.md`, Migration policy); "today" moves, so the future half cannot be one. A future birthday recorded before this rule stays until an edit sends a corrected one: Edit details sends the recorded birthday with every save, so the server refuses the save and asks for it. A merge does not copy a duplicate's birthday outside the range; the kept record stays without one.

```text
persons
- id                  UUID, may be client-generated (Two identifiers, below)
- member_id           M-000000, server-assigned, immutable, never reused
- title               nullable; Bishop, Pastora and the like, shown before the name and never compared (decision 0271)
- first_name
- middle_name         nullable
- last_name
- birth_date          nullable; absent where it was not given (Required personal information, above)
- sex                 MALE | FEMALE
- civil_status        SINGLE | MARRIED | WIDOWED
- mobile_number       nullable
- merged_into_id      nullable, set where this Person was absorbed by a merge
- created_at
- updated_at
```

Lifecycle, Network, pastoral assignment, Cell membership and Cell leadership are not columns here. Each is effective-dated in its own table, because each carries history the specification guarantees (Section 26).

### Contact information

The mobile number is the only contact detail the system holds, and it is the primary means of reaching a person.

**No email address on a Person.** Email exists solely as a login credential on an Account (Section 6), where it is required and unique. It is deliberately not personal information, and must not be added as one. Most people in the church never hold an account; making an email mandatory would stall the VIP registration workflow (Section 9), and a mandatory field that people cannot fill is filled with fictions, which corrupts both the data and duplicate matching.

Keeping the two apart also closes an escalation path. Every leader holds `people.edit_basic` within their subtree (Section 7). If the login email were an editable Person field, a leader could change a downline leader's email to one they control, trigger a password reset, and take over the account. The mobile number carries no such risk because it authenticates nothing.

**No messaging handles.** Do not store Messenger, Viber, WhatsApp, or similar identifiers. They change often, they are held inconsistently, and a mobile number already reaches the same person. Following someone up is the leader's pastoral responsibility, and the system's job is to hold the number, not the conversation.

**Asked for, and never fabricated.** A first-time visitor may decline to give a number, and a field that must be filled would be satisfied with a fabricated one. It is required when a Person is added, particularly a DCC VIP (Section 9), and *Not given yet* is ticked when it is genuinely not given (decision 0328).

Store a normalized form suitable for dialling alongside the value as entered. Validate loosely: family abroad, visitors, and landlines all produce numbers that do not match a local mobile pattern, and rejecting them loses real contact detail for no benefit.

A mobile number is ordinary descriptive information, editable under `people.edit_basic` (Section 7). It is not visible outside the viewer's pastoral scope (Section 8).

### System-generated / derived

- Internal primary key: UUID
- Human-readable Member ID: system-generated, e.g. `M-001842`
- Age: calculate from date of birth; never persist age as authoritative data
- Network: organizational relationship; may be automatically assigned according to church rules
- Pastoral path
- DCC classification
- Cell classification
- Monthly attendance consistency
- Login/account status

### Two identifiers, two jobs

The UUID and the Member ID are not interchangeable, and are generated in different places.

The **UUID** is the internal primary key and every relationship points at it. It may be generated by the client, which is what allows a Person to be created offline on a phone and keep the same identity when the record later syncs (Section 23).

The **Member ID** is a human-readable handle for staff, printed reports, and conversation. It is assigned by the server from a database sequence, never by a client. A screen shows it on the person's own page and where a person is chosen from people who may share a name, and nowhere else (decision 0306).

A Person created offline therefore has a UUID immediately and no Member ID until the record reaches the server. Interfaces must tolerate that gap rather than treating a missing Member ID as an error.

### Member ID generation

- Format `M-` followed by six zero-padded digits, from a database sequence.
- Assigned once, at creation, and immutable thereafter.
- **Never reused.** A Member ID belonging to an archived Person, or to a Person absorbed by Merge, is retired permanently. It appears in printed reports and in people's memories, and reassigning it would make two different people share an identifier across time.
- Gaps are expected and acceptable. A sequence skips values on rolled-back transactions, and closing the gaps would require a global lock on every Person creation for no benefit. The Member ID is a handle, not a count of members.
- It encodes nothing. Not Network, not year, not Cell, not role. Identifiers that carry meaning become wrong when the meaning changes, and a person's Network can change (Section 4).
- On exhausting six digits, widen the format. Never wrap and never reuse.

### Name handling

Do not store only one free-form `full_name` as the canonical structure. Keep first, middle, and last names separately. Display a composed full name in the UI. **A list, a table or a picker shows the middle name as its initial** (ruling of 2026-10-20, decision 0375; on a phone, a Reports table with several figures shows a shorter form instead, the middle name left out and the title too, a Pastor or Pastora written *Ps*, Section 19, decision 0451): `Juan Santos Dela Cruz` reads `Juan S. Dela Cruz`, the initial being the middle name's first letter, raised, with a full stop, so `dela Rosa` gives `D.` and a middle name already entered as `S.` stays `S.`; with no middle name it is `Juan Dela Cruz`, and a title still comes first. **The person's own page and the duplicate check keep the middle name whole**, because where somebody is deciding who one person is, the middle name, often the mother's surname, is what tells two people of one name apart. Only the display changes: search still finds a person by their whole middle name, and sorting and matching read the name fields as before.

Validation must support legitimate names containing spaces, hyphens, apostrophes, and Unicode characters. Do not use simplistic "letters only" validation.

**A generational suffix is written into `last_name`, and is not a field of its own.** `Sedilla Jr`, never a fourth name column. The matching rules below already work this way and are stated on the assumption: they strip `Jr`, `Sr`, `II` and `III` when comparing, so `Sedilla Jr` and `Sedilla` compare equal, and they read the suffix back out separately so that a mismatch travels with the candidate as a weak distinguishing signal.

**Never write one into `middle_name`.** The matcher does not look there and middle name is not compared at all, so a suffix recorded there is silently invisible — and a father and son then lose the one signal this section gives for telling them apart, with nothing reporting it. `first_name` would in fact work, since both name fields are stripped and both are read for a suffix, but one stated place beats two working ones: otherwise the same family is recorded two ways and every screen shows it inconsistently.

**The four are a closed list.** A qualification that is not one of them — a degree, a profession, an honorific, a church title — is not a suffix and is not stored in a name field, because anything put there is compared as though it were part of the person's name.

**A title has a field of its own, `title`, shown before the name and never compared** (ruling of 2026-09-22, decision 0271). Bishop, Pastora and the like. It is optional, and blank is stored as absent. Duplicate matching and search read the name fields alone, so `Pastora Lina Ocampo` and `Lina Ocampo` are the same person to the matcher. It holds the current title only and is not effective-dated: it is for display, and no report counts it. **Only the Admin gives, changes or clears a title** (ruling of 2026-10-20, decision 0374), under `people.set_title` (Section 7): Add a Person and Edit details show the Title box to that holder alone, and the server refuses a title from anyone else. A title already recorded stays, is shown before the name, and is left as it is by an edit that sends it back unchanged or does not send it.

### Duplicate prevention

Before creating a new person, search for possible existing people using normalized/fuzzy combinations of:

- first name
- middle name
- last name
- birthday
- sex as a supporting signal

Do not enforce a strict unique constraint on name + birthday because two different people can legitimately share those values.

If a possible match exists, show the user the existing record and allow authorized confirmation of whether it is the same person.

**An edit is checked as creation is** (decision 0396). Where Edit details changes a name, the birthday or the mobile number, the same candidates are surfaced while typing and the same Tier 1 acknowledgement is asked before the save, against the record as it will read; the person being edited is never their own candidate, and an edit that changes none of those fields is not checked. The rules this section states of creation about that check — that the system never blocks, which candidates may gate, and what a refusal may show — apply to such an edit: a Tier 1 candidate the editor may not see does not gate. The audit entry records the acknowledged ids that were candidates able to gate this save — Tier 1, visible to the editor, not the person themself — and only those. A pair confirmed as different people is asked about again on a later edit; that answer is not stored for the pair.

### Matching rules

Two rules bound everything below. The system **never** merges automatically, and the system **never** blocks creation. It surfaces candidates; a person decides. A matcher that blocks will be worked around by staff inventing spellings, which produces the duplicates it was meant to prevent.

**Normalize for comparison only.** Never alter the stored values. For matching, casefold, trim, collapse internal whitespace, strip diacritics, and treat hyphens and apostrophes as separators. Ignore the suffixes Jr, Sr, II, III when comparing, and compare them separately as a weak distinguishing signal.

Whitespace normalization carries unusual weight here. `Dela Cruz`, `DelaCruz`, and `de la Cruz` are the same surname, and treating them as different is the most common way a duplicate is created.

**Tier 1 — very likely the same person.** Present prominently, and require the user to explicitly acknowledge the candidate before a new Person is created:

- same birthday, and normalized last and first names both equal
- same birthday, last name equal, and first name a known nickname variant or within a small edit distance
- normalized last and first names both equal, where the person being added or edited has neither a birthday nor a mobile number (decision 0399)

**Tier 2 — possible.** Present in a candidate list:

- same birthday and last name equal
- last name and first name equal, where birthday differs or is absent
- high whole-name similarity with birthdays differing by a transposition of digits
- one of three spellings that hid a person from every rule above (ruling of 2026-10-28, decision 0401): `Ma.` written for `Maria`, with the last names equal; the first and last names typed the wrong way round; and two first names against one, the one being the other's first word, with the last names equal (`Ana Marie` against `Ana`). These **never raise a candidate to Tier 1**: each is a guess about how a name was written, and a guess is shown rather than asked about. A candidate one of them reaches may still be Tier 1 by another rule above, as `Ana M` against `Ana` with the same birthday is by the small edit distance. `Ma.` is the only abbreviation read, a closed list as the suffixes are. Each reads the names alone, so a candidate it reaches outside the viewer's scope may appear as a possible match below.
- a similar name (ruling of 2026-10-29, decision 0405), each name compared on its own: the last names equal and the first name a known nickname variant or a small edit distance away, or the first names equal and the last name a small edit distance away, which catches a letter added, dropped, changed or two swapped (`Jon` against `John`, `Santos` against `Santoz`). Never the two names run together, which would let a long shared surname absorb two different first names, a match on the last name alone; and a name of one or two letters is never a letter away from another. It reads the names alone, never reaches Tier 1, and is asked of the application's own add, edit and pre-flight paths and of the run deciding who outside the viewer's scope appears, but not of the tree import (Section 2).

**Two adds of one person at the same moment are checked one after the other** (decision 0401). An add checks for duplicates and writes inside one transaction, after taking a lock on the last name as these rules compare it; every Tier 1 rule needs the last names equal, so two adds that could be one person twice always meet on that lock. The second waits, then checks against the first, and is asked as it would have been a minute later. Adds with different last names never wait on each other. The edit path is not serialized this way, and nor is the tree import (Section 2), whose commit is one Admin run checked against its own dry run; an add made while an import commits may still record one person twice, as before.

**Never a match on its own:** a common surname alone, a first name alone, or sex alone. Sex is a supporting signal: a mismatch lowers confidence but never excludes a candidate, because it is a frequently mis-keyed field.

**A sex mismatch annotates a candidate; it does not lower its tier.** The Tier 1 conditions above carry no sex term, and demoting on a mismatch would take the acknowledgement requirement off exactly the candidates most likely to be one person recorded twice — same name, same birthday, sex entered wrong. The discrepancy travels with the candidate so that the person deciding sees it and weighs it. A differing suffix is treated the same way, and for the same reason.

**A matching mobile number is a strong signal, but never sufficient alone.** Households share numbers, and a minor is commonly recorded with a parent's number, so two different people legitimately holding the same number is normal rather than exceptional. Treat a matching number with an equal last name as Tier 2, and with equal first and last names as Tier 1. Never treat a number alone as a match, and never block creation on one.

**Middle name absence never counts against a match.** It is optional (above) and is frequently left blank.

**A woman's last name may change on marriage.** Where last names differ, birthday together with first name remains a Tier 2 signal on its own. Do not require surname equality.

**Tier 2 candidates need somewhere to appear.** A creation workflow can only ever refuse on Tier 1, so if candidates were surfaced only at the moment of creation, every Tier 2 match would be computed and discarded. They are presented before creation instead, by a pre-flight lookup the encoder makes with the details they have so far — which is also what Section 9 asks for as the first step of registering a VIP: search existing People first.

That lookup reads the whole directory, and since the ruling of 2026-09-13 it is the reader that carries duplicate prevention: Section 8's search narrows to the actor's own scope unless asked wider, so this lookup no longer shares a reason with it and stands on its own. What it may say about a candidate depends on whether that candidate is inside the viewer's pastoral scope, and the rule has three parts — of which the first is the one that is easy to get wrong, and the third was found only after the first two had each been got right. **A Registrar account's record is the one exception to reading the whole directory**: only the Admin's lookup reaches it, and nobody else's add or edit is asked about it (Section 29).

**Which candidates appear.** A candidate outside the viewer's scope is surfaced only if they would **still** have matched a subject carrying nothing Section 8 protects — no birthday, no mobile number. Membership out of scope is therefore a function of the names and sex alone.

The test is whether a publishable rule *would* have matched, not which rule actually won. Someone matching on both their names and their birthday is classified by the stronger rule, which reads the birthday — but their presence is already explained by the names, so hiding them protects nothing and loses a real candidate.

This is not a refinement of the field rule below, it is the load-bearing half. **Membership of the list is itself a disclosure**: submit a first name that matches nobody and a surname Section 8 already makes readable, and the only rule that can fire is the one comparing birthdays — so "this person is in the result" *is* "their birthday equals the value I submitted", answered identically every time and writing nothing. No redaction of the returned object reaches that, because the object is not where the answer is.

**Any further narrowing of the list is a membership decision too, and is decided on the match the viewer is entitled to** — the full match in scope, the publishable one out of scope. The refusal below narrows to the candidates it is refusing on, which is a filter on the tier; applied to the full match it decided a stranger's presence from a tier the viewer is never told, and every Tier 1 rule reads a birthday or a mobile number, or, for the one rule asked of the full match alone (decision 0399), their absence. That the tier was then withheld from the object changes nothing, for the reason the paragraph above gives.

It follows that no publishable match is ever Tier 1, so **an out-of-scope candidate never appears in the refusal at all**. That is a rule of its own and not a restatement of “only a candidate the viewer can be shown in full may gate creation” below: gating and appearing in the body are different decisions, the gate has always been in-scope-only, and the rule below is argued entirely in terms of the response varying between refused and created. What leaked was the payload of a refusal that had already fired correctly.

The predicate that narrows the list is therefore given the tier and the identifier and nothing else. Handing it the whole candidate would leave the next one that is written able to read a birthday, with nothing to fail on it.

**What an appearing candidate carries.** In scope, the tier and the reasons it matched. Out of scope, neither, and since the ruling of 2026-10-29 (decision 0405) nothing that names them either: no name, no Member ID, no identifier and no sex, only that they are a possible match and, by decision 0404, whether they are archived. The screen shows one line for all of them, "Someone with a similar name is already recorded in another branch. Ask the Admin before adding them.", on Edit details "Ask the Admin before saving." as its second sentence, and for an archived one a line of its own with the *Archived* tag, "Someone with a similar name in another branch was archived. Ask the Admin to restore them instead of adding them again.", on Edit details "If this is them, ask the Admin to restore them." as its second sentence. The reasons name the field, and the tier is derived from which rule fired — with an equal first and last name and a birthday given, Tier 1 means the birthday matched and Tier 2 means it did not, so returning the tier church-wide is the same oracle one step removed.

**An archived candidate says so, in scope and out** (ruling of 2026-10-28, decision 0404). A candidate whose lifecycle state is `ARCHIVED` now carries `archived: true`, on the lookup and on the refusal below, and the screen shows an *Archived* tag with the line "This person was archived. Ask the Admin to restore them instead of adding them again.", on Edit details "If this is them, ask the Admin to restore them." in place of its second sentence. The line takes the place of the possible-match line, and a candidate in scope keeps its reasons beneath it. Where the candidate is outside the reader's scope the screen offers no link to the record, and since decision 0405 names nobody: the archived line above, under **What an appearing candidate carries**, takes the place of this one. The flag is put on candidates already shown and decides no membership or order, and it reads neither a birthday nor a mobile number. What it discloses outside the scope is the lifecycle state Section 8 otherwise withholds, which the owner accepted so that a person is restored rather than recorded twice.

**In what order they appear.** Candidates in scope come first, strongest match first, which is what keeps the one the viewer can actually act on at the top. Withheld candidates follow, ordered by **full name and then Member ID** — both of them fields Section 8 already publishes to a viewer outside the scope. Since decision 0405 neither is returned for a withheld candidate, and the order stays as stated, so where an archived one sits among them is still a function of nothing protected. Strongest-first is itself the tier, so a withheld candidate placed above one whose tier *is* shown reads its withheld tier back off its position, and with an equal name that reads back the birthday.

**The tie-break is not a detail, it is the rule.** Name order alone is not a *total* order, and where it ties the sort falls back to whatever order the matcher produced — which is tier order, so the channel reopens exactly where it is most reachable. A withheld candidate is one a publishable rule matched, which reads the names alone, so withheld candidates in one response often share a name with each other; two carrying no middle name may share the whole of it. Since decision 0401 a publishable rule may also match on a spelling of the name rather than the name itself, which makes ties rarer and changes nothing about the key. **And the normalized form generates ties of its own**, which is the half that is easy to miss: it drops the suffixes, so `Pedro Cruz Jr` and `Pedro Cruz Sr` are two visibly distinct published names that collide on the key — and they are publishable together for the same reason. Member ID makes the key total, encodes nothing, and is already disclosed (Section 3, Member ID generation; Section 8).

Compare the name in **the normalized form the matching rules above define**, all of it, rather than by the host's default collation, which can differ between two instances serving the same API. Not the stricter form those rules use to decide name *equality*, which removes spacing entirely; that one is a stronger collapse than an ordering needs. The form is defined once above and is deliberately not restated here — a partial restatement is what produced the omission this paragraph now names.

All three parts apply wherever candidates are returned, including the refusal that asks for a Tier 1 acknowledgement.

**Each of the three was found only after the one before it had been closed**, and every time by the same mistake: reasoning about what the response *contained* rather than what the response was a *function of*. The fields were redacted and the tier still answered; the tier was withheld and membership still answered; membership was scoped and the filter and the ordering still answered. Treat any new decision this list is subjected to — a narrowing, a sort, a page boundary, a count — as a disclosure until it is shown to be a function of what the viewer may already know.

**The lookup allows sixty a minute to one account, and says so when it stops** (owner, 2026-11-06, decision 0449). It reads the whole church, and the route's default of 120 a minute was its only bound. A lookup runs after each pause in typing a name and again when the birthday or mobile number changes, so one person entered takes several, and sixty leaves an encoder entering people quickly clear of it. Past it the lookup is answered `RATE_LIMITED`, and Add a Person and Edit details show "Checking for similar names is paused for a minute. You checked 60 names in the last minute. It runs again by itself in a minute and shows any match it finds, in your branch or another. Add Person waits until it has." (Edit details says Save) in the box where matches appear, rather than leaving it empty, and ask again by themselves a minute later. **The save waits for it**: the button reads "Add Person (after the check)" or "Save (after the check)" and cannot be pressed while the check is paused, because the Tier 1 refusal on saving asks only about the encoder's own branch, and a match in another branch is shown by this check alone. The hold is on these two screens; the create and edit routes themselves do not wait. **This is not a block in the sense of the matching rules below**: it is caused by the number of checks, never by a match, and it refuses nobody. **Every branch of the lookup reads an index** (migration `0043`): the surname's first letter, the first name and the two names swapped on indexes built on the lookup's own normalizing expressions, and the birthday and the mobile number on plain ones, since one unindexed branch of the five would read the whole table.

**A lookup that shows somebody outside the viewer's scope is written to the audit log** (ruling of 2026-09-29, decision 0304): the account that looked, the first and last name as typed, and the Persons outside the scope it showed, but not the birthday or mobile number typed. One entry per request, targeting the searching account as a church-wide search's does (Section 8). A lookup that shows nobody outside the scope writes nothing, so a viewer whose scope is the whole church never writes one. It added no limit; decision 0449 since limits the lookup to sixty a minute, replacing 0304's fourth point, and holds the save while it is paused. The entry changes nothing in the response. Since decision 0405 the response no longer names those Persons; the entry still does.

**Only a candidate the viewer can be shown in full may gate creation**, which means one inside their pastoral scope. Two reasons, and the second is the one that is easy to miss.

An out-of-scope Tier 1 candidate cannot be shown with its tier or reasons, so refusing on one would answer "acknowledge this" with nothing to acknowledge, leaving that Person impossible to create at all — a worse failure than the duplicate, and what this section means by never blocking creation.

And the refusal itself is a channel. Every Tier 1 rule but one reads a birthday or a mobile number, so gating on an out-of-scope candidate would make the response vary — refused against created — with a value Section 8 protects. That is the same disclosure as the candidate list, one field further out. The one that reads neither (decision 0399) is held to the same gate by the first reason: its candidate still cannot be shown in full.

**The cost is real and is accepted here rather than discovered later.** A cross-branch duplicate whose match rests on a birthday — the woman whose surname changed on marriage is the case this section names — is no longer surfaced to a leader outside her branch. It is still surfaced to the leader who holds her, and to Admin and the Senior Pastors at Whole Church scope. A merge is made by the Admin at Whole Church or by a Network Admin across their own Network (Section 3, Person Merge).

Thresholds and edit distances must be calibrated against real data rather than fixed here. Log the candidates shown and what the user chose, and revisit the rules once there is enough history to see what the matcher is missing and what it is over-reporting.

### Person Lifecycle (Current / Archived)

**A Person's record is never deleted or blanked, including at the person's own request** (ruling of 2026-11-07, decision 0452, the owner's: "in the church we always redeem people"). Somebody who leaves is archived, and Restore brings the same record back, with its Member ID and its history. The application offers no removal; a formal request under the Data Privacy Act is the church's to decide outside it. Every Person has a lifecycle state:

- `CURRENT`
- `ARCHIVED`

Archiving removes the Person from applicable current-network totals from the effective archive date forward, but must preserve their historical identity, attendance, pastoral relationships, Cell relationships, and audit history in full.

A real Person who has stopped attending must not automatically be archived. Lack of recent attendance is a participation/reporting concern (Section 16, Participation), not identity deletion.

An archived Person can be restored to `CURRENT`. Archiving and restoring must be recorded as historical events, not merely toggled, so that Network Summary can show and explain when and why a Person's status changed (Section 16).

Lifecycle is therefore effective-dated, not a column:

```text
person_lifecycle
- id
- person_id
- state              CURRENT | ARCHIVED
- reason             nullable, from the archive reason list above
- note               nullable, required where reason is OTHER
- actor_id           null only for a system action (Section 6, The first Admin account)
- started_at
- ended_at           nullable
```

A `lifecycle_state` column on the Person plus audit rows satisfies every sentence above and still cannot answer "who was `CURRENT` on 31 March". An audit log is a log, not a queryable as-of source: it is not indexed for the question, it is archived off in time, and reconstructing state by replaying it is exactly what this table exists to avoid. Without the table the reproducibility guarantee below is a hope; with it, the guarantee is a query.

Historical reports must remain reproducible: a report for a past period reflects each Person's lifecycle state as it stood at that time, not their current state. Archiving someone today must never change the total shown for a period before their archive date, no matter when the report is re-run. Classification and monthly-attendance reports (DCC, Cell) are period-based and never filtered by current lifecycle state, for any period including the present one. Only current-state inventory metrics (Total People, Current Cell Leaders, Cell Groups, Cell Leaders with 12+ Members, Participation) reflect lifecycle state, and only as of the period being reported.

"New Cell Leaders for a selected period" (Section 16) is period-based like attendance reporting and is not affected by a leader's later archival. "Leaders with 12+ Direct Leaders" (Section 16) is a current-state snapshot and does reflect current lifecycle state, for both the leader and the counted direct leaders.

Archive reasons must use neutral, operational language — never judgmental concepts such as "for cause," "disciplined," "bad leader," or similar. Every new archive gives one of these (ruling of 2026-10-27, decision 0397):

- `WORKING_AWAY` — *Working away*
- `STUDYING_AWAY` — *Studying away*
- `MOVED_AWAY` — *Moved away*
- `ATTENDS_ANOTHER_CHURCH` — *Attends another church*
- `PASSED_AWAY` — *Passed away*
- `RECORD_CREATED_IN_ERROR` — *Record created in error*, for a genuinely erroneous individual record, not a duplicate
- `OTHER` — requires a written comment

`NO_LONGER_IN_CURRENT_NETWORK` was the first list's and stays on the rows that carry it; it is given for no new archive. The database refuses a new archive with no reason, with that one, or with `OTHER` and no comment (migration 0032).

Duplicate Person records must be corrected through Person Merge (below), never through ordinary archiving with `RECORD_CREATED_IN_ERROR`.

Archiving and restoring are RBAC-controlled capabilities (Section 7). Ordinary leaders do not have unrestricted authority to archive people.

**Only the Admin, and a Network Admin within their own Network (Section 7, decision 0469), archives and restores, and nobody asks for it in the app** (decision 0397). The Admin talks to the Senior Pastors first. Archive is offered on People's *Absent 3+ Months* tab (Section 17) and on the person's page, at `POST /api/v1/people/{id}/archive`, so somebody who has not been away three months — who passed away last week, moved abroad, or was entered by mistake — is archived without waiting. It is effective at the moment it is made and is never backdated. It closes the `CURRENT` row and opens an `ARCHIVED` one with the reason and comment, ends the Person's own pastoral assignment with no replacement (Section 5), and ends their Cell membership (Section 10). Where they have an account that is not disabled, the account-access decision of Section 6 is made in the same act. It is refused, `INVARIANT_VIOLATION`, for somebody who leads a Cell (below), **for somebody who pastors anyone** (owner, 2026-10-28), each of whom is moved to another leader first, as Section 4 refuses a Network change while the person leads anyone, for a Network root, whose seat Section 5 gives no succession, for the actor's own Person, and for somebody already archived or absorbed by a merge.

**A DCC Sunday before the archive keeps them** (owner, 2026-10-28, decision 0397). Whether somebody is archived is read as of the Sunday, so a Person archived on Tuesday stays on Sunday's checklist while its week is open (Section 9), and their leader on that Sunday may record and correct them: for a person on that leader's own checklist for the Sunday, the save reaches them through the tree as it stood on the Sunday as well as today's (Section 7, *An effective date does not move the scope decision*). **The same holds for somebody moved to another leader since**, so a leader records the Sundays they owed whatever has happened since. Unlike an ACTIVE Cell's meetings, which pass to its new leader, a DCC Sunday stays with the leader who owed it.

**Restore** is `POST /api/v1/people/{id}/restore`: it returns the Person to `CURRENT` and nothing else, no account, Cell or pastoral leader coming back with them (Sections 5, 6 and 10). The Admin finds archived people on the tab's *Archived* view or on the person's page. **An archived person's page keeps a read-only line**, "Archived on 27 Oct 2026 · Moved away", with the comment beneath it where there is one, for every reader who may open the page.

### Archiving a Person who leads a Cell

A Person holding an active Cell leadership assignment (Section 11) cannot be archived while that assignment stands. The archive is rejected, naming what must be resolved first — for example, that the Person leads `CELL-000482`, which has nine members.

Resolve it deliberately, in one of two ways: hand the Cell to another leader, or close the Cell (Section 10). Both are explicit, authorized and audited. A handover is requested and approved, so it is not something the archiver completes alone; a closure is a single authorized action, and Admin holds `cell.manage_lifecycle` at Whole Church, so the archive is never blocked for want of a route.

Two alternatives were considered and rejected. Allowing the archive and leaving the leadership assignment in place produces a Cell whose leader is not a current Person, which corrupts Current Cell Leaders and every metric derived from it. Allowing the archive and automatically closing the Cell silently ends nine people's Cell membership, dropping them out of Cell reporting with no decision recorded about where they go.

The membership of nine people is a pastoral decision, not a side effect of an administrative form. This follows the same principle as a Network change that would orphan a pastoral edge (Section 4): reject and require the conflict to be resolved, rather than resolving it silently.

The same rule applies to Person Merge where the absorbed Person leads a Cell.

### Person Merge (Duplicate Correction)

Duplicate or created-in-error Person records must be correctable separately from ordinary archiving. Appropriately authorized users may merge one Person record into another while preserving and safely reconciling historical references.

A merge never rewrites historical attendance, pastoral, or audit records to point to a different Person — the absorbed record's history remains exactly as originally recorded, and is resolved to the surviving Person's identity when reports are generated. Identity resolution applies to every period, including periods already reported. A report for a past period, re-run after a merge, counts the merged pair as one person, and its unique-people total is therefore one lower than when the report was first run.

This is a correction, not a rewrite. A merge asserts that the two records were always one person. A past report that counted them twice was wrong at the time — it counted one human being as two, in breach of Section 1, Principle 10. Lowering the total repairs that defect; it does not alter history.

Distinguish this carefully from the lifecycle guarantee in Person Lifecycle above. Archiving is a change of state that applies from its effective date forward, and must never alter a total for an earlier period. A merge is a statement about identity that was always true. The two behave differently on purpose.

Derived figures move with the total. If each duplicate record had attended twice in the period, the surviving Person attended four times, and the classification report for that period shifts accordingly — two fewer 2nd Timers and one more 4th Timer, for a net reduction of one. Buckets must still reconcile to the new total (Section 20).

Because a previously published total can change, every merge must be surfaced in Network Summary as an explaining movement (Section 16), so that a leader holding an earlier printed report can be shown why the figure moved.

A Person may only be merged once (into a survivor that has never itself been merged away) — this keeps identity resolution unambiguous. If a survivor later turns out to also be a duplicate, that requires a separate, deliberate correction; there is no automatic chain-merging.

Because a merge is effectively irreversible, cross-entity, and can affect more than one leader's or Network's data, Person Merge requires the `people.merge` capability (Section 7). The Admin holds it at Whole Church, and a Network Admin across their own Network, under the limits below (owner rulings of 2026-11-29, decision 0519); it is not held by Senior Pastors, is never an ordinary leader action, and requires an explicit reason. There is no "undo merge" capability; an incorrect merge must be corrected manually and deliberately, not automatically reversed.

Where merging the two records' current relationships (e.g. both have an active but different Cell membership) would require choosing between two legitimately different current facts, the system must not silently pick one — it must flag the conflict for authorized human resolution rather than guessing.

**How a merge is made** (rulings of 2026-10-27 and 2026-10-29, decision 0408). On a person's page the Admin, and a Network Admin on a record they may change other than their own (decision 0519), sees "Is this person recorded twice?" and *Merge a duplicate*; the merge screen sets the two records side by side with the record kept first and *Swap which one is kept*, lists what will happen, asks why the two are the same person, and reads "Merge M-xxxxxx into M-yyyyyy". Whoever merges choosing which record is kept, with both in front of them, is the human resolution the paragraph above asks for:

- **The kept record keeps its pastoral leader and its Cell; the duplicate's open pastoral assignment and Cell membership end** at the instant of the merge, and a birthday or mobile number the kept record lacks is copied from the duplicate, the kept record's standing where both have one. A duplicate's birthday outside 1 January 1900 to today is not copied, the merge screen saying so beforehand, and the kept record stays without one (decision 0487).
- **The merge is refused**, saying why, while the duplicate pastors anyone (each is moved to a leader first, as for a duplicate who leads a Cell); while the two are in different Networks, now or at any time in the past (the sex is corrected first, backdated to cover that time, Section 4); while the duplicate is a Network root (the Admin may keep a root's record, and it stays the root; a Network Admin may not, below); while the record kept is archived (the duplicate may be archived and is joined in as it is); while either has already been merged away, or the duplicate has itself absorbed another record, so every absorbed record is one step from its survivor; and where the duplicate is the Admin's own record.
- **A Network Admin merges only inside their own Network** (decision 0519). A duplicate outside it, or in no Network, is refused as anybody outside their scope is (decision 0390). They are also refused a duplicate holding any account but a Leader's, since the merge disables it; a Network Admin's record on either side; and a record kept that is a Network root's, with or without an account, or holds an Admin or Senior Pastor account, which they read and never change (Section 7). These limits are listed with the merge's other refusals and answered as they are, `INVARIANT_VIOLATION`, so the screen shows them before anything is pressed (owner, 2026-11-29). Nobody is told; the audit entry names who merged.
- **Every figure counts the pair as one person** (above). A Sunday or Cell meeting marked on both records counts once, and **Present wins**: an Absent on the other record only means that leader did not see them. A SUYNL lesson or a Training graduation on both counts once, **on the earlier date**, which is the date Win 3 and any count by period read. The duplicate's attendance, lessons and graduations count for the kept person. **In a past period when both records had a pastoral leader, the person is placed under the kept record's leader**, and under the duplicate's only for a period the kept record had none; where it had none and more than one duplicate had one, under the **newer** duplicate's leader, the record created later and the higher Member ID breaking a tie. **A meeting a duplicate led counts where the kept record sits**: every figure that places a meeting by its responsible leader resolves that leader to the kept record, Recording Status, a Cell report's "meetings recorded" line and its rows by leader included, since a Cell meeting is owed by the person who led the Cell; on a date when the kept record had no pastoral leader, the meeting counts in the branch of the leader the duplicate had then (decision 0408, point 23). So each leader's rows still add up to the total (Section 20). **Past DCC coverage is not changed by a merge**: a leader whose only disciple on a Sunday was the duplicate did owe that record (decision 0224). **Unticking a lesson or graduation reaches every record of the person**, so one shown from a duplicate can always be withdrawn (Section 28). **Attendance before the system takes the larger of the two records' counts**, the DCC count and the Cell count each on its own, until the kept record's count is saved again, which replaces the counts of the records merged into it by then; a record merged in later is still compared (Section 9, decision 0521).
- **The duplicate's page stays, read only, and says "This record was merged into M-yyyyyy"**, with a link to the kept record, who merged it and when, and not the reason, which stays in the audit log. It offers no action and shows no leader or Cell, so a printed report or a saved link naming the retired Member ID still explains itself. **It opens for anyone who may open the record kept**: the merge ends the duplicate's pastoral assignment, so its page is authorized against the record kept (Section 7). **A report opened for a merged-away leader shows the kept record's report**, with a line saying the old record was merged into it.

Person Merge is an identity/data-correction operation and must never provision credentials or grant system access — this stays strictly separate from Account Provisioning (Section 6), which remains its own explicit, authorized workflow:

- A merge must never automatically create a new Account for the surviving Person.
- If the absorbed Person has an Account, that Account must be disabled as part of the merge, and its active sessions and refresh tokens must be revoked immediately, not merged or transferred to the survivor.
- Passwords, sessions, refresh tokens, activation tokens, or any other credentials are never merged or transferred to the survivor.
- If the surviving Person already has an Account, it remains subject to its existing account status and authorization rules, unaffected by the merge.
- If the surviving Person has no Account, they remain without one after the merge — if they later require login access, an authorized user must use the normal Account provisioning/activation workflow (Section 6), not the merge action.
- All merge-related Account changes must be audit logged (Section 21).

---

## 4. Networks and Senior Pastors

The church has two homogeneous organizational networks:

- Men's Network
- Women's Network

Senior Pastors:

- Bishop Oriel Ballano
- Pastora Geraldine Ballano

Both Senior Pastors have church-wide visibility across both Men's and Women's Networks.

Network is assigned automatically from sex, according to the homogeneous-network rule, and is displayed on the form while the Person is being encoded. Store the resulting relationship explicitly rather than deriving it on every query.

It is assigned rather than proposed for confirmation. Under the homogeneous-network rule the mapping is total, so a confirmation step asks the encoder to approve a tautology, and confirmations of tautologies are clicked without being read. The field that can genuinely be wrong is sex, which the encoder is entering at that moment, so the Network is shown beside it rather than behind a second click.

A sex recorded in error is corrected through the audited Network-change path (Correcting a person's sex, below), which is the proper remedy and leaves a trail that a silent confirmation click would not.

**Add a Person states the Sex as already decided when the adder holds a pastoral assignment under a leader** (ruling of 2026-10-20, decision 0373, replacing decision 0305's pre-selected choice of 2026-09-29). Everyone such an adder may name as the new person's pastoral leader is in their own Network (Section 5), so their own sex is the only one a save can carry, and the form shows it as a line with its Network, saying that a person of the other sex is added by a leader in the other Network, rather than offering a choice that could only be refused. A Network root and anybody holding no pastoral assignment choose, with nothing pre-selected, since they add people to both Networks. The rule reads the adder's place in the tree, never their account's role. A sex the adder's own record holds in error is corrected on that record (Correcting a person's sex, below).

### Network assignment history

```text
network_assignments
- id
- person_id
- network            MENS | WOMENS
- reason             nullable, for a correction
- actor_id           null only for a system action (Section 6, The first Admin account)
- started_at
- ended_at           nullable
```

A `network` column on the Person cannot answer which Network someone belonged to during a past month, and every Network-scoped report for a closed period depends on that answer.


A person's network relationship must be preserved historically (effective-dated), the same way pastoral assignments and Cell category are, so that Network-scoped reports remain accurate for past periods even if a person's network is later corrected or changed.

For Version 1, a person's initial network assignment becomes effective on the date/time the Person is encoded/created in the new system. Do not attempt to reconstruct or infer network history from before the person was encoded, and do not fabricate legacy network-change dates. The system is authoritative for network history from each person's encoding date forward; subsequent network changes must preserve their actual effective history from that point on.

### Correcting a person's sex

A person's recorded sex may be corrected — most often an ordinary data-entry fix. Because sex determines Network, this is never an ordinary field edit and is explicitly outside `people.edit_basic` (Section 7).

Correcting sex is an explicit, authorized, audited operation, governed by `people.correct_sex` (Section 7). It is Admin-only at Whole Church scope, and no other role holds it. Correcting a Network Admin's moves the Network they administer with them and ends their sessions (Section 7, decision 0469), and the dialog says so. Where the correction changes the person's Network, it is carried out as a Network change: the current Network assignment is closed and a new one opened, effective-dated, preserving history exactly as any other Network change does. Never re-derive Network silently from the new sex value. **It is made from the person's page, as its own action beside their Sex, never inside Edit details** (ruling of 2026-10-18, decision 0367): the dialog states the change and the Network it moves to, requires a reason, asks for a leader in the new Network when the person has one now, offers an earlier date only to an account that may backdate, and says before the form what refuses it.

**A correction always carries a reason.** The `reason` column on `network_assignments` is nullable because an initial assignment has nothing to explain; a correction is the case it exists for. The reason is required by the operation, is written to the Network row, and appears in the audit entries the correction produces (Section 21).

**A correction that changes nothing is refused as malformed input.** Sex has two values and the Network mapping is total, so a submitted sex equal to the recorded one is the only way for a correction to change neither. It answers `VALIDATION_FAILED` (Section 22) rather than succeeding silently: the operation demands a reason and writes an audit trail, and an audited correction that corrected nothing is a record that misleads whoever reads it later. A client that lost the response to a real correction recovers it by retrying with the same `Idempotency-Key`, which is what that header is for — not by resubmitting a value that is already in force.

**An archived Person's sex may be corrected only where no reassignment is forced.** Section 5 forbids reassigning an archived Person, and the atomic pair below *is* a reassignment, so a correction for an archived Person who still holds an open pastoral edge is refused: restore them first, which is an explicit and separately audited decision. Where they hold no open edge — the ordinary state after archival — nothing is stranded and the Network change stands alone, so the correction proceeds. A data correction on an archived record is legitimate; re-parenting one is not.

A Network change must never leave a person under a pastoral leader in their former Network. If the person has an active pastoral assignment that the change would render cross-Network, the Network change and the corresponding pastoral reassignment must be performed together as a single atomic operation — neither can validly precede the other, since each alone leaves the tree in an invalid state. The system must reject a Network change submitted without the reassignment it requires, and must never silently drop the person's pastoral assignment to resolve the conflict.

**The two carry one effective instant, and it is the same instant.** The closing of the old Network row, the opening of the new one, the closing of the old pastoral assignment and the opening of the new one all take an identical timestamp, stamped once by the API and written to all four rows.

This is not a tidiness preference. The old edge is legal for every moment up to the change and illegal from the change onward, so the only moment at which it can be closed without ever having been invalid is the exact instant the new Network takes force. The same-Network check on a Network change looks at edges open at the effective date or beginning after it (Section 5, Database enforcement); an edge closed at exactly that instant is neither, and passes. An edge closed a microsecond later is open at it, is compared with the corrected Network already in force on one end and the old one on the other, and is rejected — which is correct, because for that microsecond it genuinely was a cross-Network edge.

So the schema permits the atomic operation at one instant and at no other. Stated here because the failure mode of leaving it unwritten is specific and bad: an implementer meets a constraint violation, reads it as the timestamps being too close together, and separates them — which does not fix the write, and if the check were ever loosened to admit it would open the gap this rule exists to close.

**A Network root's sex is not corrected through this path.** Section 5 gives each Network exactly one root, says a root cannot be reassigned by anyone including Admin, and calls changing who holds a root position a deliberate Network-level decision rather than a pastoral one. Moving a root between Networks here would leave one Network with no root and the other with two, which no rule permits and nothing else would refuse. The correction is rejected before the disciple refusal below, so that a root — who by construction leads people — is refused for the reason that actually applies.

**A Network change is refused while the person leads anyone.** If the person holds any open pastoral assignment as the **leader**, the change is rejected, naming the disciples that must be moved first. Each is then moved by an ordinary, separately authorized, separately audited reassignment (Section 5), and the Network change is attempted again once none remains.

This is the rule Section 3 already applies to archiving a Person who leads a Cell, and the one this section states for a Network change that would orphan a pastoral edge: reject and require the conflict to be resolved, rather than resolving it silently. Where a leader's twelve disciples must each find a new leader, that is twelve pastoral decisions, and the alternatives were to have an administrator supply twelve destinations inside one correction payload or to have the system choose them by rule. Both put a pastoral judgement inside a data-correction form.

It also removes the need for the correction itself to carry more than one reassignment. With no open downline edge left, the only edge the change must resolve is the person's own, which is the single atomic pair described above.

**This one is a domain-layer rule and the database cannot hold it.** The same-Network trigger is `DEFERRABLE INITIALLY DEFERRED` and therefore sees only the state at commit, so a transaction that closes a disciple's edge, opens their replacement, and performs the correction all at once commits legally — the schema still permits exactly the combined operation this rule forbids. The refusal is a precondition on the state the request arrives in, which no constraint can observe. It is enforced in `networks`, tested at the API layer, and named here so that nobody reads the passing constraint as agreement.

**The two sides would have taken different destinations, which is why doing them separately is also clearer.** The person being corrected moves to a leader in their **new** Network — they are the one whose Network is changing, and the trigger compares their replacement edge against the corrected value already in force. A disciple moves within their **own, unchanged** Network, because nothing about them has changed. Those are two different rules, applied by two different people at two different times, and running them through one endpoint invited applying one rule to both.

**A Network change is refused while the person leads a Cell**, on the same terms and for the same reason. If they hold any open Cell leadership assignment (Section 11), the change is rejected, naming the Cells that must be resolved first. Each is resolved by handing it to a new leader through request-and-approve, or by closing it — both ordinary, separately authorized, separately audited operations (Section 10) — and the Network change is attempted again once none remains.

It is refused with `INVARIANT_VIOLATION` (Section 22): a Network change leaving a Cell stranded is a record the rules reject however it was submitted and whoever submitted it, which is what that code means, and it is what the pastoral refusal beside it already answers.

**Naming the Cells is a disclosure, and it is safe for the reason the pastoral refusal gives for naming disciples**: Section 8 protects Cell membership and Cell IDs for a person outside the reader's scope, and every capability that reaches this path is held at Whole Church only (Section 7). A narrower grant would make this the disclosure of a branch the actor does not oversee, and the refusal would have to name a count rather than the Cells.

**A Network change is refused while the person holds a Cell membership**, on the same terms. Section 10 leaves the choice to this section — "resolve both together or reject the change" — and rejecting is what the leadership half above already does, for a failure that is identical in kind: after the change the person is presently a member of a Cell in the Network they have left, and no write to `cell_memberships` will ever re-examine that row to say so.

**This is not the same rule as the floor's membership term, and the difference is stated below** (*Why a closed membership the correction reaches over is treated differently from an open one*). The reason is not that the membership is compared only at its own `started_at` — it is compared again at every leadership start it spans, which is why the floor's term reaches further than that instant. What distinguishes this refusal is that the relationship is **live**.

The membership half is reached by nothing the leadership half does. Membership does not mirror pastoral assignment (Section 10), so an ordinary member of a Cell need not be pastorally under its leader and need not lead anything at all — refusing while a person *leads* catches none of it.

**The remedy is to end the membership, not to move it, and the difference is not stylistic.** A person in the Men's Network cannot be moved into a Women's Cell first: the membership would be compared at its own start with the member in one Network and the leader in the other, and refused. So the order is end the membership, correct the Network, then add them to a Cell in the Network they now belong to. Only the first step blocks the correction, and it is one authorized operation an administrator performs the same afternoon (Section 10).

That is why this half is settled separately rather than by symmetry: it shares the leadership half's justification and none of its cost. Nobody waits weeks, no Cell is closed, and no second party is required.

**Leadership is refused before membership**, so that a person who holds both is told about the obligation that takes weeks rather than the one that takes minutes. This section already fixes an order for the same reason — the root refusal fires before the disciple refusal so a root is refused for the reason that actually applies.

**What it prevents is invisible to every check the schema has, and that is what makes the refusal worth its cost.** A Cell takes its Network from its leader, so letting the leader's Network change carries the Cell across and leaves every existing member on the wrong side of a rule the system otherwise holds absolutely — and **nothing raises**.

The reason is stronger than it first appears, and stating it loosely invites the wrong fix. `assert_membership_same_network` compares both sides **as of the membership's own `started_at`**, not as of now, because a membership must have been legal when it was opened. So the comparison instant precedes the Network change, both sides still resolve to the old Network, and the trigger would not object *even if the row were written again*. It is not that the rows are never rewritten; it is that rewriting them would not help.

**What does surface, immediately, is the Cell's ability to function.** No further member from the roster's own Network can be added, because a new membership is compared at its own start with the member in one Network and the leader in the other. And the Cell becomes unhandoverable: the leadership trigger refuses an incoming leader who shares neither the outgoing leader's Network nor the members', and after the change no one person satisfies both. So permitting the change destroys the first of the two remedies this rule names, leaving closure as the only exit — which is an argument for refusing rather than merely a consequence of it.

The reports stay silent throughout. Coverage, attendance and classification all keep computing, and the discrepancy surfaces when somebody asks why a Network's figures contain people who are not in it.

**The alternative was to cascade**, moving or dispersing every member as part of the correction. It is rejected on the argument this section already makes for the pastoral half: where a Cell holds a dozen members, that is a dozen pastoral decisions, and an administrator supplying their destinations inside a data-correction form is the shape both alternatives above were refused for. Section 10 gives those decisions their own operation, with an explicit recorded choice about every member; a correction must not make them by rule.

**A Cell with no members is refused too, and the uniform rule is deliberate.** A Cell's Network is fixed from the moment it is created: no operation this specification defines moves one between Networks, and Section 10 keeps it that way from both ends — approval refuses a request whose prospective leader has had their Network changed, and refuses a handover where the incoming and outgoing leaders do not share one. A Network change on the sitting leader is the one route that would move it, and it moves it silently. That is the ground for refusing, and it does not depend on the Cell holding anybody.

*An earlier version argued instead that a Cell whose Network flips makes past-period figures move, against Section 3's reproducibility guarantee. That is not so, and this section says the opposite four paragraphs below: `cells` carries no Network column, a Cell's Network is derived from its leader's, and Network is effective-dated — so re-running March still resolves March's Network and no past figure moves. The claim would be true only of a report resolving a Cell's Network through its leader's* current *Network, which Section 3 forbids.*

A narrower rule would also make the refusal depend on a roster the administrator cannot see from where they are standing.

A `CLOSED` Cell holds no open leadership assignment (Section 11), so it never blocks a correction. This rule reaches only Cells that are still running.

**This is a domain-layer rule and the database cannot hold it either**, for the reason the pastoral half gives above: the refusal is a precondition on the state the request *arrives* in, and a commit-time check sees only the state it ends in — which a transaction resolving the Cell and performing the correction together would satisfy. Both are enforced in `networks`, beside the pastoral precondition, and tested at the API layer.

**The cost is a correction blocked behind a pastoral decision, and it is larger here than for the pastoral half.** Moving a disciple is one authorized call an administrator can make the same afternoon. Handing a Cell over is request-and-approve: a second party, and a person judged ready to lead, which is weeks rather than hours. The only remedy an administrator can perform alone is closing the Cell, and closing a working Cell to correct a data-entry error is a real cost rather than a nominal one.

*This is stated as a difference because an earlier version called it identical to the pastoral cost, which this section does not accept anywhere and which is not true of the remedies.* It is accepted because the alternative is a correction that silently invalidates every membership in the Cell and leaves it unable to take a new member or change hands.

**A backdated correction reaches only as far as it can be made legal.** Where `records.backdate_effective_date` (Section 7) is used to give the correction an effective date in the past, that date must be **strictly later** than the latest of:

- the `started_at` of the person's current pastoral assignment;
- the `ended_at` of every already-closed assignment touching them, **in either direction**;
- the `ended_at` of every already-closed Cell leadership they held;
- for every already-closed Cell membership they held, its `started_at`, or the start of the last Cell leadership that began while it was open, whichever is later.

**Strictly later, not "at or after", and the difference is a real failure rather than pedantry.** Both pastoral bounds break at exact equality, for the same underlying reason: at the instant a row starts or ends, the corrected Network is already the one in force, so a comparison made at that instant sees the new value on one end of an edge and the unchanged value on the other.

- At `eff` equal to the current assignment's `started_at`, the atomic pair closes that assignment at its own start. The resulting zero-length row is re-validated on the closing write and compared at that timestamp, where the person already resolves to the corrected Network while their old leader does not. The assignment was cross-Network for the whole of its life under the corrected value, so there is no instant at which it can honestly be closed.
- At `eff` equal to the `ended_at` of a zero-length closed edge, the same happens on the Network side. The edge is selected and compared at its own timestamp, where the person resolves to the corrected Network. Being closed, it cannot be reassigned.

One instant later, both pass: the old row still covers the comparison instant, both ends resolve to the old Network, and the edge was legal for every moment it existed.

The reason there is a limit at all is that the remedy runs out. The check reaches forward from the effective date, so a correction backdated into a period the person has since left strands an assignment that closed before today: it must be reassigned to satisfy Section 5, and it cannot be, because a period that has already ended cannot be given a different leader without rewriting a closed row — which Principle 12 and Section 5 both forbid. There is no legal write that resolves it, so permitting the attempt would mean permitting a failure with no remedy to offer.

**The limit covers both directions because the check does.** The same-Network check on a Network change considers every edge touching the person as a person *and* as a leader (Section 5, Database enforcement). A closed edge on which they were the leader, ended after the effective date, has exactly the problem above and involves no row of their own — so a floor bounding only their own assignment would leave it unreachable.

Open downline edges need no term of their own, because the refusal on open *pastoral* downline edges above has already refused the change while any exists. (The Cell refusals beside it are different rules and bound nothing here; closed Cell relationships are bounded by the floor's own two Cell terms.) That is deliberate: a floor carrying a term that can never bind reads as though it were doing work.

The case that term used to cover is worth keeping, because it is why the refusal has to be unconditional rather than date-aware. An open edge on which the person is the leader and which **began after** the effective date cannot be resolved at all: closing it at the effective date is impossible, since that precedes its own `started_at`, and closing it at its own start leaves it beginning after the effective date, so it is still selected and still compared. The refusal therefore reaches every open leader-side assignment whatever its dates, and a narrower rule that only refused edges overlapping the effective date would let this one through.

Each term is a maximum over rows that may be empty, and an empty term contributes nothing. A Person encoded but not yet assigned has no rows at all, so their floor is unbounded and a correction may be backdated freely — there are no edges to strand.

The floor's second term is written over **edges**, which are rows with a leader, so a Network root's own row never enters it: a row with a null `leader_id` is passed without comparison by the same-Network trigger and can never be an edge the correction has to strand.

**The two Cell terms are bounded by a different mechanism from the pastoral ones, and reading them as the same shape gets one of them wrong.** A closed pastoral edge is bounded at its `ended_at` because `assert_network_change_keeps_edges` *selects* it: on the `INSERT` of the new Network row it compares every edge with `ended_at` after the effective date, and on the `UPDATE` closing the old row it reaches further still, bounded by that row's own `started_at`. Nothing selects a Cell relationship in either firing — that trigger reads no Cell table, and the Cell triggers fire only on writes to their own tables. A Cell relationship is therefore stranded not by being re-examined and failing, but by never being examined again: a comparison that validated it would now go the other way, and nothing will ever make it.

So each Cell term is the **latest instant at which the relationship was ever compared**. That is the question to ask of any new one, and it is not always the row's own start.

**A Cell membership is compared at its own `started_at`, and again at the start of every leadership that began while it was open.** The first is `assert_membership_same_network`, member against the Cell's leader. The second is the member scan inside `assert_leadership_stays_in_network`, which reads the member's Network as of the *incoming leadership row's* `started_at` for every membership open at that instant.

Its term is therefore its `started_at`, extended to the last leadership start it spans. Both are rows of the person's own Cell and its own leaderships, so nothing has to be inferred from other people's records to compute it.

*The first version of this rule said a membership is compared at its start "and at no other instant", and bounded it at `started_at` alone.* That was true of one trigger and false across two, and the gap was reachable by ordinary history: a member who joined in January, whose Cell changed hands in March, who left in June, and whose correction is dated February. It committed, and left the March handover asserting a Cell containing a member of the other Network. Reproduced against the schema before this paragraph was rewritten.

**A Cell leadership is bounded at its `ended_at`, for two reasons that hold over different stints**, and it is worth having both because either alone would look like an over-refusal.

- **Where the stint ended in a handover, `ended_at` is exact.** The successor's row compares the outgoing leader's Network as of the successor's own `started_at`, and contiguity forces that instant to equal the outgoing `ended_at` (Section 10, and `assert_leadership_stays_in_network`). A correction dated at or before it makes the successor's assignment retroactively cross-Network — a row belonging to neither the corrected person nor the members.
- **Where the stint ended in a closure there is no successor, and what is stranded is other people's rows.** Members who joined during that person's leadership were compared against *their* Network as of each membership's own start, and a correction reaching back into the stint moves it under them. Those memberships cannot be enumerated from the corrected person's own rows. Bounding past the end of the stint covers every one of them without trying.

The over-refusal is confined to the second case and is small: a Cell that never held a member strands nobody, and its former leader is bounded anyway. It is accepted because the alternative is a bound that has to reason about other people's rows to decide one person's floor.

**The two halves are deliberately not one clause, and must not be tidied into one.** Stating both over `ended_at` would be sound, because `ended_at` is never earlier than any instant the relationship was compared at — and it would refuse writes that are provably safe. For a membership that spanned no handover, every date after the join leaves it legal; for one that did, every date after the last handover does.

**Open Cell relationships contribute no term**, for the reason the open downline edges do not, above: the change is already refused while any exists.

**One consequence differs from the pastoral one, and the difference is the reason for the split.** Clearing the blockage means ending the person's open membership, which closes it today. Were that term written over `ended_at`, the floor would fall on the current day and a correction would be unbackdatable for anyone who has ever been in a Cell, which is very nearly everybody. Ending a membership creates no new comparison instant, so under the rule as written the floor stays where the last one actually fell. The pastoral case genuinely does fix the effective date to today, as this section records below — but that is forced by the trigger selecting on `ended_at`, not chosen, and the two must not be made to agree by giving the Cell term a bound its own mechanism does not ask for.

**Why a closed membership the correction reaches over is treated differently from an open one.** This section refuses the change outright while an open membership stands, and permits a correction dated inside a membership that has since ended. The fact pattern looks identical and the difference is not the comparison instant, which is the same for both.

It is that an open membership is a **live** relationship. After the change the person is presently a member of a Cell in the Network they no longer belong to, in breach of a rule this specification holds absolutely, and that Cell can no longer change hands: `assert_leadership_stays_in_network` refuses an incoming leader who shares neither the outgoing leader's Network nor every open member's, and after the change no one person satisfies both — a successor in the outgoing leader's Network is refused by the member scan, and a successor in the stranded member's new Network by the leader-to-leader check. That is the fuller form this section already states for a change to the leader's Network. A closed membership is a **historical period**, and the change leaves no live relationship anywhere — which is the bargain this section has already struck in writing, that closed periods keep the Network recorded for them, including where it is now known to be wrong.

*A third consequence was listed here and withdrawn: that the Cell could take no further member from its own roster's Network. That holds where the **leader's** Network moved, which is what the paragraph above states it of, and not here. `assert_membership_same_network` compares a joining member against the Cell's **leader**, never against the members already in it, so a Cell holding one stranded member goes on accepting members normally. The three consequences were carried across from the leader case without re-deriving which of them survive on the member side.*

The floor is what keeps that bargain honest: it refuses any date that would falsify a comparison some row still depends on, and permits only dates that leave the record merely out of date.

**A correction may not be dated at or before the moment the Network it corrects took effect.** This is separate from the floor above and is not one of its terms: it bounds the Network row rather than the pastoral edges. At that instant the correction would close the live Network row at its own `started_at`, and Section 5 makes such a row inert — no instant resolves to it — so the period the person spent in their former Network would disappear from every as-of query, and every past-period Network-scoped report for them would move, with nothing raised.

Section 5 reserves a zero-length close for a row entered in error, written deliberately by a path that says it is correcting. A sex correction is not that. It is effective-dated, and this section already accepts in writing that closed periods keep the Network recorded for them, including where it is now known to be wrong — erasing the period outright is the opposite of that bargain, not a stronger form of it.

It is reachable wherever the floor is empty, which is most ordinarily a Person with no pastoral assignment at all, whose correction this section says may be backdated freely. "Freely" means as far back as the record goes, not before the record begins. The refusal names the day after the Network row began.

The system therefore **rejects the correction and names the earliest date it can legally take**, rather than failing with a constraint violation the administrator cannot act on. The rejection is a rule about what can be recorded, not about the actor's authority, so it answers `INVARIANT_VIOLATION` (Section 22).

**Where no date can clear the floor, the refusal names none.** The floor can fall on the current day — moving a disciple aside closes their edge as of today, which **One consequence is sharp** below makes the *ordinary* outcome — and the day after today is tomorrow, which no correction may take because an effective date is a correction to the past. Naming it would hand the administrator the one answer guaranteed to be refused again, which is the failure this rule exists to prevent. The system instead says that the correction cannot be backdated at all and will take effect now if submitted without an effective date. That succeeds in every case but one: every bound is read from a row already written, so it lies in the past — unless a record for this person carries the very instant the undated correction is taking, which two operations landing in the same millisecond produce. That is a collision rather than a decision, and it answers `RESOURCE_BUSY` (Section 22) so the identical submission may simply be retried.

**The floor is an instant and the effective date is a day, so the answer is the day after the floor's day.** An effective date is a date-only field (Section 22) resolved to the start of that day in Asia/Manila (Section 20), while the floor above is a timestamp taken from rows written at whatever moment they were written. The earliest legal date is therefore the Manila calendar day *following* the day the floor falls in, and that holds however the floor sits within its day: the start of the floor's own day is never strictly later than the floor, and the start of the next day always is. A correction with no effective date takes the instant it is recorded, and clears every bound above, since each is read from a row already written — with the one exception the paragraph above names, where a record for this person carries that very instant.

This is why the refusal names a **date** rather than echoing the floor. An administrator handed a timestamp would have to work out which day to submit, and the day containing that timestamp is the one day that will be refused again.

**One consequence is sharp, and follows from the two rules together rather than from either alone.** Moving a disciple out of the way closes their edge as of today, and that `ended_at` becomes the floor immediately. So a correction for someone who has just had disciples moved cannot be backdated at all: it takes effect from today forward, and the months in which they led those disciples keep the Network recorded for them. Anyone reading only the refusal rule would expect clearing the disciples to unblock a backdated correction, and it does the opposite.

The cost is real and is accepted: closed periods keep the Network that was recorded for them, including where it is now known to be wrong. Two things make that the better failure. Those periods have already been reported, and Section 3 guarantees a re-run reproduces what was reported — a correction reaching into them would move totals for months a leader may be holding on paper. And a person's Network is derived from sex, which the correction is fixing; the reported figures for a closed month reflected the church's understanding at the time, which is what a historical report is for. Where the true history genuinely matters, it belongs in the audit entry the correction already writes (Section 21), not in a rewritten relationship row.

Both Cell relationships are now settled above: a Network change is refused while the person leads a Cell, and refused while they hold a Cell membership. Neither is flagged for human resolution any longer, because neither requires choosing between legitimately different facts — the conflict is resolved first, by an ordinary authorized operation, and the correction is retried. Where some *other* relationship does require that choice, flag it rather than guessing (Section 3, Person Merge).

---

## 5. Pastoral Hierarchy

Model pastoral responsibility as an arbitrary-depth tree.

Example:

```text
Oriel
  -> Raymond
       -> Mark
            -> Juan
```

A leader can see their authorized subtree. A leader cannot automatically access a parallel/sibling branch.

Do not encode `12`, `144`, or `1728` as account roles.

### Pastoral assignments do not cross Networks

A leader and their direct pastoral subordinate must belong to the same Network (Men's or Women's) — pastoral hierarchy does not cross Networks, consistent with the homogeneous-network rule in Section 4.

A leader needing to review reports from another Network (e.g. an oversight leader checking both Senior Pastors' direct 12 for reporting accuracy) does not require a pastoral reassignment or a cross-network hierarchy edge. That need is met entirely through an explicit RBAC scope grant (Section 7) — read-only reporting visibility at the needed scope, independent of and without altering the leader's own pastoral position.

Because Senior Pastors may perform reassignments in either Network (Section 7), this constraint must be enforced as a server-side invariant on every assignment write, not merely implied by the shape of the hierarchy. See Changing a person's pastoral leader below.

### Network roots

Each Network has exactly one root leader: Bishop Oriel Ballano for the Men's Network, and Pastora Geraldine Ballano for the Women's Network (Section 4).

A root leader has no pastoral leader above them, and that fact is **recorded as a row**: an active pastoral assignment whose `leader_id` is null. The row exists and is what makes them a root. This is the intended state, not missing data.

Earlier wording said a root had "no active pastoral assignment" *and* that a root leader has a null `leader_id`, which are different claims about whether a row exists. The row-based reading is the settled one, for two reasons. It is the only one under which "is this person a root" is a question the database can answer, and every rule that needs to distinguish a root from an unassigned Person depends on that — a Network change is refused for a root (Section 4) and must not be refused for someone merely unassigned. And the alternative needs a durable record of who the roots are, which Section 7 declined to create on the grounds that it would put the church's two most consequential positions behind a row somebody could edit.

**A Person with no active assignment row at all is therefore never a root; they are unassigned** — surface them as such rather than silently rendering them as a second root of the tree.

A root leader cannot be reassigned by anyone, Admin included, because there is no valid leader above them. Changing who holds a root position is a deliberate Network-level decision, not a pastoral reassignment.

Never represent a root as an assignment pointing at itself. A self-referencing row is rejected by the no-self-assignment constraint, and would make the root its own ancestor — a one-node cycle.

**The count is enforced, not assumed.** A root row carries `root_network`, the root seat for its Network, and a partial unique index over it permits no second occupant while the first is open. The index is partial over open rows, so a closed root row occupies nothing and the history of who held the position is preserved.

That is a column on `pastoral_assignments` and a shape amended because a rule needed it, exactly as `account_roles.senior_pastor_slot` was — and for the same two reasons rather than by resemblance. A trigger counting open roots is not a constraint: under `READ COMMITTED` neither of two concurrent transactions sees the other's uncommitted row, so both count zero and both commit. And `pg_restore --disable-triggers` skips a constraint trigger while never skipping a unique index, so a restore could load a second root in silence.

**The seat denormalizes a Network onto an assignment row, and two checks keep it honest — because one does not.** The first version of this rule argued that no check was needed on the Network side, since this section refuses to reassign a root and Section 4 refuses a Network change for a root. Both are true of the application and neither was true of the database: the same-Network trigger examines only rows with a non-null `leader_id`, so a root's own row is never looked at on a Network write, and a check comparing the seat against the Network in force at the row's `started_at` reads frozen history and cannot see a later change. Probed, a Network change on an open root committed and left the seat naming the Network the person had left.

So both directions are constrained. A trigger on `pastoral_assignments` refuses a seat that disagrees with the person's Network as of the row's `started_at`, which stops the column being written to a lie. A trigger on `network_assignments` refuses any write leaving an open root seat disagreeing with its holder — this section's existing refusal to move a root, expressed as a constraint rather than as application code.

That second trigger asks two things, and the second is the one that is easy to leave out. The Network in force at the **root row's own** `started_at` must still equal the seat, which catches a row whose start is moved out from under it; and the person must still hold an open Network row equal to the seat, which catches the Network being changed, and catches it being **ended without a replacement**. The second matters more than it looks: a root whose Network row is merely closed belongs to no Network from that instant, while the index still reads their seat as occupied — so that Network has no root in fact and cannot be given another one.

**Zero roots in a Network is a legal database state and is not a legal church state.** It is what a fresh installation holds before the import runs, so the constraint cannot forbid it; the import refuses a file that does not carry exactly two roots, one per Network (Section 2, How the tree import runs).

**A root is created only by the initial import.** No endpoint creates one: `POST /api/v1/people` requires a pastoral leader, and this section makes who holds a root a Network-level decision rather than an encoding one. The service layer states the placement as a choice — under a named leader, or as a Network root — rather than as an identifier that may be null, because a nullable identifier cannot distinguish a root from an unassigned Person and the two are different states this section is at pains to separate.

**How a root position changes hands is not defined here, and is deliberately not implied by the seat being freeable.** The index permits a successor once the previous root's row is closed, but no section defines who may close it or under what capability, and both write paths that could refuse a root outright. Until that is settled, a succession is not an operation this system offers.

### Recommended historical model

Prefer a pastoral assignment/history table for a long-lived production system:

```text
pastoral_assignments
- id
- person_id
- leader_id          nullable, only for a Network root
- root_network       nullable; non-null on exactly the rows whose leader_id is
                     null, carrying that Network's one root seat (Network roots)
- started_at
- ended_at           nullable
```

This allows a person to move to another leader without destroying history.

An assignment is active when `ended_at` is null. That is the single definition. Do not add a separate `status` column beside it: two independent representations of the same fact drift apart, a row ends up with `ended_at` null and a status saying otherwise, and the uniqueness constraint in Changing a person's pastoral leader guards only one of them. If a status value is ever needed for another purpose, derive it — never store it as a second source of truth.

`leader_id` is nullable because Network root leaders have no leader above them (below).

### Direct leaders vs descendants

Always distinguish:

- Direct Leader: immediate parent in pastoral tree
- Direct Leaders: immediate children who qualify as leaders (Section 11, What "qualifies as a leader" means)
- Descendants / subtree: all people recursively below a leader

For "completed 12 leaders", count direct leaders only, not all descendants.

### Changing a person's pastoral leader

Reassigning a person to a different pastoral leader is an explicit, authorized, audited operation. It is never a side effect of another action (Section 3, Section 8).

Who may perform it:

- Admin, per explicit administrative permission (Section 7).
- A Network Admin, within their own Network, between branches or inside one (Section 7, decision 0469).
- A Leader account ticked *Moves people* (Section 7), acting within their own authorized pastoral subtree (ruling of 2026-10-16, decision 0356). The tick is meant for the Primaries and given by the administrator; a leader without it moves nobody and requests nothing, and the person's page says *Moves to another leader are made by your Primary.* where *Move to another leader* stood. A move between two branches is made by the Admin or that Network's Network Admin, once the two Primaries agree, or by a Senior Pastor directly.
- Senior Pastors (Bishop Oriel Ballano, Pastora Geraldine Ballano), across both Men's and Women's Networks, under their built-in Whole Church scope (Section 7).

The capability is `people.manage_pastoral_assignment` (Section 7).

The following invariants are non-negotiable. Enforce them server-side in the domain/application layer, with database constraints as a backstop. UI filtering is never sufficient (Section 1, Principle 4).

**1. Both endpoints must be within the actor's authorized scope.**

A reassignment has a source (the person's current leader) and a destination (the new leader). The actor must be authorized for both. Validating only one side is a security defect:

- validating only the source lets an actor move people out of their authorized scope and lose them
- validating only the destination lets an actor pull people in from a branch they do not oversee

Admin and Senior Pastors satisfy this at their scope. A Leader ticked *Moves people* (decision 0356) and a Network Admin (decision 0469) do not, and must be checked on both sides of every reassignment.

**2. No cycles.**

A person may never be assigned under one of their own descendants. Assigning Manuel under Mark, where Mark is already below Manuel, creates a cycle and causes recursive subtree queries to fail to terminate.

Reject the operation before writing. Recursive subtree queries must additionally carry their own cycle detection, so that a cycle introduced by any other means — data migration, direct SQL, or defect — surfaces as an error rather than a hang.

**3. At most one active pastoral assignment.**

A person has at most one active pastoral assignment at any moment.

Zero is legitimate in exactly three situations: a Person encoded but not yet assigned, an archived Person whose assignment has ended, and **a Person who administers the system and is not part of the pastoral structure** (Section 6, The first Admin account). Every other Person has exactly one, and a Network root leader is not an exception — their row exists and carries a null `leader_id` (Network roots, above).

The third is different in kind from the first two and is named separately for that reason. Both of those are transient — one is waiting to be assigned, the other used to be — so a Person sitting in either is a Person something will eventually happen to. An administrator who is not discipled by anyone in the church is in the correct and permanent state.

**Nothing stores which of the three a given Person is in; the API derives it from what is stored** (ruling of 2026-09-21). A Person holding no pastoral assignment is *archived* where their lifecycle says so, *outside the pastoral tree* where they hold an `ADMIN`, `NETWORK_ADMIN` or `REGISTRAR` account (decisions 0469 and 0499) and have never held a pastoral assignment, and otherwise has *no pastoral leader yet*. The server answers which, on the pastoral path, and a client never works it out. "Never held" is narrower than holding `ADMIN`, deliberately: a leader who also holds `ADMIN` and whose own assignment ends is waiting for a leader like anyone else, and reads that way. A screen or attention list that surfaces Persons without a pastoral assignment still excludes accounts holding `ADMIN` or `NETWORK_ADMIN`, which is the remedy this section gave before the label existed.

**A person whose pastoral leader holds no open pastoral assignment appears on an attention list, and it is reachable at `GET /api/v1/people/awaiting-reassignment`** (ruling of 2026-09-10). Section 20 requires the list and named its subject by lifecycle — "a person whose pastoral leader is **archived**" — where the condition that produces the gap is the wider one stated here: a leader holding no assignment, by any of the three causes above (archival among them no longer, since decision 0397 refuses archiving somebody who pastors anyone). Keyed on the flag it would surface one cause and miss two, while Section 20's reconstruction fires on all three. **It excludes a person whose leader holds an `ADMIN` account**, which is this section's own remedy one relationship over: there it keeps an administrator off a list of people waiting for a leader, and here it keeps their disciples off a list of leaders needing replacement. The exclusion prejudges nothing — whether such a Person may hold disciples at all is recorded as open, and this list is simply not where that state would be surfaced.

It is guarded by `people.view_subtree` against the actor, with the scope narrowed in the owning module, and it **names no period**: somebody reassigned last week needs no action today, so it asks about now and is an undated viewing read under Section 7. It is ordered by name, is never ranked, and carries no measure of how long a gap has stood (Sections 13, 15 and 17) — a list ordered by staleness is a ranking of neglect whatever it is called. Each entry carries the reassignment that resolves it, which this section governs, for a reader who may make it; a reader who may not sees the entry read-only (decision 0356); appearing on a list confers nothing toward performing it.

A reassignment closes the current assignment and opens the new one within a single transaction. It must never leave two open assignments, and must never leave a person who had a leader without one. Enforce with a uniqueness constraint over the person where `ended_at` is null — the constraint permits zero rows and forbids two.

Every effective-dated table carries the same shape of constraint, and each is required rather than optional (Database enforcement, below): one open row per person for `person_lifecycle`, `network_assignments` and `cell_memberships`; one open row per Cell for `cell_categories` and `cell_schedules`; one open row per Cell for `cell_leaderships`, since a Cell has one leader at a time — that index carries *at most one*, and Section 11 adds a deferred constraint trigger for *at least one* on an `ACTIVE` Cell, which is a constraint on an absent row and so is not expressible as an index; one `PENDING` `NEW_CELL` row per prospective leader and one `PENDING` `HANDOVER` row per Cell for `cell_leadership_requests`, which are two rules rather than one and are argued separately in Section 10; and one active row per account per role for `account_roles`. `account_roles` carries further uniqueness constraints of its own, all named in Section 7 rather than here because each states a rule about authority rather than about effective dating: one occupant per Senior Pastor slot, at most one of `SENIOR_PASTOR` and `ADMIN` per account, and `NETWORK_ADMIN` and `REGISTRAR` each held alone (Sections 7 and 29). `capability_grants` is deliberately exempt: an account may hold the same capability at more than one scope, and the widest applicable grant governs.

Two concurrently open assignments would place one person in two branches at once and double-count them in every subtree total, violating the unique-people rule in Section 20.

**4. No self-assignment and no upline re-parenting.**

A leader may never change their own pastoral assignment, nor the assignment of anyone upline of them. Only Admin or a Senior Pastor may do so.

Without this, a leader can detach themselves from their own leader or re-attach themselves higher in the tree — privilege escalation through the org chart, since authorized scope is derived from tree position.

**5. The resulting edge must not cross Networks.**

The new leader and the person must belong to the same Network. Because Senior Pastors may act in either Network, this check — not the structure of the tree — is now the only thing preventing a cross-Network edge, and must be a hard server-side invariant on every write.

Reassignment never changes a person's Network. If a person genuinely belongs in the other Network, that is a separate, explicit, audited Network change (Section 4) and must be performed first. The system must reject the reassignment rather than silently flipping the person's Network to make the edge legal.

**Subtree movement.**

When a leader is reassigned, their entire subtree moves with them. Only the reassigned person's own assignment row changes; their descendants' assignments are untouched and continue to resolve through the tree.

Never rewrite or denormalize descendant assignments to reflect a leader's move. Doing so destroys assignment history (Section 1, Principle 12), and a partial rewrite silently detaches a branch — the descendants disappear from the moved leader's totals while appearing under no one.

Moving a leader without their disciples is not a reassignment of that leader. It requires separately reassigning each affected disciple, each subject to every invariant above.

**Effective dating.**

A reassignment takes effect at the time it is recorded. Backdating `started_at` to an earlier date silently rewrites which leader a person belonged to during a past period, changing totals for periods that have already been reported — directly violating the reproducibility guarantee in Section 3.

Backdating is therefore a separate capability, `records.backdate_effective_date` (Section 7), held by Admin only. It requires an explicit reason, is audit logged with both the recorded date and the effective date (Section 21), and must invalidate that period's stored figures so they are recomputed rather than served (Section 20).

**A backdated reassignment carries two bounds of its own**, computed by the same code as Section 4's floor and deliberately not identical to it. It shares Section 4's first term exactly. Its second term differs in both directions — it reaches only the rows on which this person is the subordinate, and unlike Section 4's it does not require the row to carry a leader. And Section 4's separate bound on the Network row does not apply at all, because a reassignment does not write one.

- **Strictly later than the latest of** the `started_at` of the person's current assignment and the `ended_at` of every already-closed assignment on which **this person is the subordinate**. Computed by the same code as Section 4's floor, with the second term deliberately different — see below.

  The first term: at that instant exactly the reassignment closes the current row at its own start, and a zero-length row is inert (History is never deleted, below) — so the leader the person actually had for that whole period disappears from every as-of query and from every report that resolves through it, with nothing raised. Below it, the row cannot be closed at all. Neither is a correction; both are erasure.

  The second term matters for a Person with **no** open assignment, whom the first does not bound at all. The one-active constraint is partial over `ended_at IS NULL`, so an effective date inside an already-closed period is permitted by the schema and leaves two rows valid at one instant — and "who was this person's leader on date D" then has two answers, which Section 20's reproducibility and Section 9's responsible leader both depend on not happening.

  It also reaches a closed row that carried **no** leader — a period during which the person was a Network root. Section 4's term excludes those, because a row with no leader is not an edge and cannot be stranded; this one includes them, because what it prevents is two rows valid at one instant and a former root period overlaps exactly as any other does.

  **It reaches only the rows on which this person is the subordinate, and Section 4's reaches both directions.** The difference is not an inconsistency: the two rules guard different triggers. A Network change is validated against every edge touching the person in either direction, so a correction can strand either and the limit covers both. A reassignment writes one person's own row and is validated against that row alone, so a former disciple's closed edge can neither be stranded by it nor overlap it. Borrowing the wider term would refuse a legitimate Admin correction for every leader who has ever had a disciple moved — which Section 4 makes the *ordinary* precondition of a Network correction — for no invariant's sake.
- **The resulting edge is validated as of the effective date, not as of now.** The same-Network trigger compares `network_as_of` on both ends at the assignment's `started_at`, so a reassignment backdated into a period when either person belonged to a different Network is rejected at commit. Validating against today's Networks would let the system answer that the edge is legal and then fail on it. Where either Network is unknown at that instant — the system is authoritative only from each person's encoding date forward (Section 4) — the reassignment is refused rather than attempted.

The refusal names the earliest date the reassignment can legally take, and where the bound falls on the current day it names none and says the reassignment can only take effect now, exactly as Section 4 does. It answers `INVARIANT_VIOLATION`: it is a rule about what can be recorded, not about the actor's authority.

**One branch of it does not, and it is the same branch Section 4 qualifies.** This floor refuses a date at or before the bound, so an *undated* reassignment whose instant ties with a record already written for that person is refused — by a collision rather than by a decision, and the identical submission succeeds a moment later. That branch answers `RESOURCE_BUSY` (Section 22), because a 409 would be stored against the idempotency key and replayed for the whole retention while its own advice was to retry. Every dated refusal remains `INVARIANT_VIOLATION`.

**A reassignment naming the leader the person already has is refused**, as `VALIDATION_FAILED`, for the reason Section 4 gives for refusing a sex correction that changes nothing: the operation is audited, and a transfer whose previous and new leader are the same misleads whoever reads the log. It would also place a boundary in the assignment history where nothing happened, so a report asking how long the person has been under that leader answers wrongly ever after. A client that lost the response retries with the same `Idempotency-Key`, which is what that header is for.

The reason `records.backdate_effective_date` requires is required by the operation whenever an effective date is given, and is not required otherwise. An ordinary reassignment is audit logged without one, because it records a decision taken today and the audit entry already carries who made it.

The same rule governs every other effective-dated relationship: Network assignment (Section 4), Cell membership (Section 10), and Cell leadership (Section 11). Ordinary users record changes as of now. Only Admin may set an effective date in the past, and only with a reason.

**History is never deleted.**

A row of an effective-dated table is never removed: `person_lifecycle`, `network_assignments` and `pastoral_assignments` here, and `account_roles` and `capability_grants`, whose revocation history Section 7 calls audit material. A table added later that carries the same shape is covered by the same rule and gets the same trigger in the migration that creates it — the rule is not satisfied by being written here. A row entered in error is corrected by closing it and opening the right one, which is what effective dating is for. This is Principle 12 stated as an operation rather than as an aspiration, and it is enforced by the database.

**A row entered in error is closed at zero length.** Correcting one means closing it and opening the right one, and the correction is not a change of fact at a later date — it is the assertion that the closed row was never true. Its `ended_at` therefore equals its `started_at`, and every effective-dated table permits that:

```sql
CHECK (ended_at IS NULL OR ended_at >= started_at)
```

The strict `>` this replaced made the prescribed correction impossible to perform honestly. Closing the row a microsecond later is the only thing it allowed, and that records a non-zero period during which a fact that was never true was in force — small enough to look harmless and permanent enough to be read back later as history.

A zero-length row is inert by construction rather than by convention, which is what makes this safe:

- **It resolves to nothing as of any instant.** An as-of lookup asks for `started_at <= t` and `ended_at > t`, and at `t` equal to the shared timestamp the second test fails, while above it the first does. There is no `t` at which the row is the answer.
- **It occupies no open-row constraint.** Every uniqueness constraint in this section is partial over `ended_at IS NULL`, and a zero-length row has `ended_at` set. Closing one in error therefore never blocks opening the correct row in its place.
- **It is invisible to an as-of comparison, which is what the same-Network checks make.** Both compare `network_as_of` at an instant, and by the point above no instant resolves to a zero-length row.

That last point is narrower than it looks, and the difference matters. A zero-length row is inert as an *answer*; it is not thereby excluded from being *examined*. The same-Network check on a Network change selects edges open at, or beginning after, the effective date, and a zero-length assignment row whose shared timestamp falls after that date **is** one beginning after it. It is selected and compared, at its own timestamp, against the corrected Network — and being closed, it cannot then be reassigned to resolve what it reports.

So a zero-length row on `pastoral_assignments` is not free. It is inert for every query that asks who someone's leader was, and it still participates in the check that guards Network changes. Writing one is a correction of a row entered in error, never a way to record that an edge briefly existed, and the backdate floor in Section 4 counts its timestamp exactly as it counts any other.

The cost is that an inert row is also an invisible one, so a defect that closes a live row at its own start date removes it from every query with nothing raised. That is a domain-layer discipline, not a schema one: a zero-length close is written deliberately, by a correction path that says it is correcting, and never as the ordinary way to end a relationship.

`refresh_tokens` and `account_tokens` are deliberately not named, and are the one exception. They carry operational state rather than history, and they may be pruned under the retention rule in Section 6 — which is a floor rather than a licence, because deleting the wrong row destroys a security signal rather than a historical fact.

The reason is narrower than "history is valuable". Every same-Network check in this section fires on insert and update, so a `DELETE` is the one write that passes none of them: removing a person's current Network row makes their Network resolve to an older one, or to none, and every open pastoral edge beneath them becomes cross-Network with nothing raised and nothing to revisit it. The first data-fix script written straight against the database is exactly where that arrives.

**Database enforcement.**

Service-layer checks are not sufficient on their own. The first data-fix script written directly against the database bypasses every one of them. Each invariant that can be expressed as a constraint must also exist as a constraint.

No deletion — a trigger on every table holding history, refusing unconditionally:

```sql
CREATE TRIGGER pastoral_assignments_no_delete
  BEFORE DELETE ON pastoral_assignments
  FOR EACH ROW EXECUTE FUNCTION refuse_delete_of_history();
```

`TRUNCATE` fires no row trigger, so it bypasses this rule exactly as a `DELETE` would. It is left available because it is how a test suite resets between cases, and **the protection is meant to be the privilege, not the trigger**: Section 24 requires least-privilege database credentials, and an application role without `TRUNCATE` on these tables is what makes the exemption safe.

**In production the API refuses to start on a login that can `TRUNCATE` a table** (Section 24, decision 0453), and `api/scripts/restricted-login.sql` sets up the login it starts on. A development machine and the test suite are not held to it: they connect as the tables' owner, which is what lets the suite empty them between cases.

One active assignment — a partial unique index over the person, where the assignment is open:

```sql
CREATE UNIQUE INDEX pastoral_assignments_one_active
  ON pastoral_assignments (person_id)
  WHERE ended_at IS NULL;
```

One root per Network — a partial unique index over the root seat, which permits zero and forbids two (Network roots):

```sql
ALTER TABLE pastoral_assignments
  ADD CONSTRAINT pastoral_assignments_root_network_iff_root
  CHECK ((leader_id IS NULL) = (root_network IS NOT NULL));

CREATE UNIQUE INDEX pastoral_assignments_one_root_per_network
  ON pastoral_assignments (root_network)
  WHERE ended_at IS NULL AND root_network IS NOT NULL;
```

The seat must also be honest, which the index cannot check because it cannot read `network_assignments`. Two constraint triggers cover the two directions: one on `pastoral_assignments` compares `root_network` against the person's own Network as of the row's `started_at`, so a root cannot take the other Network's seat and leave their own free; one on `network_assignments` refuses a Network change while the person holds an open root row, so the person's Network cannot move out from under a seat already written.

No self-assignment — a check constraint covers the degenerate case; the wider rule against re-parenting an upline stays in the domain layer:

```sql
ALTER TABLE pastoral_assignments
  ADD CONSTRAINT pastoral_assignments_no_self
  CHECK (person_id <> leader_id);
```

Same-Network edge — because Network is effective-dated on the Person rather than stored on the assignment row, this cannot be a simple check constraint. Enforce it with a constraint trigger on insert and update of `pastoral_assignments`, and re-validate it on every Network change (Section 4).

The trigger must be **`DEFERRABLE INITIALLY DEFERRED`**. Section 4 requires a Network change and its accompanying reassignment to happen in one atomic operation, because either alone leaves the tree invalid. A trigger firing per statement sees that intermediate state and rejects whichever runs first, making the mandated operation unperformable. Deferred to commit, it sees only the final state.

The two firing paths need **different** comparison dates, and one rule cannot serve both.

**On a write to `pastoral_assignments`**, compare the Networks in force as of the assignment's `started_at`. An edge must have been legal when it was created, and where Admin backdates one under `records.backdate_effective_date` that differs from today — validating against now would reject a correction that was true at the time.

**On a Network change**, compare against every assignment **touching the person in either direction** — those where they are the subordinate *and* those where they are the leader — that is **open at the change's effective date or begins after it**, each one as of the later of the two dates — the moment from which the corrected Network governs that edge. Using the assignment's `started_at` here makes the check a no-op: a person assigned in January under a same-Network leader, whose Network is corrected in August, is compared against January's Networks, which matched, so the change commits and leaves them under a leader in their former Network — exactly what Section 4 requires the system to reject.

"Or begins after it" is not a refinement, it closes a hole. `records.backdate_effective_date` allows Admin to set the effective date in the past, so an assignment can begin *after* the date a Network correction takes effect and therefore not be open at it. A correction backdated to April, with an assignment opened in June that was legal when it was made, would commit while leaving a permanent cross-Network edge — and nothing revisits it, because no row of `pastoral_assignments` is written and the other trigger never fires. Section 4's guarantee is absolute, so this check has to reach forward from the effective date rather than stopping at it.

**"In either direction" is not decoration either.** A person's Network governs every edge they sit on, and they sit on two kinds: the one above them and one for each disciple below. Checking only the first leaves a leader's whole downline cross-Network the moment their own Network is corrected — the same permanent, unrevisited breach the paragraph above describes, differing only in which end of the edge moved. It is also what bounds how far a correction may be backdated (Section 4): the floor is computed over edges in both directions precisely because this check considers both.

A root leader has a null `leader_id` (Network roots, above) and the trigger passes such a row without comparison — there is no leader to compare against.

**Serializing a Network change against a concurrent edge write — an advisory lock on the person, taken in ascending lock key.**

The same-Network triggers are `DEFERRABLE INITIALLY DEFERRED`, so each sees only what its own transaction can see at commit. That leaves a window neither closes: a transaction opening an edge under a person, with a `started_at` just before a Network change's effective instant and committing just after it, is invisible to the change's comparison, while its own trigger compares at its `started_at`, where that person's Network was still the old one. The edge is then permanently cross-Network and nothing revisits it — which contradicts this section's own requirement that the rule hold on every write.

Every path that opens a pastoral edge takes a transaction-scoped advisory lock on the **leader** it is attaching to, and every path that changes a Network takes one on the person being changed, before reading anything it will rely on. Opening a Network root row takes one on the **person**, since it has no leader and the fact it depends on is the person own Network: the row is refused unless its seat agrees with the Network in force at its start, which is exactly what a concurrent Network change would move. A caller needing more than one takes them in ascending **lock key**, so that two operations moving people under each other cannot deadlock.

Ordered by the key rather than by the person id, because the key is what is actually taken: two ids that collided on one key could otherwise be acquired in opposite orders by two callers, which is a real cycle rather than the mere over-serialization a collision is otherwise. The key is computed from the identity and not from its spelling — a UUID is compared case-insensitively everywhere else in the system, so a key derived from the raw text would let the same person named in two cases take two locks that serialize against nothing.

An advisory lock rather than a row lock on `persons`: the two paths belong to different modules and `persons` belongs to neither of them alone (Section 2), so a row lock would mean reading a table to coordinate rather than to read data. This is coordination, and it is transaction-scoped, so no path can leak it by failing.

**An operation that writes a row which must not precede a row a concurrent writer may have committed reads its effective instant after the lock, not before it.** Stamping first and locking second carries an instant from before the wait, so the winner commits a row whose `started_at` is later — and the loser, comparing its own stamp against a floor computed from that row, is refused as too early. Section 22 stores that refusal against the idempotency key and replays it for the whole retention, so a request that was legal when it arrived is refused permanently for having waited.

It is stated here because deriving it has not been enough: it was worked out once, written into one operation's comment, and the operation beside it kept the defect for six days with the whole suite green.

The rule is about *when* the instant is read and not about which clock reads it — `clock_timestamp()` after the lock satisfies it as `new Date()` after the lock does.

**What decides whether an operation is reached is the row it writes, not whether it computes a floor**, and a narrower version of this rule said the latter. A backdate floor is one way to meet the harm and not the only one: a Cell membership move supersedes the row a concurrent writer may just have opened, so a stamp from before the wait closes that row at an instant before it began and `cell_memberships_period_ordered` refuses it — no floor anywhere in the operation, and the same defect. Section 10's membership rules are reached by this and were reached by it before it was written here.

The tree import is outside it, and deliberately: it stamps one instant before its transaction so that every row of the tree shares an effective date (Section 2), and it supersedes nothing — it creates fresh rows and refuses where an open assignment already exists.

**The wait is bounded, and the bound is a requirement rather than a tuning choice.** An advisory lock waits indefinitely and the connection pool is bounded (Section 24), so an unbounded wait lets one client left idle in a transaction consume every connection — and the liveness probe shares that pool, so a healthy process is then read as dead and restarted, losing the transactions that were making progress. A request that cannot take the lock within a few seconds gives up and answers `RESOURCE_BUSY` (Section 22).

**The bound covers the whole transaction, not only the advisory acquisition.** It is set when the advisory locks are taken, and stays in force for the row locks the caller's own writes take afterwards — including the idempotency key's. That is deliberate: those waits are unbounded otherwise, and an unbounded wait anywhere inside a transaction holding a pooled connection is the same hazard. **The bound is set only where an advisory lock is taken, which leaves a hole an operation must close itself.** A caller with nobody to lock takes no advisory lock, so nothing sets the bound, and the row locks it takes afterwards are unbounded. That case is real rather than theoretical — a Cell closure with no members to disperse is exactly it — so an operation that takes row locks sets the bound itself where its person list can be empty.

It follows that an elapsed wait must answer `RESOURCE_BUSY` **wherever it is raised**, including at a call site that knows nothing about locks; classified as an unexpected failure it would be a 500 for ordinary contention.

**The last-name lock an add takes (Section 3, decision 0401) comes before every other lock**, the person locks included: it is the first lock the add's transaction takes, and only that add takes it, so no operation holds a person lock or a row lock and then waits on it. Its key is prefixed apart from the person keys and is never sorted among them.

**The initial-encoding setting's row is read under a shared lock by every operation the phase permits, and taken exclusively by the close alone** (ruling of 2026-11-02, decision 0425), so a direct Cell creation or a tree import reading while a close is in flight waits for it and then reads it closed. The close holds that row and its own idempotency key and nothing else, and no reader takes either of those in the other order, so the two only ever wait, never cycle. Both waits are bounded, as Section 24 requires of any row lock taken outside an advisory lock.

**Advisory locks first, then row locks: every person the operation will write a relationship row for, then every `cells` row it will touch.** An operation needing both classes takes them in that order, never the reverse. The version the in-memory tree is checked against (Section 24) is moved by a deferred trigger, so its row lock comes after every lock the writer?s own statements take.

The order is not a preference. A Cell membership write takes an advisory lock on the person and then, at commit, a row lock on the Cell, because the deferred trigger checking that Cell's state reads it `FOR SHARE` — so the pair was already fixed by an existing writer before any rule was written about it, and an operation taking Cell rows first and reaching back for a person runs the two in the opposite order. That is a genuine cycle rather than a wait, and the database answers it by choosing a victim.

**The row locks are taken up front, in one order over the whole set, and each row exactly once at the strongest lock that operation will need for it.** Ascending canonical identifier is the order, for the reason the advisory keys are ordered by their key: a `uuid` comparison is case-insensitive, so two callers naming one Cell in different cases lock the same row and would otherwise sort it to different positions.

**"Once, at the final strength" is the clause that is easy to lose**, and losing it costs the whole rule. Both parties taking every row shared and then upgrading their own to exclusive deadlock exactly as if nothing had been sorted, because the upgrade is not itself sorted. So an operation that will write a `cells` row takes it at the strength its own `UPDATE` takes — `FOR NO KEY UPDATE`, since the closure columns are not key columns — rather than reading it shared first. It follows that a row named twice in one operation, once for each role, is folded to the stronger of the two before anything is issued.

An operation takes the weakest strength that does the job for each row, which is not the same as the weakest strength overall. A Cell whose state the operation merely depends upon is taken `FOR SHARE`: that conflicts with the write locks a closure takes and not with itself, so two operations depending on one Cell, and an ordinary membership write into it, proceed together. `FOR UPDATE` there would additionally conflict with the `FOR KEY SHARE` that a `cell_memberships` insert takes through its foreign key, so it would block every concurrent add into every Cell involved — a cost with nothing to buy it.

**An operation that must lock people cannot read the list it locks by.** Deciding whom to lock from a read taken before the locks reads something another transaction can invalidate, and that is what defeated three attempts to write this rule before it was measured. The resolution is that the request carries the list: Section 10 already requires an explicit decision about every member of a closing Cell, so the people are an input rather than a lookup. What the operation then owes, after its locks, is a check that the list it was given is the actual current one, refusing where it is not — which is the version check Section 14 requires, reached through a membership list rather than through a record's version.

**This was settled by execution and not by argument, and the manner of settling is part of the rule.** Three orderings were written in prose and each was refuted, the last by reproducing a deadlock; each read as sound. Two properties defeat reasoning about it on paper — a deferred constraint trigger takes row locks at commit in the order rows were written, which no rule reaches after the fact, and the list problem above. So an operation needing both classes demonstrates its ordering, its lock strengths and what bounds each wait against concurrent writers, and every clause above is held by a case that fails without it. A clause with nothing that can fail on it is how the third attempt looked right.

**A deadlock ends a wait too, and answers the same way.** Where the database detects a cycle and chooses a transaction as its victim, that transaction answers `RESOURCE_BUSY` exactly as an elapsed wait does. The two differ in cause and not in what the caller should do: nothing was recorded, the retry is very likely to succeed, and a 503 releases the idempotency key while a 500 would report a defect the caller cannot act on. Ordering is what prevents a deadlock and this is what happens when prevention has not reached a pair of locks — so a victim is still worth surfacing in a log, which is where the distinction belongs rather than in the response.

**That answer is a 5xx deliberately.** Section 22 stores a 4xx against the idempotency key and releases the key on a 5xx, because the first is a decision the rules reached and the second carries none. Contention reached no decision, so storing it would answer every later retry of that key with the same transient failure for the whole retention period — the dead end the release rule exists to prevent. Falling on the 5xx side of that split makes the correct behaviour structural rather than a special case in the interceptor that each new code has to remember. *The interceptor has one such case, `RATE_LIMITED` (Section 22, decision 0448); a new transient condition still belongs on the 5xx side and does not join it.*

No cycles — a cycle spans many rows and cannot be expressed as a row-level constraint. Reject it in the domain layer before writing, and make every recursive subtree query cycle-safe so that a cycle introduced by any other means surfaces as an error rather than an unbounded query:

```sql
WITH RECURSIVE subtree AS (
  ...
)
CYCLE person_id SET is_cycle USING path
```

**PostgreSQL 16 is the minimum version.** The `CYCLE` clause requires 14 or later, and pinning the version here means the visited-path fallback is never written in SQL. The in-memory copy of the current tree (Section 24) walks with a visited set of its own, tested against these walks.

Any query that walks the pastoral tree must carry cycle detection. A subtree query without it is a defect, not a performance preference.

**Lifecycle state.**

An archived Person (Section 3) must not be reassigned. Restore them to `CURRENT` first — an explicit, authorized decision — and then reassign. Keeping the two operations separately authorized and separately audited prevents an archived record from re-entering a leader's current totals through a side door.

A Person absorbed into another by Merge (Section 3) must never be reassigned. The surviving Person is the only valid target.

**An archived Person may not be given a new disciple either.** They may not be reassigned, and they may not be the *destination* of someone else's assignment: a live pastoral edge under a Person who is not `CURRENT` corrupts every subtree total that walks through them, which is the same corruption Section 3 refuses when archiving a Person who leads a Cell. Restore them first — an explicit, separately authorized decision — or choose another leader. The refusal answers `INVARIANT_VIOLATION`: it is a rule about what may be recorded, whoever submits it.

Every reassignment is audit logged as a pastoral leader transfer with actor, target, previous leader, new leader, and timestamp (Section 21), and must be explainable in Network Summary as a pastoral transfer (Section 16).

---

## 6. Authentication and Accounts

Person records and login accounts are separate.

Ordinary members/attendees do not automatically require accounts.

### Normal qualification for a Leader account

A person normally becomes eligible/required for a Leader account when formally designated as a Cell Leader.

Exceptions with explicit system access:

- Senior Pastor
- Administrator
- Network Admin (Section 7, decision 0469)
- Registrar (Section 29, decision 0499)

### Account fields

- person_id
- email — required for accounts and unique after normalization
- username — optional, unique, lowercase (decision 0337)
- password_hash
- account status — exactly:
  - `PENDING_ACTIVATION` — created, activation email sent, no password set
  - `ACTIVE`
  - `DISABLED`
- last_login_at
- created_at / updated_at

### Session and token storage

```text
refresh_tokens
- id
- account_id
- token_hash         the token itself is never stored
- device_label       nullable, for the user's own sign-out list
- replaced_by_id     nullable, the token issued when this one was rotated
- issued_at          stamped by the API process, never by the database
- expires_at
- last_used_at       nullable
- revoked_at         nullable
- idle_expires_at    nullable, a browser session's idle deadline (decision 0435)
- session_ends_at    nullable, when the session stops being renewable (decision 0450)
```

An access token lives **15 minutes**. A refresh token lives until its session ends (below), at most 30 days from issue, and is rotated on use: the old row is revoked and a new one issued, so a refresh token replayed after use is a reuse signal and revokes the whole account chain.

**A session ends thirty days after its sign-in, and seven for an account holding `ADMIN`, `NETWORK_ADMIN`, `SENIOR_PASTOR` or `REGISTRAR`, however often it is used** (ruling of 2026-11-06, decision 0450; `REGISTRAR` by decision 0499). Before it, each rotation moved the thirty days forward, so a session in the installed app, which has no idle limit, never ended. Each refresh token carries `session_ends_at`, set at sign-in from the account's roles and carried unchanged to every replacement, and its `expires_at` never passes it, which a `CHECK` constraint holds. A renewal past it is refused `UNAUTHENTICATED` with `details: { reason: 'SESSION_AGE', days }`, after the checks that refuse a revoked or disabled session, and is no reuse signal, a retry of a renewal whose answer was lost (decision 0128) included. The tab that tried to renew opens the sign-in page saying "It has been 30 days since you signed in on this device. Sign in again to continue, to keep members' details safe." (7 for those accounts). A password change keeps the session it was made on with its end unchanged (decision 0351), and signing in again starts a new session. A session signed in before the ruling was given an end counted from the day its migration ran, not from a sign-in no row records, so nothing is backdated.

**A session begun in a browser signs out after thirty minutes without activity; one begun in the app installed on a phone or tablet's home screen has no idle limit** (ruling of 2026-11-04, decision 0435), and ends with its session (decision 0450). An app installed on a computer signs out as a browser does. Activity is a click, tap, key, scroll or pointer movement in any DREAMS tab of the browser, every tab being one session; at twenty-eight minutes a box asks whether somebody is still there, with *Stay signed in* and *Sign out now*, and at thirty the session is signed out as *Sign out* signs it out, the sign-in page saying why. The client tells the server at sign-in which the session begins in (`session_kind`, `BROWSER` by default, or `INSTALLED`), and the server holds a deadline of its own for a session that says it began in a browser: its refresh token carries `idle_expires_at`, thirty-five minutes after issue and renewed with each rotation, and a refresh past it is refused as an expired one is and is no reuse signal. The client renews on any activity two minutes or more after its last renewal, and an idle tab renews nothing, so while renewals succeed the server's deadline falls at least thirty-three minutes after the last activity, after the client's warning and sign-out. The kind is what the client says, so the deadline guards a session left behind, not one whose client says `INSTALLED`. A session signed in before this carries no server deadline until it signs in again, though a browser still signs it out when idle, and an idle sign-out deletes unsaved attendance marks as any sign-out does (decision 0345).

`replaced_by_id` is what makes that signal readable, and it is set by rotation and by nothing else. It governs what happens when a revoked token is *presented*: one carrying a replacement was rotated, so presenting it again is a reuse signal; one without was revoked by a sign-out or by an account-wide revocation, and is simply refused. Without the column those cases are indistinguishable, and an ordinary sign-out looks exactly like a stolen token.

It is not a classification of every revoked row. Account-wide revocation leaves the same shape as a sign-out, deliberately: nothing needs to escalate a token whose account has already been revoked.

**Three rules make immediate revocation hold, and each is easy to lose.**

`issued_at` is **stamped by the API process**, not by a database default. It is compared against `sessions_revoked_at` and against an access token's issued-at, both of which the API stamps, and the database's clock is a different one. A token sitting on the wrong side of that comparison is a session that outlives its revocation, or a sign-in refused for no reason.

**Rotation is ordered against revocation in the database, not in the application.** A rotation takes the account row under a lock before it claims a token, and re-reads the marker there. Checking the marker before opening the transaction is not enough: that read sees committed state, so a revocation that has stamped its marker and not yet committed reads as absent, and a token can be rotated in that window into a replacement the revocation never sees.

Revocation takes the same row, in the same order, first. Two paths taking one pair of locks in opposite orders deadlock, and the loser is normally the revocation — which would mean the one operation that must not fail silently failing silently.

**The marker is the boundary.** A refresh token whose `issued_at` is at or before `sessions_revoked_at` is dead, whatever its own row says; one issued after it is a new session and is untouched. Everything below follows from that one comparison — `issued_at` against the marker, never the order in which rows happened to commit.

The marker is stamped **last**, after the tokens are revoked. That is what catches a row the revoking statement missed: the statement takes its snapshot before the marker is read, so a row it could not see but which was issued before that read still sorts on the dead side of the comparison. A row issued after the marker is read escapes both, and is meant to.

A sign-in can land inside a revocation's transaction. Issuing a refresh token takes no lock on the account, so the revocation does not exclude the insert itself — though in practice a sign-in usually waits a statement earlier, when it stamps `last_login_at` on the account row, which the revocation does hold. What remains is a sign-in that passed that point before the revocation began: it is refused if its `issued_at` precedes the marker read, and survives if it follows it.

That is the intended answer rather than an accident of lock modes. Revocation ends the sessions that existed when it ran; it was never a bar on signing in again, and somebody holding the password signs in a moment later in any case. Closing the window would buy nothing that an attacker cannot simply wait out.

**Simultaneous presentation is not reuse.** Where two requests present the same live refresh token at the same instant, one wins the rotation and the other is refused — and that is all. The winner's session is untouched and no account-wide revocation follows.

Reuse is a presentation of a token **after** it has been used, which is the case above: the token already reads as revoked, and it carries a replacement. Two requests arriving together is what an ordinary mobile client does when two calls hit 401 at once, and treating it as theft would sign a leader out of every device for behaving normally — on clients that cannot be force-updated (Section 2).

The cost is accepted deliberately and stated so it is not mistaken for an oversight: an attacker racing a stolen token within the same instant is not detected at that moment. They are detected on the next presentation, because the token they hold is by then revoked and replaced.

**A re-presentation whose replacement was never used is a retry, not reuse.** Where a rotated token is presented again, and the replacement it points at has never been used — neither signed out nor itself rotated — and the rotation happened within a short window, the chain is advanced from that replacement and the account is not revoked. Outside the window, or where the replacement has been used, the presentation is reuse and Section 6's revocation stands.

This exists because a client cannot always know whether its own request succeeded. A refresh whose response is lost in transit leaves the client holding a token the server has already spent, and the browser reports that identically to a request that never arrived at all. Without this rule the client's only options are to discard a credential that may still be live, or to present it again and be treated as a thief — and the second signs a leader out of every device for a dropped connection, which is the same cost the simultaneous-presentation rule above exists to avoid, one step further out.

**The two cases are separable because theft forks the chain and a lost response does not.** An attacker presents the old token while the real client has moved on to the replacement, so two chains advance from one token, and the replacement is used. A client that never received the replacement cannot ever have used it. So "replacement never used" is the signature of a lost response, and "replacement used" is the signature of a copy in circulation. This is a statement about what the rows show, not about intent.

**The window is what keeps the allowance from weakening the signal.** A retry follows its failed request by seconds. With no bound, a token stolen from a device long afterwards — whose owner never returned, so the replacement sits unused — would find that replacement waiting and be served. The window is measured from the rotation, and is sixty seconds. A client may rely on that figure (decision 0344).

Two consequences are accepted rather than glossed. An attacker who steals a token and presents it *before* the real client retries is served, and is then detected one step later, when the client's own retry finds the chain advanced — the same shape as the simultaneous case above. And nothing is served twice: the retry advances the chain and revokes what it advanced from, so only one party ever holds the newest token.

**Retention: a token row outlives what can still be presented.** `refresh_tokens` and `account_tokens` are the one exception to the no-deletion rule (Section 5), because they hold operational state rather than history. They may be pruned, and the floor is not their expiry.

A row may be deleted only once its `expires_at` is **more than 30 days past**. Retention is therefore always longer than the life of the token the row describes.

The floor is set by the reuse signal rather than by the token's validity. A rotated row is what makes a replay readable: it is revoked and carries a `replaced_by_id`, and that pair is the whole difference between a stolen token and a token this system never issued. Prune the row and a presented copy resolves to nothing, so it is refused as unknown and **no account-wide revocation fires** — the theft is not merely undetected, it is indistinguishable from a typo. Any retention rule that reaches a row a client could still present has removed a security control, not a dead record.

Thirty days beyond expiry is chosen because that is the window in which revoking still helps. A live theft is a presentation inside the stolen token's own life, at most 30 days, and that is the case the signal exists to catch. Past it the token is refused on its own expiry whatever the row says, and the attacker's danger is the live descendant token further down the chain, which no retention policy reaches in either direction.

Two consequences are accepted rather than glossed:

- **A long-expired stolen token no longer raises the alarm.** Today a replay is checked for reuse before it is checked for expiry, so an expired rotated token still revokes the account. After pruning it will not. That is a deliberate narrowing, and the check order is left as it is so the signal holds for every row still retained.
- **Rows are deleted oldest first.** `replaced_by_id` references `refresh_tokens` with no cascade, so a row is still referenced by the one it replaced until that one goes. Deleting forward along the chain satisfies the constraint; deleting an arbitrary row does not, and a prune that fails halfway is worse than one that never ran.

`account_tokens` follows the same rule and the same reasoning, on a much shorter clock: a reset token lives 30 minutes (Password reset security, below), and a redeemed or expired row is retained the same 30 days past `expires_at` so that a replay is refused as used rather than as unknown.

Nothing in this specification requires a retention job to exist. It permits one, and fixes what it may not touch if it is written.

**Immediate revocation and a stateless API are in tension, and the resolution is explicit.** A bearer token verified by signature alone cannot be revoked before it expires, so Section 6's requirement that revocation take effect immediately, on all devices, is not satisfiable by a short lifetime alone.

Every request therefore checks the account's `sessions_revoked_at` (above) against the access token's issued-at, and rejects a token issued at or before it — a single lookup keyed by account, cacheable, invalidated on revoke.

That comparison is inclusive as the refresh-token one is, but it is **not the same boundary, and it is coarser**. A JWT's `iat` carries whole seconds, so an access token minted in the same second as a revocation cannot be ordered against it, and is refused. It errs towards ending a session the holder can restart by signing in, rather than towards honouring one an administrator has just revoked. The consequence is bounded and accepted: a sign-in that lands **after** the marker but within the same second as it holds a refresh token that is valid — the session lives, by the rule above — and an access token refused until that second has elapsed. A sign-in falling at or before the marker has no divergence to describe, because both its tokens are correctly dead. A per-token `revoked_at` cannot answer this, because an access token has no row. The API remains stateless in the sense Section 2 requires: it holds no server-side session, no per-request state, and any instance can serve any request. What it does not do is trust a signature unconditionally.

A 15-minute access token is short enough that this check can be cached briefly without making "immediately" a lie, and long enough that the refresh path is not on every request.

```text
accounts
- id
- person_id
- email               unique after normalization
- username            nullable, unique, lowercase letters and numbers (decision 0337)
- password_hash       nullable until activated
- status              PENDING_ACTIVATION | ACTIVE | DISABLED
- sessions_revoked_at nullable, the account-wide revocation marker
- last_login_at       nullable
- created_at
- updated_at
```

One Person has at most one Account, whatever number of Cells they lead (above). Roles and capability grants are not columns here; they are held separately (Section 7, How grants are held).

### Authentication V1

Include:

- Login with email or username + password
- Logout
- Forgot Password
- Password Reset via email
- Account Activation / Set Password via email
- Change Password
- Secure token handling
- A second sign-in step for `ADMIN`, `NETWORK_ADMIN`, `SENIOR_PASTOR` and `REGISTRAR` accounts (below)
- A pause after ten wrong passwords (below)

### A pause after ten wrong passwords

**Ten wrong passwords for one email address or username, as typed, within fifteen minutes pause sign-in for it for fifteen minutes, from every device and address** (owner, 2026-11-01, decision 0413). The tenth wrong password, and every attempt while the pause lasts, the correct password included, is answered `RATE_LIMITED` (but for the one browser below) with `details.reason` `SIGN_IN_PAUSED`, `details.paused_until` naming when it opens (Section 22), and the words "Sign-in for this username is paused for 15 minutes after 10 wrong passwords. To get in now, use "I have forgotten my password"." ("this email address" where one was typed). The sign-in screen shows those words; any other limit keeps its own. One answer carries no `paused_until`: an attempt refused because ten are already counted and still being checked, when no pause exists yet to have an end. It is refused all the same, so that no eleventh password is checked while the tenth may yet start one.

**It is kept for the name as typed, whether or not an account holds it**, compared as sign-in compares it: an address normalized, a username lowercase. A name nobody holds is paused exactly as a held one is, with the same words, so a pause says nothing about whether an account exists, and the first nine wrong passwords are answered as before. An address and a username of one account are counted apart, for the same reason. Wrong passwords for an account awaiting activation or disabled count like any other, since sign-in answers them alike.

**A correct password before the tenth starts the count again; a completed password reset ends the pause on the account's address and username**, and "I have forgotten my password" keeps working throughout. When a pause ends, the count starts empty. Each attempt is counted before its password is checked, so attempts sent together cannot pass the count, and no more than ten passwords are checked for a name in a window, but for the one browser below. **For fifteen minutes after a completed reset, the browser that completed it signs in with the right password even if the name is paused again** (owner, 2026-11-01): the reset answers with a proof (`sign_in_proof`) that browser keeps and sends with its sign-in (`reset_proof`), and only the proof's hash is stored. Somebody re-pausing a name the moment a reset clears it therefore cannot keep its holder out of the device they reset on. While the name is paused in those fifteen minutes, that browser's attempts are not counted, and a wrong password is answered as the pause. Every other device and address is refused as the pause until it ends, so the allowance opens no window for guessing, and that browser's signing in leaves the pause in place for them. Signing in once does not end the allowance.

**A wrong current password on My Account counts in the same pause as sign-in for the account's email address** (owner, 2026-11-06, decision 0448). Changing the password and asking to change the email address both ask for it, and ten wrong passwords within fifteen minutes, from sign-in by that address and those two forms together, pause all three for fifteen minutes. Until the tenth wrong password in the window, wherever it was typed, a wrong one on My Account is refused on `current_password` as before; the tenth, and every current password while the pause lasts, the right one included, are answered `RATE_LIMITED` with `details.reason` `SIGN_IN_PAUSED`, `details.paused_until` but for the one answer sign-in also gives without it, and the words "Paused for 15 minutes after 10 wrong passwords. Signing in with your email address is paused too; this device stays signed in." A right one before the tenth starts the count again, as at sign-in, and the username's count stays its own. The device in use stays signed in. **A pause started there has its own audit entry and its own alert** (owner, 2026-11-06): `current_password.paused`, naming the signed-in account as the actor, and an email to each active Admin saying that somebody signed in to the account typed ten wrong current passwords on My Account, that sign-in with the address is paused until when, and to ask the holder to reset the password, which signs out every device. It is sent at most once a day for one account, counted apart from the sign-in and second-step alerts, so neither can hide it; the twenty a day in all are shared (migration `0042`).

**A pause of a name an account holds, started at sign-in, is written to the audit log** (Section 21) as a system action targeting the account, with the name as it was compared (`email:…` or `username:…`), when it opens, and whether the Admin was emailed (owner, 2026-11-01). **Each active Admin is emailed about it, at most once a day for one account and twenty times a day in all** (Manila days), naming what was typed, whose account it is, and when it opens (decision 0413; the owner's second alert, for person pages opened, is a separate ruling). The caps keep alerts from spending the mail provider's daily allowance that reset emails need. A name nobody holds is neither recorded nor emailed. Both are done after the answer is sent, so they change nothing sign-in answers and take no time it could be measured by; a failure is logged. The pause is kept in the database (`sign_in_pauses`, and `sign_in_pause_alerts` for the caps), so a restart or a second API instance does not reset it, and a row untouched for a day is removed. It sits beside Section 24's per-address limit of 10 sign-ins a minute, which is unchanged.

### Usernames

**An account may carry a username, and sign-in takes it or the email address, with the
password** (ruling of 2026-10-13, decision 0337). Activation asks for one beside the password;
an existing account may set one, optionally, on its Account page, and its holder may change it
there, freeing the old one at once. Either screen fills in a suggestion: the first letter of the
first name, of the middle name where there is one, and the surname, lowercase, marks removed,
spaces, hyphens and apostrophes dropped and a trailing `Jr`, `Sr`, `II`, `III` or `IV` left out;
where that is taken, the next free name with 2, then 3, added, and the screen says so. A username
is 3 to 30 lowercase letters and numbers starting with a letter, stored and compared lowercase,
and no two accounts share one; the database enforces both. A name typed that is taken or
malformed is refused. **A taken name shows that an account exists, and that is accepted**
(owner, 2026-10-13): only somebody signed in, or holding their own activation link, can try one,
and sign-in and forgot password still never tell; setting one's own username and reading its suggestion are each limited to ten a minute for each account (owner, 2026-10-13), and at activation, as activation itself is, to ten a minute from each address. **A disabled account keeps its username**,
whatever disabled it, so one name never stands for two people; only the holder frees a name, by
changing it. An Admin sees it on the person page and cannot set it. Everything else about
signing in is unchanged, and email remains how the system reaches the holder.

### The second sign-in step

**An account holding `ADMIN`, `NETWORK_ADMIN`, `SENIOR_PASTOR` or `REGISTRAR` passes a second step to sign in** (ruling of
2026-09-28): a six-digit authenticator-app code (TOTP, RFC 6238). These are the accounts that
read the whole church or, for a Network Admin (decision 0469), one Network, minors' records included. `LEADER` accounts sign in with a password
alone. *This section said "Do not require 2-step verification/MFA in V1" until that ruling.*

- **It is asked at password sign-in and nowhere else.** A refresh asks for nothing, so a
  signed-in device keeps its session, seven days for these accounts (decision 0450), a browser's while it is not idle (decision 0435). A password reset or an activation does not pass the
  step; the next sign-in asks for the code.
- **An account that owes the step and has none is walked through setup at sign-in** — a QR
  code, then one code to confirm it — and receives no session until it is done. When the
  ruling takes effect, every existing session of those accounts is ended.
- **Recovery.** Setup issues ten single-use recovery codes, each accepted once in place of a
  code and stored only as a hash. An administrator holding `accounts.manage` at Whole Church may reset a
  Senior Pastor's step or a Network Admin's (decision 0469). An `ADMIN` account's step is reset only by a server command, never
  through the product, so no `ADMIN` can remove another's. A reset ends the account's
  sessions.
- **It binds every client.** The step is part of sign-in at the API, so it binds the app installed on a phone (Section 2) exactly as a browser, and setup offers the key as text beside the QR code for a person setting it up on the phone that will read it.
- **The authenticator secret is stored encrypted**, under a key held in the environment rather than the database (Section 24). It is the one credential stored in the database that the server must read back, so it cannot be hashed; a copy of the database or a backup yields no usable secret. The API refuses to start without the key.
- **A code is accepted once, and guessing is bounded.** A used code is refused; a sign-in
  that has passed the password allows five wrong codes before it must start again; Section 24's
  authentication rate limiting covers both steps.
- **Ten wrong codes for one account within fifteen minutes pause its second step for fifteen
  minutes** (owner, 2026-11-05, decision 0441), counted across every sign-in, so starting a
  new one does not start a new count. Wrong authenticator codes and wrong recovery codes both
  count; a code typed while setting the step up does not, since whoever sets it up holds the
  secret. The tenth, and every code while the pause lasts, the right one included, is answered
  `RATE_LIMITED` with `details.reason` `SECOND_STEP_PAUSED`, `details.paused_until`, and the
  words "Sign-in to this account is paused for 15 minutes after 10 wrong codes. Try again after
  3:45 PM." (the time it opens, Manila time); that sign-in is closed and the screen returns to
  the password with those words. No code is checked while it lasts, so it opens no window for
  guessing. A right code starts the count again; a reset of the step ends the pause; a password
  reset does not, because only somebody past the password reaches the code. **The pause is
  written to the audit log** (Section 21) as a system action targeting the account, with when
  it opens and whether the Admin was emailed, and **each active Admin is emailed**, saying that
  whoever typed the codes knows the password: at most once a day for one account, counted apart
  from that account's password-pause email, and within the twenty alerts a day the two share.
  Both are done after the answer is sent, as for the password pause. The count is kept in the
  database (`second_step_pauses`), and a row untouched for a day is removed.
- **The code field accepts paste and autofill.** Typing it from another device is the one accepted exception to 3.3.8 (below).

**Signing in supports a password manager** (WCAG 2.2, criterion 3.3.8; Section 23). Paste into the password field is never blocked, autofill is never obstructed, and the field is marked up so a manager can fill it.

That is what makes a password permissible. A password *is* a cognitive function test under 3.3.8 — it is remembered — and the criterion permits one where any of four conditions holds: an alternative not relying on such a test, a mechanism that assists in completing it, object recognition, or personal content. Two are live for a password, and **this system relies on the mechanism**: support for password managers. Blocking paste therefore does not merely inconvenience, it removes the thing conformance rests on. It is usually done in the name of security and produces the opposite, by pushing people toward passwords short enough to type from memory.

**No sign-in step is a puzzle, an image-selection challenge, or a transcription task**, with one exception below. Two of those three are already required, and only one is a house rule, which is worth keeping straight:

- a puzzle or a transcription challenge is a cognitive function test that neither object-recognition nor personal-content covers, so 3.3.8 forbids it outright unless an alternative or a mechanism is provided. A distorted-text CAPTCHA on its own is a conformance failure, not a matter of taste
- **image selection is permitted by 3.3.8** under object recognition. Refusing it here goes beyond Level AA and matches 3.3.9 at AAA, and it is a choice about the people using this system, most of whom sign in on a phone

**The second sign-in step is the one exception, and it is narrow** (ruling of 2026-09-28). An authenticator code on the same device as the sign-in is filled by paste or autofill, which is a mechanism. Read from a phone and typed into another device, it is a transcription task, and 3.3.8 is not met there. The owner accepted that for `ADMIN`, `NETWORK_ADMIN` (decision 0469), `SENIOR_PASTOR` and `REGISTRAR` (decision 0499) accounts alone; every other web sign-in conforms.

### Tokens, not browser sessions

Authentication is token-based from the first release: a short-lived access token plus a refresh token. Do not build a cookie-and-server-session model for the web application. The API answers every client the same way (Section 2), and tokens keep it free of anything a browser alone provides.

### Several devices at once

One account may hold several valid sessions simultaneously — a leader recording attendance on a phone while reviewing reports on a laptop is ordinary use, not an anomaly. Issue and track refresh tokens per device or per session, and never evict an existing session merely because a new login has occurred.

Signing out on one device ends that session only.

**Every tab of one browser profile is one session, not several.** They share the credential, because `localStorage` is scoped to the origin rather than to the tab, and signing out in one tab ends the session in all of them — which is what "this device" means to the person holding it.

It follows that a browser client must **serialize refresh across tabs**, and that this is a requirement rather than an optimisation. Rotation makes the previous token spent, so two tabs each reading the stored token and presenting it independently produces a presentation that lands *after* another has committed — sequential, so the exemption below for simultaneous presentation does not reach it, and the reuse signal revokes every session on the account because somebody had two tabs open. An in-process guard does not close this: it is per JavaScript context, and the credential is shared across them. The web client uses a Web Lock; anything giving the same guarantee is equivalent.

Per-tab credentials were considered and rejected. They remove the race by giving each tab its own chain, and they make opening the application from a bookmark in a new tab demand a password every time — while duplicating a tab copies session-scoped storage anyway, which reintroduces the race with none of the protection.

Revocation, by contrast, is account-wide. Where account access is disabled — at archive, at merge, or by an authorized administrative action — **every** refresh token for that account is revoked and every active session becomes invalid immediately, on all devices. Access already granted must not outlive the revocation by the remaining life of an access token that happens to be long; keep access-token lifetime short enough that immediate means immediate in practice.

### What a password must be

**Twelve characters minimum, 128 maximum, and no composition rule of any kind.**
No required uppercase, digit or symbol; no forced rotation; no truncation before
hashing.

Length rather than complexity, because this system's accessibility conformance
rests on password managers. Section 23's criterion 3.3.8 permits a password only
where a mechanism assists in completing it, and support for managers is that
mechanism (Section 6, Authentication V1). Composition rules push people toward
short passwords they can retype from memory, which is the behaviour that criterion
exists to prevent — so a rule that forces a symbol works against the thing
conformance depends on.

The maximum exists only so that a hash is bounded, and it is high enough that no
passphrase a person would choose reaches it. **The password is never truncated to
fit**: silently hashing a prefix means a longer password is no stronger than its
first *n* characters, and the holder cannot tell.

A password below the minimum is refused with `VALIDATION_FAILED` (Section 22), on
the request that sets it — activation, reset, or change. It is never refused at
sign-in, where the stored password is whatever it was when it was set.

### Changing a password while signed in

**A signed-in holder changes their own password on their Account page** (ruling of
2026-10-14, decision 0351), at `POST /api/v1/auth/password`. Nobody changes another
person's this way.

- **The current password is asked first**, so a device left unlocked is not enough to lock
  its owner out. A wrong one is refused `VALIDATION_FAILED` on `current_password`, and counts
  in the sign-in pause for the account's email address (*A pause after ten wrong passwords*,
  decision 0448); the new one follows *What a password must be* and is refused on
  `new_password`.
- **Every other session ends at once**, as a revocation does: every refresh token but one
  is revoked and the account's revocation marker is stamped. The one kept is the session
  whose refresh token the request sends, and only one a refresh would still renew: this
  account's, live, issued after any earlier revocation, and not from before a second step
  the account owes. Its row is dated a millisecond after the marker, so this device renews
  its session rather than losing it. A request sending no such token ends every session,
  this one included.
- **A token issued before the change is never a retry.** The kept session may have
  replaced a token moments earlier, and the retry window above would otherwise serve that
  token the kept session; a token issued at or before the revocation marker is refused as
  reuse instead, whatever its replacement's date.
- **An access token carries its issue instant in milliseconds** (`iat_ms`), because `iat`
  is whole seconds and the session kept is renewed in the second the marker was stamped. A
  token issued before the claim existed is read by `iat`, as before.
- **No second sign-in step is asked** of an `ADMIN`, `NETWORK_ADMIN` or `SENIOR_PASTOR` account: it passed
  one to sign in, and the current password is asked.
- **The holder is emailed that it changed**, at the account's address, with no token and
  with the address of the reset page, after the change commits and without waiting for
  delivery.
- It is audited as `password.changed`, limited to ten a minute for each account, and
  carries an `Idempotency-Key` like any write (Section 22). The key's fingerprint takes
  `current_password` and `new_password` keyed by a secret held in the environment rather
  than as written, so a copy of the database makes neither guessable, whatever else the
  body carries.

### Password reset security

- Generate cryptographically secure, single-use reset token
- Store only a hash of the reset token server-side
- Give it a short expiration (e.g. 30 minutes)
- Return the same forgot-password response whether or not the email exists
- Invalidate token after use
- Do not let admins know or choose another user's password
- Take the code out of the address once the page has read it (decision 0447). The activation, reset and email-confirmation pages each remove `?token=…` from the address bar and from that page's history entry, and keep the code in that browser tab alone so a reload still works, forgetting it once the link is used or the tab closes

**An administrator may send the holder of an account in use a reset link** (decision 0393). On
the person page of an `ACTIVE` account, under `accounts.manage` against the Account, *Send a
password reset email* mints the same reset token the forgot-password page does and emails it to
the address already on the account, so the holder still chooses their own password and the
administrator learns nothing they could sign in with. It allows 5 a minute, as asking for a reset does. It is refused for an account awaiting
activation, which is sent its activation email again instead, and for a disabled one, which is
re-enabled first. Sending is audited as `account.password_reset_sent`; using the link is still
`password.reset`. It moves no address: where a reset link goes is the account's own email.

**The rule that an administrator may not know or choose another user's password is not exempted on a development machine, and the development email
transport is what it binds to** (ruling of 2026-09-11). That transport writes each message
to a directory. It writes an **activation** token and **withholds a password-reset** one,
recording the message without it.

The distinction is not a matter of degree. An activation credential belongs to an account
nobody has used; a reset credential takes over an account somebody is using, which is what
that rule is about. The transport was justified by the first and never by the
second — it exists because a provisioned account cannot otherwise be activated at all — so
withholding the reset token costs it nothing it was built for. The trade this section makes
for `bootstrap:admin`, which prints its activation token, carries for the same reason and
stops at the same place: there the operator *is* the holder.

**A first version of this ruling exempted the development machine outright, and its ground
was false.** It held that the operator already had the token anyway — that `account_tokens`
was one query away and the service would mint either token on request. Neither is true.
That table stores a SHA-256 digest and the schema says in terms that the token itself is
never stored; every site that mints one hands it only to this transport, except the
bootstrap command, which refuses while any account exists. This section already said so where it introduces
the transport: the token is stored only as a hash, *so there is no way back*. The outbox
exists **because** the database yields nothing, and the amendment argued it was redundant
**because** the database yields everything.

So on a development machine this transport is the only source of a usable credential for
another person's account, which is the access this rule withholds.

**What is enforced, and what is not.** The transport binds only where `NODE_ENV` is
explicitly `development`, the process refuses to start with it selected anywhere else, and
Section 24 requires `NODE_ENV` rather than letting an absent one resolve. The refusal to
write a reset token is pinned by `api/test/unit/email-outbox-adapter.spec.ts`. The suite
cannot **bind** it end to end, since `api/test/setup/env.ts` pins `NODE_ENV=test` and
`loadConfig` refuses the outbox there; that suite reaches the adapter by constructing it
directly, which is how the case above exists at all.

**A shared development host has nothing enforcing anything.** The argument for writing an
activation token to disk rests on the operator being the only person with access to the
machine, and the `NODE_ENV` guard cannot tell a laptop from a team server. That is stated
as a limitation rather than as a rule, because a rule with nothing that can fail on it is
a wish; `CLAUDE.md` carries it as open.

```text
account_tokens
- id
- account_id
- purpose             PASSWORD_RESET | ACTIVATION
- token_hash          the token itself is never stored
- expires_at
- used_at             nullable
- created_at
```

Single-use: `used_at` is set on redemption and a token with it set is refused. Issuing a new token of a purpose invalidates any outstanding one of the same purpose for that account.

### The first Admin account

Every account is provisioned by somebody holding `accounts.manage`, which only Admin holds at Whole Church, and a Network Admin over the Leader accounts of their own Network, a root's excepted (Section 7, decision 0470). The first Admin account therefore cannot be provisioned by anybody, and something has to break the circle.

**A one-time operator-run command breaks it, and nothing else may.** It is not an endpoint. Section 7 keeps a closed list of routes reachable without authentication, and an unauthenticated route that mints the most powerful account in the system is the wrong thing to add to it: if its "no accounts exist yet" check is ever wrong, or two requests race it, whoever reaches the server first holds the church's records.

The command is the same kind of thing as the import script and rests on the same argument Section 2 already accepts for that one — whoever can run it can already reach the database directly, so it is not authentication. What it buys is that the one write nobody can be named for is performed deliberately, once, and recorded as what it was.

**It refuses to run while any account exists, and separately while any Person exists.** The first is what makes it one-time rather than a standing privilege. The second is stricter and is enforced by `people` on its own account, because the module that creates the administrator's Person cannot ask `auth` whether an account exists — `auth` imports `people`, and the reverse would restore a module cycle. Asking whether any Person exists is the same question at the only moment either may run, since this is the first write to an empty database.

The two are not equivalent in general: a foreign key makes a non-empty `accounts` imply a non-empty `persons`, and not the reverse. A database holding Persons and no account is therefore refused, which is deliberate — it is a partly-built or partly-restored installation, not a fresh one, and creating an administrator into it is not what this command is for.

It takes a lock before it looks, so that two runs cannot both find an empty table.

**Its writes are recorded as a system action.** Four columns carry null for it and no other reason: `audit_log.actor_id` (Section 21), `account_roles.granted_by` (Section 7), and `person_lifecycle.actor_id` and `network_assignments.actor_id` (Sections 3 and 4, which gained the allowance for this and mark it on their shapes). It is the only thing permitted to write the last three null, and — since 2026-11-01 — one of four permitted to write `audit_log.actor_id` null (Section 7).

The second is the DCC calendar command (Section 9), which is invoked by a schedule and has no interactive actor at all. The third is the command that resets an administrator's second sign-in step (ruling of 2026-09-28), run by an operator on the server with no account to act as. The fourth is the pause of a name after ten wrong passwords (decision 0413), which nobody signed in caused. None of them touches the other three columns. The exclusivity is stated narrowly rather than dropped, because the point of the sentence is that a null actor is never a convenience: each case is one this specification names, and adding a fifth is an amendment here.

The first two were already provided for, each justified by this moment. The second two were not, and a first version of this section claimed there were "two allowances" while the code wrote four — which is the kind of claim that stands until somebody counts.

**The person it creates is not placed in the pastoral tree**, and holds no pastoral assignment at all, which Section 5 invariant 3 permits as a correct permanent state.

It does not offer to place them, and the option to do so was written and then removed. It could not work: at the only moment this command may run there are no accounts, and every supported path that creates a Person requires one — so no Person exists to name as a leader. And it opened a pastoral edge without the checks Section 5 requires, of which the database backstops only the same-Network one; an archived or merged leader is refused by application code alone.

An administrator the church does disciple is placed afterwards, by an ordinary reassignment, once there is an actor to perform it and a tree to place them in. What must never happen is inventing a pastoral leader so that a record looks complete: a person placed in a tree they do not belong to is counted in a subtree that does not contain them, and no report will ever say so.

**It prints the activation token rather than relying on delivery**, which is a deliberate departure from every other account. This section keeps activation tokens out of API responses because an administrator must not learn another person's — and here the operator *is* the holder, running the command themselves on the server. The reason for the departure is recovery: if delivery failed for this one account there would be no Admin to re-send it from and no way back, since the command refuses to run a second time. The cost is that the token is in terminal scrollback, and is accepted for one that is single-use, short-lived, and read by the person who just typed the command.

### Account activation

When a person becomes a Cell Leader and has no account:

1. Require email.
2. Create/reuse the person's single account.
3. Send activation/set-password email.
4. User creates their own password.

**Setting the first password asks the holder to tick that they have read the Privacy Notice**
(Section 24, decision 0496). The box is the website's: it starts empty, and the website does not
send the password until it is ticked. The activation route still sets a password sent without
the tick, so a client that predates it activates, and that account is asked once signed in. The
activation email says the tick is coming and carries none itself.

**Step 3 needs a transport, and where none is configured nothing is delivered and the
account cannot be activated at all** (ruling of 2026-09-11). The default adapter delivers
nothing and deliberately does not log the token, and the token is stored only as a hash,
so there is no way back. A **development transport** therefore exists beside it: it writes
each message as a file in a local outbox directory, **carrying an activation token and
withholding a password-reset one** (ruling of 2026-09-11), and is selected by configuration
rather than by default. *This read "activation and password reset — token included", which
was true when written and was made false by that ruling — the same two-sentences-in-one-section
contradiction the ruling exists to record, reintroduced by the fix for it.*

**The process refuses to start unless `NODE_ENV` is explicitly `development`**, and that
refusal rather than the adapter is what makes the transport safe to ship. It is read from
the resolved value, which Section 24 requires rather than defaulting, so a decision about
writing credentials to disk rests on a variable somebody set. *This said it reads the raw
variable "because the resolved value defaults to `development` when nobody set one". Both
halves stopped being true when the ruling of 2026-09-11 made `NODE_ENV` required, and the
sentence survived a sweep because it wraps across a line break.*

**What this borrows from the bootstrap command above, and what it does not.** The token is
single-use and short-lived exactly as the printed one is, and nothing is addressed to
anybody. The term that does **not** carry across is the one that paragraph turns on: there
the operator is the holder, and here whoever reads the directory reads an activation token
minted for somebody else's account. Whether that is admissible on a development machine —
against *Password reset security* above, which says an administrator must not know another
user's password — **is settled** by the ruling of 2026-09-11, and settled differently for
each kind: an activation token is written, and a reset token is withheld, because the first
belongs to an account nobody has used and the second takes over one somebody is using.
*This said the question was "not settled by this rule" and recorded as open, and pointed at
a `CLAUDE.md` bullet that ruling retired.* What is unmoved is the
narrower guarantee: a token never appears in an API response, so nothing here widens what
an administrator can obtain through the product.

**Provisioning is an explicit action under `accounts.manage`, and what it may
create is bounded by what qualifies the holder.** Cell leadership is the ordinary
qualification and it is the one this section describes. The four exceptions above —
Senior Pastor, Administrator, Network Admin and Registrar — are the others, and they are exceptions to the
*qualification*, never to the workflow: each still gets an account created,
an activation email sent, and a password the holder sets themselves.

**An account is therefore provisioned together with the role that qualifies it**,
and a request naming no qualifying role is refused with `INVARIANT_VIOLATION`
(Section 22). That is a rule about what may be recorded rather than about the
actor's authority, which is the distinction Section 22 draws.

The consequence is worth stating because it is a phase rather than a permanent
rule: until `cells` exists, only an `ADMIN`, `NETWORK_ADMIN` or `SENIOR_PASTOR` account can be
provisioned, because a `LEADER` account's qualification is an active Cell
leadership assignment (Section 11) and there is nothing yet to hold one. A
`LEADER` provisioning request is refused for that reason rather than accepted with
the check deferred — an account for someone who has not opened a Cell would
detach "leader" from "leads a Cell", which Section 11 makes non-negotiable.

The first Admin account is the one exception to all of it, created by a system
action because there is no account above it to do the creating (Section 7,
`granted_by`).

**An archived Person is not provisioned an account.** The request is refused with
`INVARIANT_VIOLATION`, naming the restore that must happen first. This section
covers the account-access decision *at* archive and reactivation *after* it, and
said nothing about creating one for somebody already archived — but every
neighbouring rule points one way: Section 5 refuses an archived Person as the
destination of a pastoral assignment, and Section 3 refuses archiving somebody who
leads a Cell. An archived Person does not acquire new live relationships, and an
account is one.

**Which Senior Pastor seat a provisioning request takes is chosen by the server.**
Section 7 caps the role at two slots and calls a slot a seat rather than a rank, so
naming one chooses nothing meaningful — and a caller naming an occupied seat would
meet a constraint violation for a decision it should never have been making. The
free seat is taken; where both are held the request is refused with
`INVARIANT_VIOLATION`, naming the revocation that records a succession. The partial
unique index remains the enforcement, so two concurrent requests for one free seat
still resolve to one account.

**An activation email may be re-sent.** Step 3 above sends one and defined no second
path, which left an account unreachable whenever a delivery failed: the Person
already has an account, so provisioning refuses, and the holder's only route was the
forgotten-password flow — which happens to work on a `PENDING_ACTIVATION` account and
records itself as a password reset rather than an activation.

Re-sending mints a fresh token and supersedes the outstanding one by the rule above,
so a link from an earlier attempt stops working. That is the right way round: the
reason to re-send is that the earlier one reached nobody. It is available only while
the account is `PENDING_ACTIVATION` — an active holder who has forgotten their
password uses the reset flow, and a disabled one is not invited back in through an
activation link, since reactivation is a separate authorized decision.

**An address entered wrongly is corrected before activation** (ruling of 2026-09-28).
While an account is `PENDING_ACTIVATION`, an administrator holding `accounts.manage` may
replace its email address. The new address, a fresh activation token and the audit entry
are one transaction, and every outstanding token of the account is superseded, a reset
link included, so no link sent to the old address works and the new link goes to the new
one. An address another account holds, or the one already on the account, is refused, and
so is an account in any other status, unless the administrator starts it over, below.

**The address of an account in use is changed two ways** (ruling of 2026-11-01, decision
0415). **Its holder** changes it on their Account page, giving the new address and their
current password, a wrong one counting in the sign-in pause for the account's address
(*A pause after ten wrong passwords*, decision 0448). A link lasting 24 hours goes to the new address, and the address changes
only when that link is opened and confirmed on the page it opens; opening it changes nothing,
since mail scanners follow links. Asking again replaces the earlier link. The confirmation
fails for a disabled account and for an address another account holds by then, which is the
only place an address in use is refused, so a request tells nobody whether an address has an
account. When the address changes, every outstanding reset link stops working, the sessions
are kept, and the old address is told. A pending change ends when the password does: a
reset, an activation or a password change supersedes its link, so a change asked for by
whoever had the password does not outlive the holder taking the account back. **An administrator** holding `accounts.manage` changes
it on the person page for someone who has lost the mailbox, and the account starts over at
the new address: `PENDING_ACTIVATION`, its password removed, every session ended, every
outstanding link superseded, an activation link sent to the new address, and the old address
told. The request says it starts the account over, so a page still showing the account as
awaiting activation cannot do it by mistake. The administrator's own account and a disabled
one are refused; the username and the second sign-in step are kept. An administrator could
take an account this way, and never silently.

**An administrator disables an account, and re-enables it, from the person page**
(ruling of 2026-10-01). Both need `accounts.manage`, and neither asks for a reason.
Disabling ends every session at once and supersedes every outstanding token, activation and
reset alike. Nobody disables their own account, so whoever disables somebody is an
administrator who can still sign in; any other account may be disabled, a Senior Pastor's
included, by an actor whose `accounts.manage` reaches it (Section 7), and keeps its roles and seat (Section 10). Re-enabling returns the account to
`ACTIVE` where a password was ever set and to `PENDING_ACTIVATION` where none was, and ends
sessions and supersedes tokens again, so nothing from before the disablement works after it.

**A delivery failure never fails the request that caused it.** This holds for
provisioning and for a re-send alike: each records its outcome before the message is
attempted, so raising afterwards would hand the client a failure while the store
holds the success that every retry reproduces (Section 22). The failure is recorded
for an operator, who re-sends — and a re-send that cannot be delivered is recorded
the same way rather than reported, since it has already committed a token.

One person has one account even if they lead multiple Cell Groups.

Assigning Cell leadership and provisioning an account are separately authorized. Where designating a person as a Cell Leader would trigger account creation, the actor must hold both `cell.manage_leadership` and `accounts.manage` against that same target — mirroring the dual-authorization rule for archiving a Person who holds an active account (Account access at archive, below).

An actor authorized only to assign Cell leadership may record the leadership assignment, but must not thereby cause an account to be created or an activation email to be sent. The account step is left pending for an authorized actor and is separately audit logged (Section 21). Leadership assignment is never a back door into account provisioning.

### Account access at archive

Person lifecycle (Current/Archived, Section 3) and Account access status (e.g. Active/Disabled) are separate concepts. Account access must never be silently inferred from an archive reason.

When an authorized user archives a Person who has an active account, the workflow must explicitly surface the account-access decision. **"Active" here is any account that is not disabled** (decision 0397), so an account still awaiting activation is asked about too, since its activation link would otherwise still work. The Archive dialog asks it, and `POST /api/v1/people/{id}/archive` refuses, `VALIDATION_FAILED`, a body that leaves it out for such a Person:

- `Disable account access` — default selection
- `Keep account access` — requires explicit authorized selection

This decision must be audit logged (Section 21) regardless of which option is chosen — the decision itself is the auditable fact, not only its effect.

Restoring an archived Person to `CURRENT` must never automatically reactivate a disabled account. Reactivation is always a separate, explicit, authorized decision.

Both archiving a Person and changing account access are RBAC-controlled capabilities (Section 7). Completing an archive for a Person who holds an active account requires authorization for both the lifecycle change (`people.manage_lifecycle`) and the account-access change (`accounts.manage`), both scoped to that same target Person/account — an actor authorized for only one, or authorized for both but not against this same target, must not be able to complete the other by default.

Disabling account access must take effect immediately, not only block future logins — any active session for that account must be treated as no longer valid.

---

## 7. Authorization Model

Use:

```text
Identity + Permission + Pastoral Scope = Access
```

Do not equate hierarchy position with software permissions.

The capabilities are exactly:

- `people.view_subtree`
- `people.create`
- `people.edit_basic`
- `people.manage_lifecycle`
- `people.manage_pastoral_assignment`
- `people.correct_sex`
- `people.set_title`
- `dcc.take_attendance`
- `dcc.view_subtree`
- `dcc.submit_on_behalf`
- `dcc.correct_subtree`
- `cell.take_attendance`
- `cell.view_subtree`
- `cell.submit_on_behalf`
- `cell.correct_subtree`
- `cell.manage_membership`
- `cell.move_members`
- `cell.manage_leadership`
- `cell.manage_configuration`
- `cell.request_leadership`
- `cell.approve_leadership`
- `cell.manage_lifecycle`
- `reports.view_subtree`
- `people.merge`
- `records.backdate_effective_date`
- `settings.manage`
- `accounts.manage`
- `roles.manage`
- `audit.view`
- `conquest.view_subtree`
- `conquest.confirm`
- `conquest.confirm_on_behalf`
- `suynl.view_subtree`
- `suynl.confirm`
- `suynl.confirm_on_behalf`
- `training.view_subtree`
- `training.confirm`
- `training.confirm_on_behalf`

Each capability guards one endpoint family, and the boundaries are not left to inference:

- `dcc.*` guards everything under `/api/v1/dcc` — rosters, submissions, corrections, and DCC figures reached directly
- **A meeting's roster is guarded by the capability that records it**, `cell.take_attendance`, resolved against the meeting, and it carries each member's recorded mark to every actor it admits (ruling of 2026-09-15). `cell.correct_subtree` guards changing a record that already stands and nothing about reading it. `GET /api/v1/cells/{id}/meetings/{meeting_id}/roster` answers who there is to record, which is what taking attendance needs, and it is the exact counterpart of `GET /api/v1/dcc/events/{id}/roster` one domain over. It is deliberately **not** `cell.manage_membership`: that capability governs changing who belongs to a Cell, it is a management capability so `read_only` is invalid on it, and requiring it to record a meeting would mean nobody could take attendance without also being able to move the roster. The same argument moved `GET /api/v1/cells/{id}/members` to `cell.view_subtree` on 2026-09-04 (ruling of that date): guarded by the management capability, roster visibility could not be granted at all, because a management capability granted `read_only` is rejected at creation. *This sentence read "which manages membership and stays where it is" while the reason to move it was believed unavailable — Section 7's list was read as closed against a capability already in it.*
- `cell.*` guards everything under `/api/v1/cells`, including meeting records, membership, leadership, and outstanding-record lists
- `cell.manage_leadership` governs writing `cell_leaderships`. Every such write happens inside an approval, a closure, or the direct creation of the initial-encoding phase (Sections 10 and 2), so it is exercised alongside the capability authorizing that operation rather than on its own. It is named separately because Section 6 requires one actor to hold it **and** `accounts.manage` against the same target where the write would mint a Cell Leader, and provides for an actor holding only the first, who records the assignment and leaves the account step pending. What it does not confer is the decision that a person should lead: outside initial encoding that is made by request and approval, for a new Cell and for a handover alike
- `cell.manage_membership` governs adding somebody who is in no Cell, and `cell.move_members` governs moving a member out of a Cell, to another Cell or to none (ruling of 2026-10-16, decision 0357). A move needs the second over both Cells; adding somebody already in another Cell is a move.
- `cell.manage_configuration` governs a Cell's category and its schedule (Section 10). One capability rather than two: both are effective-dated edits to how a Cell is configured, both are audited the same way, and an administrator granting one and withholding the other would be expressing a distinction no rule makes. It confers no power to create or close a Cell, each of which has its own capability, nor to change who leads one
- `reports.view_subtree` guards `/api/v1/reports` — the aggregate reporting surface, Network Summary, and the notification content derived from it (Section 13). It never substitutes for `dcc.view_subtree` or `cell.view_subtree` on the domain endpoints, and neither of those substitutes for it
- `accounts.manage` guards account administration, and also reading who opened or looked up a person's record (`GET /api/v1/people/{id}/views`, Section 8, decision 0414): the owner chose that log for the Admin alone, and at Whole Church it is the Admin's capability. A management capability, so that read cannot be granted `read_only`, and anybody later granted `accounts.manage` at Whole Church gains it
- `dcc.correct_subtree` and `cell.correct_subtree` guard amendment of an already-submitted record (Section 14), separately from `take_attendance`, which guards the first submission
- `conquest.*` guards everything under `/api/v1/conquest` (Section 27). `conquest.confirm` carries correcting a confirmation as well as filing one, and `conquest.confirm_on_behalf` carries both for a downline leader, which is where this domain deliberately differs from the two attendance domains above: there a leader may record and be unable to correct (ruling of 2026-09-15), while a Conquest correction withdraws a statement attributed to the person it is attributed to, filed either by them or by an upline already authorized to file for them. Nobody acquires reach over a statement by correcting it that they did not have to make it. There is no `conquest.correct_subtree`, and adding one would be an amendment to this section
- `suynl.*` and `training.*` guard `/api/v1/suynl` and `/api/v1/training` (Section 28), on the terms of the bullet above and with the same absence of a correcting capability. **The two sets are separate and neither reaches the other**, although their screens are tabs of one sidebar item: a SUYNL lesson and a graduation from a school are different records, and an administrator must be able to let a leader file one and not the other. `conquest.*` reaches neither, even though Section 27 now derives Win 3 from what `suynl` holds — a derived figure is read under the capability guarding the route that returns it, never under the capabilities of the modules it was composed from

This list is a **closed enumeration**, on the same terms as the scope values below. A guard cannot fail closed against an open list, and `capability_grants.capability` stores one of these identifiers. Adding a capability is an amendment to this specification, never a runtime action.

The API must check both permission and scope.

Senior Pastors have explicit church-wide scope across both networks.

Admins may have system-wide operational permissions even if they are not pastoral leaders.

### Scope of `people.edit_basic`

`people.edit_basic` covers corrections to a person's own descriptive fields only: first name, middle name, last name, birthday, civil status, and mobile number. A title is given, changed or cleared under `people.set_title` instead (ruling of 2026-10-20, decision 0374); an edit that sends back the title already recorded, or sends none, needs `people.edit_basic` alone.

**An edit answers with the basic details only, and an edit that changes nothing writes nothing** (ruling of 2026-11-05, decision 0442). The answer is the record without the birthday, civil status and mobile number, as a list row carries it (Section 8, decision 0414): those come only with reading the one record, which is kept. Where every field sent equals what is recorded, a title being compared as above, no row is written and no audit entry, since an audited operation whose before and after are the same misleads whoever reads the log (Section 4); it still answers `200` with the basic details, because a refusal would confirm that the value sent is the one recorded. Moving a person to another leader (Section 5) and correcting a person's sex (Section 4) answer with the basic details too. The web application sends no edit when nothing was changed.

It does not cover sex, Network, pastoral assignment, Cell membership, Cell leadership, lifecycle state, or account state. Each of those is governed by its own capability — sex and the Network change it forces by `people.correct_sex`.

Sex is excluded deliberately. Sex determines Network under the homogeneous-network rule (Section 4), and Network determines which pastoral edges are legal (Section 5). If sex could be changed as an ordinary field edit, an actor could flip a person's Network and create a cross-Network pastoral edge without ever invoking `people.manage_pastoral_assignment`, bypassing the invariants in Section 5 entirely. Correcting a person's sex is handled as a Network-affecting correction (Section 4).

### Role catalog

Five roles exist: the four in the table below, and the Registrar, whose one capability is given in Section 29 and who holds nothing else. Each carries the default capabilities and scopes below. Anything beyond a role's defaults requires an explicit, Admin-issued grant, and is read-only unless a management capability is granted alongside it. **Two capabilities are an exception and may not be granted to an account holding `SENIOR_PASTOR` at all** — see How grants are held, below.

| Capability | Senior Pastor | Admin | Network Admin | Leader |
| --- | --- | --- | --- | --- |
| `people.view_subtree` | Whole Church | Whole Church | Network | own/subtree |
| `people.create` | — | Whole Church | Network | own/subtree |
| `people.edit_basic` | — | Whole Church | Network | own/subtree |
| `people.manage_lifecycle` | — | Whole Church | Network | — |
| `people.manage_pastoral_assignment` | Whole Church | Whole Church | Network | own/subtree, with Moves people and Full view |
| `people.correct_sex` | — | Whole Church | — | — |
| `people.set_title` | — | Whole Church | — | — |
| `dcc.take_attendance` | Whole Church | Whole Church | Network | own/subtree |
| `dcc.view_subtree` | Whole Church | Whole Church | Network | own/subtree |
| `dcc.submit_on_behalf` | — | Whole Church | Network | — |
| `dcc.correct_subtree` | — | Whole Church | Network | own/subtree |
| `cell.take_attendance` | Whole Church | Whole Church | Network | own/subtree |
| `cell.view_subtree` | Whole Church | Whole Church | Network | own/subtree |
| `cell.submit_on_behalf` | — | Whole Church | Network | — |
| `cell.correct_subtree` | — | Whole Church | Network | own/subtree |
| `cell.manage_membership` | — | Whole Church | Network | own/subtree |
| `cell.move_members` | — | Whole Church | Network | own/subtree, with Moves people and Full view |
| `cell.manage_leadership` | — | Whole Church | Network | own/subtree |
| `cell.manage_configuration` | — | Whole Church | Network | own/subtree |
| `cell.request_leadership` | subtree, excl. self | subtree, excl. self | — | subtree, excl. self |
| `cell.approve_leadership` | — | Whole Church | Network | subtree, excl. self, with Approves Cells and Full view |
| `cell.manage_lifecycle` | — | Whole Church | Network | own/subtree, which closes nothing (decision 0355) |
| `reports.view_subtree` | Whole Church | Whole Church | Network | own/subtree, with Full view |
| `audit.view` | — | Whole Church | — | — |
| `records.backdate_effective_date` | — | Whole Church | — | — |
| `settings.manage` | — | Whole Church | — | — |
| `accounts.manage` | — | Whole Church | Network, Leader accounts only | — |
| `roles.manage` | — | Whole Church | Network, Full view only | — |
| `people.merge` | — | Whole Church | Network, within the limits of Section 3 (decision 0519) | — |
| `conquest.view_subtree` | Whole Church | Whole Church | Network | own/subtree, with Full view |
| `conquest.confirm` | — | Whole Church | Network | own/subtree, with Full view |
| `conquest.confirm_on_behalf` | — | Whole Church | Network | own/subtree, with Full view |
| `suynl.view_subtree` | Whole Church | Whole Church | Network | own/subtree |
| `suynl.confirm` | — | Whole Church | Network | own/subtree |
| `suynl.confirm_on_behalf` | — | Whole Church | Network | — |
| `training.view_subtree` | Whole Church | Whole Church | Network | own/subtree, with Full view |
| `training.confirm` | — | Whole Church | Network | own/subtree, with Full view |
| `training.confirm_on_behalf` | — | Whole Church | Network | own/subtree, with Full view |
| `equipping.manage` | — | Whole Church | — | — |
| `equipping.coordinate` | — | Whole Church | — | Whole Church, with a level's Coordinator tick and Full view |
| `equipping.class` | own/subtree, narrowed to the class they teach or guide | Whole Church | — | own/subtree, narrowed to the class they teach or guide |

Eight of these defaults are deliberate and must not be widened for convenience. Two of the capabilities they cover — `roles.manage` and `accounts.manage`, for a Senior Pastor — may not be widened at all, by any grant and for any reason; the rest are defaults an Admin may deliberately exceed.

**Senior Pastors do not hold `roles.manage` or `accounts.manage`.** Granting permissions and administering accounts is Admin's operational responsibility; Senior Pastor and Admin are different responsibilities even where their visibility overlaps (Section 19). Keeping grant-making out of the Senior Pastor role means the two highest-visibility accounts in the church cannot escalate their own authority, and every permission change has a second party involved.

**Senior Pastors do not hold `records.backdate_effective_date`.** Backdating rewrites totals for periods already reported (Section 3) and is a data-correction operation, not a pastoral one.

**Senior Pastors do not hold `people.merge`.** Section 3 gives it to the Admin at Whole Church and to a Network Admin across their own Network (decision 0519). A merge is irreversible and can lower totals for periods already reported, so it stays with the roles whose job is data correction.

**`people.correct_sex` is Admin-only, and Senior Pastors do not hold it.** Correcting a person's sex moves them between Networks, which can change totals for periods that have already been reported — the same property that keeps `people.merge` and `records.backdate_effective_date` with the roles whose job is data correction. It also forces the pastoral reassignment in Section 4, so granting it to a leader would be a route to moving people between Networks without ever invoking `people.manage_pastoral_assignment`.

**`people.set_title` is Admin-only, and neither the Senior Pastors nor a Leader hold it** (ruling of 2026-10-20, decision 0374). A title is the church's recognition of an office, the same for a person whoever encodes them, so it is given by the Admin rather than by the leader adding or editing them. It exists at Whole Church and at no narrower scope (below).

**Leaders and Senior Pastors do not hold `dcc.submit_on_behalf`, `cell.submit_on_behalf` or `suynl.confirm_on_behalf`** (ruling of 2026-10-07, decision 0322). Reporting is done on the ground: each Leader records and corrects only the records they owe (Section 14), and the leaders above see whether it is done. Only Admin, and a Network Admin within their own Network (decision 0469), steps in.

**Senior Pastors read the church, record what they owe and move a person to a new leader, and change nothing else** (ruling of 2026-10-09, decision 0326). They hold none of `people.create`, `people.edit_basic`, `people.manage_lifecycle`, the two correction capabilities, the five Cell management capabilities (the fifth since decision 0357), or the Growth filing capabilities; an administrator does that work. They keep every read capability but `audit.view` (decision 0419), `dcc.take_attendance`, `cell.take_attendance`, `cell.request_leadership` and `people.manage_pastoral_assignment`, and since decision 0503 hold `equipping.class` over themselves, so that a Network root named a class's Teacher records it (owner, 2026-11-20).

**Leaders do not hold `people.manage_lifecycle`.** Archiving reduces a leader's own People count, which is precisely the incentive Person Lifecycle guards against (Section 3). Archival is performed by Admin or a Network Admin after talking with the Senior Pastors, and a leader asks outside the application: there is no in-app request (ruling of 2026-10-27, decision 0397, replacing "requested by a leader").

A role is a starting set, never a ceiling or a substitute for the checks themselves. The API still evaluates capability and scope on every request (Section 7, above); it never infers permission from a role name.

**A Leader account without *Full view* holds no `reports.view_subtree` and no Training or Conquest capability** (ruling of 2026-10-08, decision 0323). An account holding `roles.manage` ticks Full view on a Leader account, as many as it chooses, and each change is audit logged with its previous and new value; a new account starts without it. Beside `reports.view_subtree` it withholds `training.view_subtree`, `training.confirm`, `training.confirm_on_behalf`, `conquest.view_subtree`, `conquest.confirm` and `conquest.confirm_on_behalf`, and the API refuses their routes to such an account. It changes only what the Leader role gives, so an account that also holds `SENIOR_PASTOR` or `ADMIN` keeps that role's defaults. Section 19 gives the account the recording screens.

**A Leader account holds `cell.approve_leadership` only with *Approves Cells*** (ruling of 2026-10-15, decision 0352). An account holding `roles.manage` at Whole Church ticks it on a Leader account, as Full view is ticked, and each change is audit logged with its previous and new value; a new account starts without it. With it the account holds the capability at `SUBTREE_EXCL_SELF`, as a Leader default the tick selects, and it changes only what the Leader role gives; Section 10 says what it may decide. **It is offered only on an account with Full view** (owner, 2026-10-15), whose screens carry the Cells page its queue is on; ticking it without Full view is refused `INVARIANT_VIOLATION`, and clearing Full view clears it, audited as its own change. The tick confers it, never the person's place in the tree (Section 1, Principle 3).

**A Leader account holds `equipping.coordinate` only as a level's Coordinator** (ruling of 2026-11-20, decision 0501; owner rulings of 2026-11-24, decision 0514, and of 2026-11-27, decisions 0516 and 0517). **One tick per level**, *Life Class Coordinator*, *SOL 1 Coordinator*, *SOL 2 Coordinator* and *SOL 3 Coordinator*: an account holding `roles.manage` at Whole Church ticks each on a Leader account, as *Approves Cells* is, offered only with Full view, the database refusing each without (`accounts_coordinates_life_class_needs_full_view`, migration `0051_life_class_coordinator.sql`; `accounts_coordinates_sol_1_needs_full_view`, migration `0060_equipping_sol_1.sql`; `accounts_coordinates_sol_2_needs_full_view`, migration `0064_equipping_sol_2.sql`; `accounts_coordinates_sol_3_needs_full_view`, migration `0066_equipping_sol_3.sql`) and clearing Full view clearing all four, each change audited as `account.coordinates_life_class_changed`, `account.coordinates_sol_1_changed`, `account.coordinates_sol_2_changed` or `account.coordinates_sol_3_changed`. One person may hold more than one, and a level may have several Coordinators. With any of them the account holds the capability at Whole Church, the school being split by no Network. **The level is carried on the tick**: the capability names no level, and the school refuses a class of a level the account does not tick, a Coordinator route answering `NOT_FOUND` for such a class, as for one that does not exist, and `SCOPE_DENIED` for a list or an opening naming that level; a Coordinator sees a register's whole class only at their own level. An account holding `ADMIN` coordinates every level; a Registrar's `equipping.manage` coordinates none. An explicit grant of the capability names no level, so it reaches no class of any level; the Teacher search and the Encounter seasons, which name none, it still reaches. **A Network Admin is not shown the tick** (owner ruling of 2026-11-22, decision 0506), on the Account view or in the Accounts list; it still holds Full view on, and the Account view then says only that the Admin clears it. The tick confers it, never the person's place in the tree (Section 1, Principle 3).

**`equipping.class` carries a class's attendance and make-ups** (decision 0503, point 4: the mechanism decision 0501 left to its first build step, confirmed by the owner on 2026-11-21, its Senior Pastor half being owner ruling of 2026-11-20). Every route of it takes the actor as its target, but for the two that change a lesson after posting (decision 0513), which take the church, so that only a Whole Church holder, the Admin by default, reaches them; every Leader holds it at `OWN_SUBTREE`, with or without Full view, and so does a Senior Pastor (owner, 2026-11-20), and the school narrows it to the class the actor teaches, which they record, or guides, whose own students they read. The Admin holds it at Whole Church, which reaches any class and alone changes a week that has closed, with a reason (Section 29). A Coordinator reads a class's register by `equipping.coordinate` and records nothing. **A leader reads their people in the school through `people.view_subtree`** against the actor (owner ruling of 2026-11-22, decision 0504): the People access every Leader holds over their own branch, narrowed to those enrolled, read only, so no capability of the school's own carries it.

**A Leader account holds `people.manage_pastoral_assignment` only with *Moves people*** (ruling of 2026-10-16, decision 0356). An account holding `roles.manage` at Whole Church ticks it on a Leader account, as Full view is ticked, and each change is audit logged with its previous and new value; a new account starts without it. **It is offered only on an account with Full view** (owner, 2026-10-16), as Approves Cells is; ticking it without Full view is refused `INVARIANT_VIOLATION`, and clearing Full view clears it, audited as its own change. With it the account holds the capability over its own subtree, as a Leader default the tick selects, under every invariant of Section 5, and a move it makes takes effect at once. It changes only what the Leader role gives. It is meant for the Primaries, the direct disciples of the two Network roots, and the administrator ticks each one: the tick confers it, never the person's place in the tree (Section 1, Principle 3). A move between two branches needs the capability at Whole Church or across that Network, so it is made by the Admin, that Network's Network Admin (decision 0469) or a Senior Pastor; nothing is requested in the application. **The same tick also gives `cell.move_members` over the same subtree** (ruling of 2026-10-16, decision 0357), so a ticked Primary moves a member to another Cell, or removes one, in its branch; a Cell move between two branches is made by the Admin or that Network's Network Admin, a Senior Pastor holding no Cell management capability (decision 0326).

### The Network Admin

**A Network Admin administers one Network from outside its pastoral tree** (owner ruling of 2026-11-11, decision 0469). `NETWORK_ADMIN` is a role of its own, with no limit on how many one Network has. It is given only by an account holding `accounts.manage` at Whole Church, on one form in the `Admin` item that creates the Person and the account together, with no pastoral leader and under Section 3's duplicate rules; that and the form giving a Registrar account (Section 29) are the only routes creating a Person with no leader, beside Section 2's import of a root and Section 6's first Admin account. Its defaults are the column above. "Network" there is the holder's own Network, set by their sex (Section 4), read from their `network_assignments` as it stands now and stored on no role row, so a correction of their sex (Section 4) moves it, and ends their sessions so that no screen goes on showing the old Network. Wherever this section says a `NETWORK` grant covers a target, this role's default covers it on the same terms and at the instant that target carries; a holder with no Network covers nothing.

**It is held alone, and outside the tree.** An account holding `NETWORK_ADMIN` holds no other role, which partial unique indexes over `account_roles` enforce by pairing it with each of the other four. The form creates the Person it gives the role to, so nobody who has held a place in the tree or a Cell comes to hold it that way (a Network Admin is refused a merge touching such a record, decision 0519; whether the Admin may make one is recorded as open in `CLAUDE.md`), and a Person holding it is refused, `INVARIANT_VIOLATION`, as the subject or the leader of a pastoral assignment, as a Cell's leader and as a Cell's member. So they have no disciples and no DCC line, are outside the pastoral tree (Section 5), and are in no count of people (decision 0339). Nobody is upline of them, so Section 5 invariant 4 asks nothing of them and exempts them from nothing.

**What the column gives is narrowed by domain checks**, each refused `SCOPE_DENIED` because each concerns the actor's authority over the target, but for a merge, whose limits are listed with its other refusals and answered `INVARIANT_VIOLATION` (Section 3, decision 0519):

- **`accounts.manage` reaches only an account holding `LEADER` and no other role, whose Person is in their Network and is not a Network root** (decision 0470). They give such an account, resend its activation, send it a reset, change its email, end its sessions, and disable or re-enable it. Any other account is neither listed for them nor touched, their own included; their own password, email and sessions are their own to change, as anyone's are (Section 6).
- **`roles.manage` reaches only *Full view* on such an account.** *Approves Cells* and *Moves people* need it at Whole Church, and clearing Full view while either is on is refused, so that a tick only the Admin gives is only the Admin's to remove; the Admin clears those first.
- **A Person holding `SENIOR_PASTOR`, `ADMIN` or `NETWORK_ADMIN`, and a Network root with or without an account, is read and never changed.** A Registrar account's record (`REGISTRAR`) is not read at all by anybody not holding `ADMIN`: it answers `NOT_FOUND` where their scope would otherwise admit it, and is refused as any person outside their scope is where it would not (Section 29, decision 0499). No edit, archive, restore, move or merge into them reaches them (decision 0519). A move reaches the person moved: a Network Admin moves a person to their Network's root, and away from that root to another leader (decision 0472). Nor are they added to or removed from a Cell as a member; a closure, or the approval of a request, still decides for every member, such a Person included, and a Cell such a Person leads is a Cell like any other (decision 0473). Their own basic details are the one exception, and only for their own Person. `GET /api/v1/people/{id}` answers `read_only: true` for such a record read by a Network Admin, so its page offers none of the four. Nor do they place anybody under an administrator who holds no pastoral assignment (owner ruling of 2026-11-11, decision 0471): that stays with a Whole Church holder, and whether such a Person may be given disciples at all is recorded as open in `CLAUDE.md`.
- **A Network root's own DCC line stays with the root and a Whole Church holder, and their own SUYNL, Training and Conquest with another actor whose confirming grant is Whole Church**, nobody filing their own (decision 0280, Sections 27 and 28). What a root or an administrator in the tree owes for other people is another matter: a root's 12 on a Sunday, whether or not the root holds an account, and the meetings of a Cell they lead, are recorded and corrected by a Network Admin on their behalf while the week is open, as by the Admin (Sections 9 and 14). Whose line a Network Admin records is decided by the Network the person is in now: somebody whose sex is corrected while a week is open has that Sunday recorded by the Network Admin of their new Network, and not by the one they left (owner ruling of 2026-11-12, decision 0474). No screen leads the new Network's Admin to that line, its checklist belonging to a leader of the other Network.
- **What a leader owes for a Person in the tree who holds an `ADMIN` account is recorded like anybody else's** (owner ruling of 2026-11-12, decision 0475). Their DCC line, their SUYNL lessons and their Training graduations are their pastoral leader's records about them, so a Network Admin records and corrects them on that leader's behalf, while editing, archiving, restoring and moving that Person stay refused. A Network root stays as the bullet above leaves it, whatever account the root holds.

**What the column withholds stays with the whole-church Admin**: correcting sex, a Title, backdating and every closed week, church-wide settings and so the Encounter dates, and the Audit Log. Who opened a record stays too, its route needing `accounts.manage` at Whole Church. So do two things decided by the `ADMIN` role or a Whole Church scope: the reason `CREATED_IN_ERROR` and the tree import. **Direct creation of a Cell is theirs too, for a leader of their own Network** (decision 0492), on the Admin's terms: only while initial encoding is open (Section 2), and never for a leader who is a Network root, a Senior Pastor or an administrator, whom the Admin alone makes a Cell Leader. Every record they file for a leader is recorded as on behalf (Section 14). They hold no `cell.request_leadership`, so outside that a new Cell or a new leader reaches them only as a request to decide; *Approves Cells*' refusals concern an approver's place in the tree and have nothing to bind. A move between two branches waits for the two Primaries to agree outside the application, as the Admin's does, and nothing records that agreement. The Admin's alert emails (Sections 6 and 8) are unchanged, and a Network Admin receives none.

**One route round the second party is accepted** (owner, 2026-11-11). Starting a Leader account over at a new address (Section 6) would let a Network Admin send a request as that account and approve it as themselves, which Section 10's rule, comparing accounts, does not see. The Admin could always do this. It is not silent: the old address is told, the Leader is locked out, and each step is in the audit log.

### Capability and Scope are independent grants

Authorization is expressed as two independent dimensions that combine to form Access:

- **Capability** — the action a user may perform, named by one of the identifiers above
- **Scope** — what data a capability applies to, e.g.:
  - `OWN_SUBTREE` — the actor's pastoral subtree, including the actor
  - `SUBTREE_EXCL_SELF` — the same, excluding the actor
  - `NETWORK` — one Network, named on the grant
  - `WHOLE_CHURCH`

The four scope values are a closed enumeration. A guard cannot fail closed against an open one, so do not add a fifth without amending this specification.

`SUBTREE_EXCL_SELF` is used by `cell.request_leadership`, and by `cell.approve_leadership` on an account ticked *Approves Cells* (decision 0352), where the object the scope is about — the prospective leader — is also the one object the actor may not be (Section 10). A handover carries a second object, the Cell, and that one is a domain check rather than part of the scope, on the rule below. Everywhere else `OWN_SUBTREE` includes the actor, deliberately — a leader edits their own basic details and records the attendance they owe. Where a rule forbids acting on oneself the prohibition is a domain check rather than a scope value — whether or not the grant must still reach oneself as a *source*, as it must for pastoral reassignment (Section 5 invariant 4). Neither capability is an exception to that: its scope value is chosen to match the prohibition and does not enforce it, for the reason given under *How grants are held* below.

Scope resolves against a target. Where the target is a Person, it resolves through their pastoral position; **for a read capability, a record merged away resolves through the record kept** (decision 0408), since the merge ended its own position, so its read-only page, and a report naming it as leader, open for whoever may read the record kept. No write is authorized through the record kept, and each route writing a Person or an account refuses a merged one itself (`INVARIANT_VIOLATION`), a Whole Church holder passing every scope check. Where it is not:

- a **Cell**, a Cell meeting, a membership or a leadership resolves through the Cell's leader **as of the period being viewed**, falling back to its last leader where the Cell is closed. A closed Cell keeps its history and its roster visible to the leader who led it (Sections 10 and 15), which resolving through a current leader it no longer has would prevent. **A person's current Cell, read from the person, is not this target** (ruling of 2026-09-15): it resolves through the person rather than through the Cell's leader (Sections 8 and 10)
  - **A closed Cell has one exception, and it is not the fallback above.** The rule below is that a write is acted on now and resolves through the Cell's current leader — and a closed Cell has none, so every write against one resolves through nobody. The exception is **recording or correcting a Cell meeting whose week is still open** (Section 13, decision 0335), together with the meeting-scoped roster read that write requires: those resolve through whoever led the Cell **on the meeting's date**. Nothing else does — not a membership, not a leadership, not a configuration change — and once the week closes, that too resolves through nobody and only Admin can amend
  - **Per record rather than per Cell**, which no other target in this list is, because the meeting carries the answer and the Cell no longer does. A Cell handed from A to B and then closed has meetings belonging to each, and resolving through the last leader would show A the task (Section 19) while denying A the write
  - **Within this exception, and only within it: where the meeting has a record, its scope resolves through that record's frozen `responsible_leader_id`; where it has none, through whoever led the Cell on the scheduled date** (ruling of 2026-09-02). An `ACTIVE` Cell is untouched by this and resolves through its current leader, whatever any record says — reading the record first would silently reverse the bullet below. The rule above is that "the meeting carries the answer and the Cell no longer does", and the frozen column is the meeting carrying it: Section 13 resolves it once, from the meeting's own instant, and nothing moves it afterwards. So the person who may correct a record and the person the record belongs to are the same person **by construction**, rather than by an argument that happens to hold
  - **That argument stopped holding the moment a meeting could be rescheduled.** Section 13's "on a closed Cell `actual_date` equals `scheduled_date`" is an inference about rescheduling a Cell that is *already* closed; it says nothing about a meeting moved while the Cell was `ACTIVE` and closed afterwards, which has an actual date and a scheduled date naming different days. Authorizing at the scheduled date would then let the leader of the scheduled day correct a record belonging to the leader of the day it happened, and refuse it to the leader it belongs to — the exact inverse of the coincidence this exception is justified by
  - **The date is still not chosen by the actor, and that now rests on a pairing rather than on a single rule.** `responsible_leader_id` is frozen at the first submission from the meeting's own instant, and **a first submission cannot carry `RESCHEDULED`** (Section 13) — so the instant it freezes is always the scheduled date, derived from the Cell's own schedule, and a later reschedule moves `actual_date` and never the frozen column. Both halves are load-bearing: an actor able to declare an actual date on a *first* submission could freeze themselves as the responsible leader and keep authority past the closure, which is the shape the rule below refuses
  - The bound is what makes this consistent with the rule below rather than an exception to it. That rule refuses authority resolved *as of an effective date the actor chooses*, because an actor could then reach back far enough to recover it. This bound is not chosen by the actor: it is one fixed, short, forward-moving window per week, set by the calendar, and it closes three Mondays after the week's deadline whatever anybody does. A leader recording the meetings of the Cell they led last week is not recovering authority; they are finishing the record the Cell existed to produce
  - **The capability decides which of the two rules applies, and not the HTTP method** (ruling of 2026-09-02). **Exactly three capabilities resolve as of the period being viewed** — `cell.view_subtree`, `reports.view_subtree` and `audit.view`, the *viewing* capabilities. **Every other capability resolves as a write**, through the Cell's current leader, whether the route it guards reads or writes. So `GET /api/v1/cells/{id}/meetings/{meeting_id}/roster` and the `POST` beside it give the same answer, and on an `ACTIVE` Cell that answer is the current leader for both. **`conquest.view_subtree`, `suynl.view_subtree` and `training.view_subtree` take that default** (ruling of 2026-09-23), so the list stays three and Sections 27 and 28 record the answer where their own capabilities are named. **They are called read capabilities and never viewing ones**, because this bullet's word for the three above is what Section 7's dated rule below keys on, and one word naming two sets is how that rule comes to be applied to a capability it does not cover
  - **Stated as a closed list of three with everything else defaulting**, on the same terms as the capability list and the scope values above, and for the same reason a guard needs: a rule phrased as two open lists cannot decide a capability that appears in neither. The first version of this ruling was two lists, and three of the four capabilities that guard a Cell-targeted route today fell in neither of them — `cell.manage_membership`, `cell.manage_configuration` and `cell.manage_lifecycle`; the fourth, `cell.take_attendance`, was named in its recording list. One of the three guarded a read that already existed, `GET /api/v1/cells/{id}/members`, until that route moved to `cell.view_subtree` on 2026-09-04; the three now guard writes only, and `GET /api/v1/cells/{id}/meetings` is the Cell-targeted read `cell.take_attendance` still serves. *The sentence recording the uncounted-figure failure below carried an uncounted figure of its own for one commit, saying "none of the capabilities that actually guard a Cell-targeted route", which is false of the fourth*
  - **It decides which of the two resolutions a capability gets, and nothing else.** In particular it does not touch the closed-Cell fallback in the bullet above, which governs every Cell target whichever class its capability is in. Read as though it did, the default would place a management capability on a closed Cell under "resolves through nobody" — which is neither what the bullet above promises nor what the system does, and is the reading a first version of this bullet invited by adding that the two resolutions "both fall back to the last leader on a plain Cell target". Whether that fallback survives for a *write* capability on a closed Cell is a question Section 7 answers twice and not identically, and it is recorded as open in `CLAUDE.md`; the last bullet of this list takes the second-object half of it and leaves the rest open
  - **The default is chosen because it is what every Cell-targeted route on an `ACTIVE` Cell already does**, and not because it is the narrower of the two. It is not narrower: on an `ACTIVE` Cell that has changed hands the two resolutions name different people rather than one being a subset of the other. What the closed list of three buys is that a capability added later cannot fall between the rules, which is the failure this bullet was written to fix
  - The roster read is guarded by the capability that records, deliberately and for the reason given above. Having tied its *capability* to the write it serves, resolving its *scope* by the other rule would make one route ask two questions and answer them differently. The method is the wrong discriminator in any case: a `GET` that prepares a write is that write's pre-flight, which is what "the meeting-scoped roster read that write requires" already says. That is the argument for this rule rather than a derivation of it — the general discriminator is added here, and was not previously implied by anything in this list
  - **Nothing becomes unrecordable, which is what makes the strict reading safe.** On an `ACTIVE` Cell handed from A to B, a meeting held under A resolves through B for the roster and for the submission alike — B files it, and Section 13 freezes its responsible leader to A, so the record exists and rolls up to the right person. What A is refused is a *view* of a past period, and that is what a viewing capability is for; it is not what the capability that records is for
  - **The clause above governs an operation whose target is the closed Cell, and a second object a request names is not one** (ruling of 2026-09-21). Where a request's target is a Person and it names a Cell besides — Section 10's second-object rule, which a handover and a restart both carry — the scope check on that Cell is a read of who led it, and it resolves by the base bullet above, falling back to the last leader where the Cell is closed. So a restart is requested by a leader upline of the person who led that Cell (Section 10). **It is a narrowing of the clause rather than a reading of it**: the clause reasons from the capability's class, and this says the operation's class is what it is about. **What the operation's target is, is the whole of the test** — not whether the Cell changes, which would reach further than this rule does. `GET /api/v1/cells/{id}/meetings` has the closed Cell as its own target, so the question the bullet above records stays open for it, in both its halves: the admission, and whether that admission survives the month's window shutting
- a **DCC event** is church-wide and resolves through nothing; the endpoints on it are scoped by the people they return, so a roster or a submission covers only the requester's own authorized people (Section 9)
  - **The guard is therefore given the actor as the target**, and the restriction to those people is a check in the owning module. "Church-wide" invites the Whole Church target and that reading is wrong: it would deny every Leader holding `dcc.take_attendance` at own/subtree, which is every leader who records DCC. The actor target passes because `OWN_SUBTREE` includes the actor, and it leaves the decision that matters on the people rather than on the event. This is the shape `GET /api/v1/people/duplicate-candidates` already uses for a church-wide read whose scoping is done by what it returns
  - **One route on a DCC event names a leader as well, and is guarded against that leader** (ruling of 2026-10-05, decision 0313). `GET /api/v1/dcc/events/{id}/leaders/{leaderId}/roster` requires `dcc.take_attendance` and `dcc.submit_on_behalf` against the named leader, resolved now (decision 0186), and returns only the people the actor holds under `dcc.take_attendance` now
- an **Account** resolves through its Person
- a **report scope selector** is itself the target: a request for a scope the actor does not hold is `SCOPE_DENIED`, never silently narrowed to what they do hold
  - **A `NETWORK` selector is covered by a Whole Church grant, or by a `NETWORK` grant naming that Network, and by no subtree grant at all** (ruling of 2026-09-07). That last clause is not a separate rule and does not depend on anybody actually being unplaced: a `NETWORK` selector names **no Person**, so there is no containment for a subtree grant to be tested against, and Section 20 makes a Network's population its *membership* rather than any subtree. *An earlier version argued it from the residual — that a root's subtree "still excludes" one — which is a fact about the rows on a given day: with nobody unplaced a root's subtree and the Network's membership coincide, and the argument would evaporate while the rule stayed right. Admitting a subtree grant would then make an authorization answer depend on whether somebody had been encoded and not yet placed, which is the reasoning this section refuses everywhere else.* Both Senior Pastors hold Whole Church (Section 4), which is what makes the two Network selectors Section 17 offers them work, and a Network Admin's role default covers their own Network's selector (decision 0469)
  - **It resolves as of the period being reported** (ruling of 2026-09-05), which is the capability rule above applied to the one target that had no instant — `reports.view_subtree` is named there and the selector's instant was not. An open period resolves at the same instant a closed one does — the period's final millisecond (ruling of 2026-09-07). *This section said "as of now" until then, repeating the half of Section 20 that its own neighbouring sentence contradicted.* So a leader may read October's figures for a downline leader who left their subtree in November, and may drill into them: the total is computed from the October tree and already contains that leader's people, so authorizing undated would show a figure while refusing the breakdown that explains it, against Section 20's additivity — on the actor's own screen rather than in the arithmetic, since the identity still holds and what breaks is the actor's ability to see one of its addends. Historical visibility follows historical responsibility, which is this section's own reason, given in the base bullet above where a Cell target "resolves through the Cell's leader **as of the period being viewed**" and cited there to Sections 10 and 15. *A first version cited those two sections as giving the reason. They do not: §10 says a closed Cell's recorded attendance and prior reports are unaffected and gives no visibility rule, and §15's only closed-Cell provision is the attention list, which is bounded by the submission window and justified by a recording obligation rather than by historical visibility. It also cited the closed-Cell **fallback**, which is the undated half of that bullet, where the dated half is what carries this.*
  - **It resolves through the pastoral tree in force at that instant, and never through Section 20's placement graph** (ruling of 2026-09-06). The two are different graphs and the placement graph is strictly wider: it exists so that a report's totals sum, placing a person with no open assignment at the period's end by the last one they held, and continuing the chain past a leader who left. Section 20 requires the condition that widens it to be **surfaced on an attention list** as a gap needing repair, so reading the same fact as a grant of visibility would turn a defect into a licence — a leader could read the figures of somebody whose only connection to them is a chain through a person who left years earlier, which Principle 5 refuses. **The wider graph computes and the narrower graph authorizes.** What that costs is accepted and stated: an aggregate may cover people the actor could not reach one at a time, which is tolerable exactly while the report discloses no identity. A per-person view is a different question and is not settled by this.
  - **A `CELL` selector resolves through the Cell's leader in force at that instant, and where the Cell holds none there, through its last leader** (ruling of 2026-09-07). The base Cell bullet above is the only sentence in this section that says what a Cell resolves *through*; this bullet has only ever supplied an instant, because `LEADER` names its person and `NETWORK` names none. So the two are read together rather than chosen between, and the closed-Cell fallback reaches this target as it reaches every other Cell target. **The fallback fires only where the instant finds nobody** — after a closure, in the period a closure falls in, and before the Cell existed — so a **handover** never invokes it: each past period resolves to whoever held the Cell at that period's end. **That answer was confirmed deliberately rather than left incidental** (ruling of 2026-09-10), against the argument that Section 13 and decision 0187 settle the structurally identical question one unit down — which leader a meeting on the handover day belongs to — as the **outgoing** one. The two do not conflict, because they are asked at different granularities: a meeting has a date of its own, and 0187’s reason is that attribution must not depend on when the record was entered, while a period has no date of its own but two ends. Resolving it at its final instant is a choice of end rather than a choice of clerk, so that reason does not reach it, and carrying it upward would resolve a period through whoever held the Cell when it *began* — the mirror-image loss rather than an improvement. The period a closure falls in is what makes this worth stating: Section 12 says a Cell "closed part-way through a month has fewer" scheduled meetings "and that is not an anomaly", so that month is reportable and holds real recorded attendance, and resolving through nobody would withhold it from the leader who recorded every row of it. **A `CELL` selector names a Person once resolved, so a subtree grant covers it** where that leader is within the actor's subtree at the same instant, and a `NETWORK` grant covers it where that leader's Network at that instant is the granted one — the `NETWORK` selector's "no subtree grant" clause above rests on naming no Person at all and does not reach this. A Cell that does not exist resolves through nobody, so **every grant narrower than Whole Church** refuses it exactly as it refuses an out-of-scope Cell. A **Whole Church** grant covers a selector before the target is read at all, so it reaches the existence check rather than this bullet's resolution — which was never this bullet's rule failing but the open question about a selector naming somebody who does not exist, arriving at a second target kind. **It is settled by the *selector naming nobody* bullet below** (ruling of 2026-09-17), which binds this target kind on the same terms: a Cell that does not exist answers `NOT_FOUND` to a Whole Church grant and the same `SCOPE_DENIED` as before to every narrower one
  - **A selector whose identifier names no Person or Cell answers `NOT_FOUND`, and scope is resolved before existence is consulted** (ruling of 2026-09-17). *Not the `NETWORK` selector, which names no Person by design and is governed by its own bullet above; this is about an identifier that refers to nobody.* A report is a figure about a subject, and where there is no subject there is no figure: a well-formed identifier that names no Person — `NIL_UUID` included, which this application hands over everywhere else precisely so that a request refuses — answers `NOT_FOUND`. **The ordering is the rule and not an implementation detail.** A grant narrower than the selector keeps receiving the refusal it receives today whether or not the identifier names anybody, so that each actor gets one consistent answer and which one they get is decided by their own scope rather than by the record — which is Section 22's rule for a Cell, applied to the one target kind it had not been read against. *A draft grounded this on closing an existence oracle, which Section 22 refutes for this target kind in terms: "People are not such a case: Section 8 already discloses minimal identity church-wide by design."* It binds a `CELL` selector on the same terms, because one silence in two places is one rule. `GET /api/v1/people/{id}/pastoral-path` already works this way and says why in its own comment; this states it as the rule the next such route follows. *`VALIDATION_FAILED` was refused: the request is well formed and names nobody, which is a different thing from malformed, and Section 22 keeps that code for a request's shape rather than for what it refers to.* **The Pending lists' `?leader_id=` follows the same order** (ruling of 2026-10-19, decision 0370): a leader outside the reader's `cell.view_subtree` or `dcc.view_subtree` scope now is refused `SCOPE_DENIED` whether or not they exist, and one inside it who names nobody, a Person absorbed by a merge included, answers `NOT_FOUND`, as a selector does.
  - **A `NETWORK` grant resolves through `network_as_of` at the instant the target carries** (ruling of 2026-09-07). For this target that instant is the one the selector itself resolves at, so a grant naming the Men's Network covers a leader who was in it **at that instant**, whoever they are today. Not "at any point during the period": a leader who moved Network mid-period is covered by the grant naming the Network they held at the instant, and not by both. That is the same single-instant rule the subtree walk beside it uses, and it holds whichever instant that is — which is the period's final millisecond whether the period is open or closed (ruling of 2026-09-07). *Until that ruling this clause said there was no settled answer to inherit for an open period, because Section 20 stated two — and it was right to decline: the Network axis follows the subtree axis to whatever instant it resolves at, and nothing about Networks turned on which.* Section 4 states the reason the history exists in these terms — "every Network-scoped report for a closed period depends on that answer" — and resolving the subtree dated while resolving the Network undated would have made the two axes disagree about one request. A Network unknown at that instant covers nothing: `network_as_of` answers null before the person was encoded, Section 4 is deliberate that nothing is inferred from before then, and the comparison therefore refuses rather than guesses. *This replaces an earlier ruling of the same day, which refused such a grant outright on the ground that no dated Network resolution existed. One did — `network_as_of`, already called from three modules — and that ruling's own text said so while this section said the opposite.*
  - **The walk runs outside the report's own transaction** (ruling of 2026-09-06). Authorization is decided before the reporting transaction opens, on the pooled connection every other guard in this system uses, which is what keeps the third clause of Section 24's isolation exception true. Deciding scope from the snapshot the figures are computed in would be that section's *lock-then-decide* staleness with the lock removed. The cost is that the guard and the figures read at two instants, and it is stated in both directions. For a closed month both resolve against fixed history and cannot differ except under a **concurrent backdate**, which is left as a residual — Section 20's invalidation list governs when a *stored* figure is recomputed and does not make two live reads agree. For an open period a person moving **under** the selector after the guard ran was already within the actor's reach through that selector, while the selector itself moving **out** of the actor's subtree returns figures to an actor no longer authorized over it, bounded by one request. Neither is a statement about what a subtree scope means generally; both are properties of deciding before the transaction opens.
  - **This moves no write.** The rule below — authority resolves through the current leader, and a write carrying an effective date other than now is still authorized now — is untouched, and it is what stops privilege being reclaimed through a date field. A viewing capability confers no write, `read_only` is valid on it, and a reported period is one that already happened rather than a date an actor picks to act at.
- an **audit entry** resolves through its target
- a **setting** is Whole Church only, and is never in scope at any narrower value

**A write that writes nothing owes no *amendment* capability, and the confirmation it returns is accepted as a disclosure** (ruling of 2026-09-03). A submission matching what is already stored is not an amendment — Section 9 states both the rule and the reason, "there is nothing here to overwrite" — so it does not require `cell.correct_subtree` or `dcc.correct_subtree`, while one that differs does. An actor holding the recording capability and not the correction one therefore learns one bit: whether the record they sent is the record that is stored.

**That rule binds a submission that lost a race, and it binds both domains** (ruling of 2026-09-04). A first submission whose writer lost to another and whose contents **differ** from what was committed is answered a conflict carrying the stored figure and the name of the account that recorded it. *This read "which neither roster publishes to an actor holding only the recording capability" until 2026-09-09; the Cell roster now publishes the marks that figure is derived from, and the DCC roster always published its own. What keeps the ordering right is the rule above rather than a claim about which routes exist.* So the amendment capability is decided before that conflict is built, on the disagreeing branch, in the Cell domain and the DCC one alike. **On that branch only**: a loser carrying what the winner recorded wrote nothing, is answered `RESOURCE_BUSY`, and owes no amendment capability by the rule above — checking it there would refuse `403` what the identical body answers `201` sequentially, and Section 22 stores a 4xx against the idempotency key, so a conforming retry would replay that refusal for ever.

**The amendment capability and nothing else.** Every other capability the write owes is decided before the record's **contents** can change what the caller is told, and must be: an on-behalf capability governs whether the record is the actor's to touch at all, which is not a question about its contents.

*Stated over what the caller is told rather than over what the code reads, and that is the rule rather than a gloss on it.* What must not happen is a refusal, a success, or a status code that differs according to the contents before the capability is decided. Reading them earlier is permitted, because the amendment capability is decided **by** the contents and they have to be in hand for it.

*The two paths differ here, and the difference is why the rule is stated this way.* The **Cell** path reads no attendance until after the on-behalf check — it obeys the older, stronger form of this sentence and still does, which the paragraph below says in terms. The **DCC** path loads the event's live records in one query before the per-line loop, so the read-order form was never expressible for it without forbidding a batch read that discloses nothing. *A version of this sentence claimed no implementation obeyed the stronger form. That was true of DCC and false of Cell, and the next paragraph refuted it four lines later — the fourth restatement of one sentence in four commits, and the third to be introduced by the fix for the last.* Ordered the other way the *success* answers what the refusal was withheld to protect, which is a defect this specification has now been given twice — and it is why `dcc.submit_on_behalf` is required of an unchanged line while `dcc.correct_subtree` is not.

**"Contents" means the per-person attendance figures**, and the word is defined here because the sentence above turns on it. A meeting's own status, version, submitter and submission time are not contents in this sense; who was marked present is. Stated as "before what is stored is read" for one commit on 2026-09-03, the rule was false of both implementations — the Cell path reads the meeting row and refuses a status change with `current_status` in the body, and the DCC path derives a line's outcome from the stored record, each of them before the on-behalf check.

**Both implementations obey it, and the DCC one did not until 2026-09-03** (ruling of that date). `cell-meetings.service.ts` refuses the status change, then decides `cell.submit_on_behalf`, then reads `cell_attendance.present` — contents last, as stated. One refusal is decided after both checks rather than before them: a first record saying the Cell did or did not meet against one recorded the other way decides `cell.submit_on_behalf` and then the amendment capability before it is refused as a status correction, because an actor who may not correct is answered `ALREADY_RECORDED` there (decision 0394). `DccAttendanceService.writeWithin` derived a line's outcome from the stored `present` and refused a `CREATE` carrying a `correction_reason` **before** `assertMayRecord` decided `dcc.submit_on_behalf`, so one request answered `409` where the person had no live record and `403` where they had one. The refusal now runs behind the on-behalf check and the pair is gone.

*Deriving the outcome beforehand is not a violation, for the reason the rule itself now gives: nothing the caller is told depends on it until the capability has been decided.* The alternative considered was writing DCC an exception into this section, and it was rejected — nothing distinguishes the domains here, since the question the ordering protects is answered by whether the person is on the actor's checklist, which depends on nothing stored about the record. An exception would have rested the guarantee on which grants happen to be issued, which is the thing the ordering exists not to do.

*Two earlier versions of this paragraph were wrong in opposite directions, and both are recorded because the second was written while correcting the first: one claimed every implementation obeyed the rule when DCC did not, and its correction described the violation as an open question about safety rather than as a violation.*

**The Cell path is safe on a ground that is checked rather than assumed.** What its early refusals actually expose is the meeting's **status** — `current_status` on the status-change refusal, and the bare existence of a record on the others. The stored `version` reaches an actor through the no-op success, which is *after* the on-behalf check, and through the `RESOURCE_BUSY` a lost race answers, which carries `current_version` and is deliberately not gated on the amendment capability — an agreeing submission writes nothing and owes none (Section 22). A third is decision 0394's answer to a first record beaten by somebody else, sent to the actor who lacks the amendment capability, which carries `current_version` and nothing else. `submitted_by` is never returned by the write at all. *A version of this sentence said "only through the no-op success", which the lost-race answer made false the day it was written; the paths are named now, and all of them are covered by the roster read below.* `GET /cells/{id}/meetings/{meeting_id}/roster` hands the same actor the status, the version and the submitter under an *identical* capability and target declaration — so it covers what the refusals expose with room to spare, and the margin is stated rather than left as a claim that the two sets are equal. If that read is ever given a viewing capability of its own, the two routes stop admitting the same actors and this has to be re-derived rather than inherited. `test/unit/capability-scope-resolution.spec.ts` asserts the two declarations are identical, so the change that separates them reddens a test instead of quietly widening what a refusal answers.

**That is a Cell argument and does not transfer, which is why DCC needed its own.** A version of this paragraph asserted the Cell ground over both paths on 2026-09-03 and was wrong to: a DCC event resolves through the people a route returns rather than through its declaration (above), so the identical declaration on the DCC roster and submit routes establishes nothing about which people each reaches. The roster walks the actor's checklist; the submission reaches everyone they hold `dcc.take_attendance` over. What makes the DCC ordering safe is the ruling above — the on-behalf check runs first and refuses identically whatever is stored — and not any property of its declarations.

**For a Cell meeting** it is accepted rather than closed, and the bound **was** why — was, because the paragraph below retracts it and says what the acceptance rests on instead. The submission must name every member of the meeting exactly once (Section 13) and the answer covers the whole set with no per-line detail; **while nothing else published the marks**, it followed that recovering N people's attendance **cost** 2^N submissions rather than N. *Two premises, and the one that died is the second. The submission's shape is the first and is unchanged, which is why the conclusion is past-tensed on the loss of the other rather than on any change to the route — and two earlier attempts each drew it from premises that do not yield it: one scoped the conclusion to the submit route and past-tensed it together, where through that route the cost is what it always was, and one past-tensed the unqualified conclusion while stating the shape alone.* *The domain is named because that shape is a fact about a Cell submission and never held for DCC, which the bullets below give its own ground; an unqualified "it" here asserted the bound generally and is withdrawn by the DCC bullet below that names the domain.* And every actor who reaches it holds the capability that records this record and may overwrite it outright by holding one more, or two where the meeting is another leader's (decision 0322) — which is a ground in its own right, one of the two decision 0191 has left, and is untouched by the bound going.

**What would change this is a route that reads per-person attendance, and the answer differs by domain.** This paragraph said "No *Cell* route does" until the ruling of 2026-09-09, and **`GET /api/v1/cells/{id}/meetings/{meeting_id}/roster` now carries each member's mark**, so the 2^N bound above is gone. **Two acceptances had to be told apart once it went, and only one of them needed new grounds.** The bit the paragraph above accepts — whether the record you sent is the record that is stored — **survives** rather than being re-derived: decision 0191 gave it three grounds, the bound was one, and the other two stand untouched and pre-date the withdrawal. Neither is a cost argument: the actor is not a stranger to the record, and refusing an unchanged submission tells a leader they may not alter what they did not alter. **Publishing the marks is a second acceptance, and it is the one re-derived here**, on the three grounds below, rather than inherited — which is what the withdrawn sentence asked of the first surface to do this. *Reading the two as one acceptance is what produced a summary sentence that was written three times and refuted three times before being deleted: the three grounds below are the roster's and were never the bit's.* *The meeting resolves through its **current** leader on an `ACTIVE` Cell and through the frozen responsible leader only on a closed one whose window is open, as the bullets above state; a first version of this re-derivation named the frozen leader unconditionally.*

**The first ground is why the field exists at all, and it is not a disclosure argument.** Withholding the marks is destructive rather than neutral: this specification requires a `HELD` submission to carry **the whole roster** (Section 13), so a correction screen that cannot read them renders every member unmarked and the submission overwrites every other member's mark with a blank one. That is a leader correcting one person and silently erasing the rest.

**The second ground is that the route admits exactly the actors the submission does, and it stops there.** The roster and the submit route carry an *identical* capability and target declaration — `cell.take_attendance` against the meeting — and `test/unit/capability-scope-resolution.spec.ts` asserts that identity, so the change separating them reddens a test. **It does not follow that every actor who may read these marks may change them**, and the unqualified claim was written here once and is withdrawn: correcting a record that already stands needs `cell.correct_subtree`, so an actor holding only `cell.take_attendance` now reads a figure they may not write. This section had already made and withdrawn exactly that overstatement for DCC, four paragraphs down, and the Cell paragraph reintroduced it.

**Third, it publishes no per-person `version`**, which is where the DCC answer and this one part company. Section 14 makes a DCC record's unit `(dcc_event_id, person_id)`, so that domain *must* publish a per-person version or no client can correct anything; a Cell submission carries the **meeting's** version and `cell_attendance.version` is never compared (Section 14; rulings of 2026-08-31 and 2026-09-03). A per-person version here would be a number the client must not send back, offered beside the fields it must.

**What is given up, exactly.** Before this, an actor authorized to record a meeting could recover N members' marks only by 2^N submissions; now they read them, and that includes the actor who may not change them. The route reaches no new person — the declaration is unchanged — so what widened is what a reader already admitted may learn.

**Which capability reads the marks is settled: `cell.take_attendance`** (ruling of 2026-09-15). The capability-boundaries list above once named `cell.correct_subtree` for the roster as well, which left this section disagreeing with itself and with the route; it now names that capability for the correction alone. Carrying `record` only for an actor holding `cell.correct_subtree` was set out and not chosen: it would change what the API gives an actor the route already admits, for a case no role default produces, and it would present a recorded meeting as names with nothing against them. It is decision 0194's reason for the DCC roster, applied to this one.

**For DCC the figures are published deliberately, and that is not a disclosure to be closed** (ruling of 2026-09-03). `GET /api/v1/dcc/events/{id}/roster` returns each person's `present`, `version` and `recorded_at`, under `dcc.take_attendance` — a recording capability, and one this specification does not permit to be granted `read_only`. Three grounds, in the order of how much they rest on:

- **The `version` is not discretionary.** Section 14 requires a client to submit the version it read, and makes a DCC record's unit `(dcc_event_id, person_id)`. A per-person surface must therefore publish a per-person version, or no client can submit a correction at all.
- **The bound the Cell case rested on does not exist here, and no longer exists there either.** DCC is recorded and answered per line, so an actor could recover N people's figures in N probes rather than 2^N — the acceptance above would be worth very little in this domain, whether or not the roster published anything. Publishing is not what makes the figures reachable.
- **The figures are mostly the actor's own to write.** Section 9 makes a person's attendance their direct pastoral leader's obligation and says a submission is one leader's whole checklist, "so most of its lines repeat what is already recorded" — a leader who cannot see what is marked re-asks people already counted. *That a checklist is therefore prefilled is **inferred** from those two and stated by neither, and it is marked because the other two grounds are **checkable** and this one is a judgement about how leaders work. Ground one is decidable against Section 14, ground two against the shape of the route. A version of this aside said the other two were "quoted", which is the reverse of the truth: neither of them quotes anything, and this bullet is the only one that does.* *Mostly, not wholly: where a record exists and disagrees, changing it needs `dcc.correct_subtree`, so there is a figure such an actor may read and may not write. An earlier version of this sentence said "withholding it would protect a figure the same actor may write" without that qualification, which is true only of a record that does not yet exist.*

DCC is recorded per line with per-line outcomes, so no such bound ever existed there, and none is needed: the version is required to be published at all, and the figures are reachable in N probes whether or not the roster shows them. *This clause said "which none does today", of the whole system, and was false when written; a version that noticed left the consequence open and is now settled.* *A sentence stood here summarising which grounds the acceptance rests on. It was written three times and refuted every time — for asserting the dead bound in the present tense, for counting one enumeration while naming another, for naming one of the bit's two paths, and for placing the DCC grounds below itself when they are above — so it is deleted rather than written a fourth time. **The refutations are named rather than tallied against the versions**: an earlier form of this aside gave three grounds for three writings, and they did not correspond, one version having supplied two and one none. Each set of grounds is stated where it is argued: the roster's three above, the bit's two in decision 0191, and DCC's three in the bullets immediately above this paragraph.*

The alternative was refusing an unchanged submission without the correction capability, which closes the bit and costs a leader an honest resubmission — told they may not change something they did not change.

A capability without an explicit scope grant is not usable; a scope grant without an explicit capability grants nothing.

Senior Pastors (Bishop Oriel Ballano, Pastora Geraldine Ballano) receive Whole Church scope by role/policy, built in, on every capability their role carries — this does not require a separate Admin-issued grant. The one exception is visible in the catalog: `cell.request_leadership` is held at subtree scope by every role holding it, because naming oneself on a request is prohibited for everyone (Section 10).

`people.manage_pastoral_assignment` is a management capability, not a reporting one. Admin holds it per explicit administrative permission. A leader holds it at own/subtree scope, over their own pastoral subtree only, and only with *Moves people* (decision 0356). Senior Pastors hold it at Whole Church scope and may therefore reassign within either Network. A Network Admin holds it across their own Network (decision 0469). It is never conferred by a read-only reporting scope grant. The invariants governing its use are defined in Section 5, Changing a person's pastoral leader.

`settings.manage` governs the church-wide operational settings held by the system. It is Admin-only, at Whole Church scope, and every change is audit logged with its previous and new values (Section 21).

The settings it governs today are the verse on `Record` (Section 19, decision 0425), the Cell attention threshold (Section 15), from two to six whole months, three the usual, the initial-encoding phase flag (Section 2), the first Sunday the DCC calendar covers (Section 9), and two for attendance before the system (Section 9, decision 0521): whether a count may be set, which the Admin closes and reopens with a reason, and who may change a saved count. Each is one control for the entire church, which is why none is per leader and why all carry an audit trail; the verse only changes what every leader reads, and the others alter behaviour: a threshold change silently re-populates every leader's attention list, closing the encoding phase permanently removes Admin's direct-create path for Cells, and moving the calendar's first Sunday changes which months the generation command will fill.

**One setting is also written by a system action, and this is the whole of the exception** (ruling of 2026-09-11). The first Sunday the DCC calendar covers is set once by the scheduled generation command on the run that finds it unset (Sections 9 and 13, and the rulings of 2026-08-31), which holds no capability and has no interactive actor — Section 6 permits that null actor for exactly this case. It is audit logged as `setting.changed` like every other change, with its previous and new values, so the audit rule above is not weakened by it. **Nothing else is covered**: every other change to every setting, this one included, is an Admin action under `settings.manage`.

It also guards the Encounter seasons (Section 28, decision 0296), whose routes are the first to carry it. A season is a row of its own table in `training` rather than a keyed setting, so it is audited as `encounter_season.created` or `encounter_season.changed`, not `setting.changed`.

A setting is not a place to record domain rules. Anything that changes what a figure means, rather than a single operational parameter, belongs in this specification and not behind a control.

```text
settings
- key                 a fixed identifier, e.g. cell_attention_months
- value
- updated_by          null only for the system action that seeds the defaults
- updated_at
```

The key set is fixed by this specification, not open. Today it holds the Cell attention threshold (Section 15), the initial-encoding phase flag (Section 2), the first Sunday the DCC calendar covers (Section 9), the verse on `Record` (Section 19, decision 0425), and the two for attendance before the system (Section 9, decision 0521).

`records.backdate_effective_date` governs setting an effective date in the past on any effective-dated relationship: pastoral assignment (Section 5), Network (Section 4), Cell membership (Section 10), Cell leadership (Section 11), and a Cell's category and schedule (Section 10). It also governs amending attendance after its week has closed (Sections 9 and 13), and **closing a Cell with an effective date earlier than the current day** (Section 10) — neither of which is an effective-dated relationship — and **enrolling a student in a class as in it from its first lesson** (Section 29, decision 0524), so this is a list of what the capability reaches, not a rule from which the next item can be derived.

*A third was added on 2026-08-31 for creating a DCC event in a closed month, and removed the same day with the mechanism that needed it. Section 9's calendar command does not reach a closed week at all.*

A Cell closure was added on 2026-08-29, and its reason is not the one the relationship rows carry. Backdating a closure **erases the scheduled-meeting count a coverage line is read against**: Section 12 gives a Cell closed part-way through a month fewer scheduled meetings, so a closure dated to the first of the month leaves that month with almost none — and `0 of 4 meetings recorded` becomes `0 of 0` — the coverage line being the evidence that its leader reported nothing, and the backdated closure being what erases it. Not the denominator, which Section 12 defines as the meetings actually recorded and which is already zero for the leader this describes; the coverage line is the only artifact left when it is. That is the failure Section 13 is built to prevent, reached through a date field rather than through a status. Backdating a closure therefore sits with the operations that move totals for periods already reported, and not with the ordinary act of recording when something happened. It is Admin-only and always requires a reason. It is never granted to ordinary leaders, because backdating changes totals for periods that have already been reported (Section 3).

Being an Associate Pastor, or being part of a Senior Pastor's direct 12, does not by itself grant Whole Church or Network-level reporting scope. Pastoral hierarchy position and system authorization are separate concepts (Section 1, Principle 3). Any leader other than a Senior Pastor who needs reporting visibility beyond their own pastoral subtree must receive that scope through an explicit, Admin-issued grant.

Expanded reporting scope granted this way is read-only by default. It grants visibility into reports at the wider scope; it does not grant the ability to manage attendance, move people, change Cell assignments, or administer accounts outside the leader's normal authorized management scope, unless separate management-capability permissions are explicitly granted alongside it.

Example: an Associate Pastor may remain pastorally under Bishop Oriel while Admin separately grants DCC report visibility at Whole Church scope. This allows whole-church DCC report visibility. It does not allow that Associate Pastor to edit attendance, move people, change Cell assignments, or manage accounts outside their normal authorized management scope.

All permission and scope grants — creation, modification, and revocation — must be audit logged (Section 21).

#### An effective date does not move the scope decision

**"The period being viewed" is the period a request under a viewing capability is asking about. Everything else is acted on now, whatever date it takes effect at.** **A viewing request that names no period is asking about now**, and resolves through the Cell's current leader on the base bullet's terms, falling back to its last leader where the Cell is closed. It is a *dated* viewing read — one asking about a past month — that owes a resolution as of that period. **Stage 5's monthly report will be the first route that asks**, and the ruling of 2026-09-05 answers it for the one target that had no instant: a report scope selector resolves as of the period reported, above. *This sentence read "and no route asks one yet" until then.* The distinction is stated because it was previously enforced as though declaring a viewing capability were itself the trigger, which would have made `GET /api/v1/cells/{id}/members` owe a resolution for a period it never names (ruling of 2026-09-04). Authority resolves through the Cell's *current* leader; the relationship being recorded resolves as of its own effective date, because that is the period it describes. Two questions, two answers, and any write carrying an effective date other than now asks both.

**A collection is a target too, and one whose period dates its figures resolves its membership as of that period** (ruling of 2026-09-10). The trigger above is what the request *names*, not what shape the answer takes, so a route returning a list of Cells under `cell.view_subtree` and taking a required `month` is a dated viewing read exactly as a single-target read of the same month would be. Its membership resolves at **the period's final millisecond** — decision 0218's instant, adopted rather than a second one derived — so a Cell handed over after the period ended lists for the leader who oversaw the period, and not for the one who holds it today. Two things this does not do, both stated because each was assumed once. It does **not** give a mid-period handover to both leaders: that period resolves through whoever held the Cell when it ended, which is the same answer the base bullet gives a `CELL` report selector and the same one the current-state rule gave. And it dates **nothing beneath it**. Every detail route under `/cells/{id}` resolves through the Cell’s leader **now**, and each does so under a different clause of this heading rather than as a class: `GET /api/v1/cells/{id}/meetings` and the two meeting routes beside it carry a **recording** capability, which the rule above leaves undated whether the route reads or writes; `GET /api/v1/cells/{id}/members` carries this same **viewing** capability and is undated because it names no period; and the five `cell.manage_*` routes are undated as "everything else is acted on now". **So a dated collection can offer a row whose every detail route refuses the actor**, and the members route refuses under the very capability the index is granted on — which is why "an index and the route a row links to may resolve differently" is not a consolation here and is not offered as one. What that costs is a question of its own, recorded in `CLAUDE.md`, and it is not settled here. *The meeting routes are undated only while the Cell is `ACTIVE`; the closed-Cell exception above dates them to the meeting’s own date. A collection listing `ACTIVE` Cells cannot reach that, and the clause is named so the next reader does not take "undated" for a property of those routes.*

**A `NETWORK` grant follows that same instant, and this binds all three dated capabilities rather than the report alone** (ruling of 2026-09-07). A grant at Network scope covers a person whose Network was the granted one *at the instant the request is asking about*, read with `network_as_of`. Where the request names a period that is the period's instant; where it names none it is now, and `current_network` is that same read taken at now rather than a second rule. So `cell.view_subtree`'s undated route keeps the current Network, correctly, and the next dated route inherits the **rule** rather than having to rediscover the question. It does not inherit a mechanism: the dated read exists inside the report scope selector's own resolution, and every other target kind reaches an undated branch with no instant in reach, so a dated route at either of the other two capabilities has to supply one. A Cell-targeted dated viewing route is told so by `capability-scope-resolution.spec.ts`; an `audit.view` one is told by nothing, and owes that test a case when it arrives. *This section said earlier the same day that a Network grant of a dated capability covered no record, because no dated resolution was thought to exist. One did, and neither ruling had reached `main`.*

*This sentence said "a read" and "a write" until 2026-09-02, and for one commit it said that in the same section as the bullet declaring the method to be the wrong discriminator — so Section 7 defined the phrase by the split it had just stopped using, and the contradiction that ruling closed between Sections 7 and 13 was reproduced inside Section 7. The rule is unchanged; what moved is which word carries it.*

*The commit that repaired it said the two sat "eleven lines" apart. They sat fifty-one. The number came from the review that found the defect and was written into this specification without being counted, which is the failure this document keeps recording, committed in the act of repairing a different one.*

**One exception, a DCC line on the recorder's own checklist** (owner, 2026-10-28, decision 0397). Section 9 walks a Sunday's checklist through the tree as of the Sunday, so a leader may still be shown a person who has since been archived or moved to another leader; which leaders hold accounts is read as of the Sunday too (decision 0403), so a leader beneath given an account since leaves that Sunday's line with them. For a person on their own checklist for that Sunday, `dcc.take_attendance` and `dcc.correct_subtree` also reach them through the tree as it stood on the Sunday, so the leader who owed the Sunday records and corrects it while its week is open. This differs from an ACTIVE Cell, whose meetings pass to its new leader below: a DCC Sunday stays on the checklist the leader is shown for it, and Section 9 says a past Sunday's records remain with whoever was responsible then. It is keyed on that checklist and on nothing about the person's lifecycle or move, so a refusal tells nobody where somebody outside their scope sat on a past Sunday, and it is not a date field: the Sunday is fixed by the event. The week's window ends it for a leader, a closed week's amendment needing Whole Church (Section 9).

The direction is forced rather than chosen. A leader whose Cell was handed away yesterday holds no authority over it today, and resolving authority as of a past effective date would let them recover it by dating the action far enough back — privilege reclaimed through a date field, which is the shape Section 5 invariant 4 refuses through the org chart. A forward-dated write is the same rule from the other side: a schedule change takes effect at the start of the next month (Section 10) and is authorized by who holds the Cell when it is made, not by whoever may hold it then. Nothing is lost either way, because the leader who did hold the Cell, or who will, is not thereby entitled to act on it now.

It follows that a Cell closure backdated across a destination Cell's handover is scoped against the leader who holds that Cell today, and compares Networks against the leader who held it on the effective date. Those can be different people in different subtrees, and both answers are correct for the question each is asked.

### How grants are held

An account's effective authority is the union of two sources: the defaults of the roles it holds, and any capability granted to it explicitly.

```text
account_roles
- id
- account_id
- role               SENIOR_PASTOR | ADMIN | NETWORK_ADMIN | LEADER
- senior_pastor_slot 1 or 2 where role is SENIOR_PASTOR, null otherwise
- granted_by         null only for a system action, which is the first Admin account
- granted_at
- revoked_at         nullable
```

`SENIOR_PASTOR` is held by exactly the two Persons named in Section 4, and by nobody else. Section 1, Principle 6 names them, and the role carries Whole Church scope on `people.manage_pastoral_assignment` — and, since decision 0326, not on `people.manage_lifecycle`, which this sentence still listed until decision 0397, and since decision 0419 not on `audit.view`, the Audit Log being the Admin's alone — so this is a constraint the system enforces, not a convention it assumes. Granting it to a third account is rejected. An account holds at most one active row per role, **and at most one of `SENIOR_PASTOR` and `ADMIN` in total**. An account holding `NETWORK_ADMIN` holds no other role (*The Network Admin*, above).

An account's effective authority is the union of its roles' defaults, and Admin's set is a superset of a Senior Pastor's — so an `ADMIN` row beside a `SENIOR_PASTOR` one does not produce a Senior Pastor who also helps with administration. It produces an account holding every capability in the system, for which every exclusion this section writes for the role is void.

It is self-perpetuating, which is why it is a constraint rather than a caution: such an account holds `roles.manage`, so it can retain the pair and revoke anybody else's roles, and its own permission changes no longer involve a second party. It would also mask the identity check above — where the configuration is lost, that check refuses the `SENIOR_PASTOR` row and the account falls to nothing, and an `ADMIN` row beside it keeps the account at full authority so the control never bites, for exactly the two accounts it exists for.

**The cost is accepted rather than worked around.** Section 6 gives one Person one Account, so the two Senior Pastors cannot perform an administrative action at all: provisioning, a merge, a backdated record and a sex correction are each somebody else's to do. That is this section's own sentence — every permission change involves a second party — made true rather than aspirational, and the friction is the mechanism rather than a side effect of it.

**Enforced by a partial unique index**, not by a check in `auth`. The identity half above must live in the application because the database holds no durable representation of who the two Persons are; this rule has no such gap, since role combination is entirely inside `account_roles`. An index therefore decides it where the state lives rather than where a request happens to pass, and is what a `pg_restore --disable-triggers` still enforces. It is not quite unrepresentable, and the difference is worth knowing: a full restore builds indexes after loading, so a dump already holding the pair loads and then fails index creation — loud, and not the same as impossible. Any endpoint that grants a role answers `INVARIANT_VIOLATION` (Section 22) rather than letting the constraint surface as an unhandled error.

`LEADER` is outside the limit of those two. It confers strictly less than either governing role and carries none of the excluded capabilities, so an account may hold it beside one of them without escalating anything.

**The role row is one route to that authority, and an explicit grant is the other.** The role catalog above permits Admin to grant any capability explicitly, so a Whole Church grant of `roles.manage` reaches the same place with no `ADMIN` row and no uniqueness constraint violated — and invisibly to the identity check, which filters role rows and not grants. That route is closed for two capabilities and left open for the rest.

**`roles.manage` and `accounts.manage` are never held by an account holding `SENIOR_PASTOR`, by role or by explicit grant.** A grant of either against such an account is rejected, and so is a `SENIOR_PASTOR` row on an account already carrying one. An endpoint that issues a grant or a role answers `INVARIANT_VIOLATION` (Section 22) rather than letting the constraint surface as an unhandled error. No endpoint issues a capability grant at all today, and the one that issues a role does so only on an account created in the same transaction, which can carry no grants — so this is the contract the first endpoint to reach it owes.

**The stopping point is two rather than everything this section withholds, and what it withholds is not alike.** This pair is what makes the combination self-perpetuating: a holder can grant themselves the rest and revoke everybody else's roles, so the second party this section requires is present when the grant is issued and never again, and no Admin can undo it afterwards. `records.backdate_effective_date`, `people.merge` and `people.correct_sex` are withheld on a different ground, stated above — each moves totals for periods already reported — and each use is a single audited operation whose authority an Admin can still revoke. `settings.manage` is withheld by the table and argued nowhere above, and so is `cell.approve_leadership`, which a Leader account holds over its own branch only when an administrator ticks *Approves Cells* (decision 0352). `people.set_title` is withheld because a title is the Admin's to give (decision 0374), and each use of it is likewise a single audited edit.

So the others remain ordinary Admin-issued grants: explained, audited, revocable, and requiring a second party every time. Only the pair that removes the second party permanently is refused outright. **A capability joins that pair by amending this section**, which is where the argument for refusing it rather than auditing it has to be made.

**Enforced in both directions, and in two places.** The rule spans `account_roles` and `capability_grants`, so no index reaches it and the database half is a pair of constraint triggers: enforcing on grants alone would be walkable from the other side — grant first, add the role second — so whichever row arrives second is the one refused. Each path takes `FOR NO KEY UPDATE` on the account before it looks, because a deferred trigger sees only its own transaction's commit-time state and two concurrent transactions writing the role and the grant would otherwise each see nothing and both commit, which is the defect this section's own Senior Pastor cap was corrected for.

**And the grant is refused again where authority is assembled**, for the reason this section gives twice already: a constraint trigger is skipped entirely by `pg_restore --disable-triggers`, so a rule enforced only by one is a rule a restore can load straight past. A grant-making capability held by an account carrying a `SENIOR_PASTOR` row therefore contributes nothing, exactly as a `read_only` grant of a write capability does. Where nothing else the account holds carries the capability, a request needing it is refused `CAPABILITY_DENIED` — it is held at no scope, so `SCOPE_DENIED` would send an administrator to widen a scope that cannot exist. That qualifier is the same load-bearing one the identity check carries below, and for the same reason.

**It is worth being exact about what the qualifier leaves open here**, because the one other route to these two capabilities is an `ADMIN` role row, and this enforcement point does not touch role defaults. That pairing is refused by the index above — which is the strong enforcement — but that index is the one this section already concedes is "not quite unrepresentable": a full restore builds indexes after loading, so a dump already holding the pair loads and fails at index creation rather than at the write. An operator who carries on past that failure has an account whose `ADMIN` defaults still supply the capability, and no refusal follows. The role half rests on the index and on that failure being acted upon; only the grant half is refused twice. Unlike the identity check, this one reads the role **row** rather than an honoured role, so that the two enforcement points refuse the same states rather than nearly the same ones.

The cost is the same one the role limit above accepts, and it is the reason for that rule rather than a side effect: the two Senior Pastors cannot be handed grant-making authority even temporarily, and an unreachable Admin is answered by a second Admin account rather than by widening theirs.

The `SENIOR_PASTOR` two-holder cap is enforced in two places, because the two halves of *that* rule are enforceable in different ways. The **count** is a database constraint: there are two slots, a holder occupies one, and a partial unique index over the slot permits no second occupant of either. Revoking a row frees its slot, which is how a succession happens.

The slot exists so that an *index* enforces the cap rather than a check that runs. A constraint trigger counting active rows is skipped entirely under `pg_restore --disable-triggers`, so a restore could load a third Senior Pastor in silence; a unique index is enforced there. The slot number itself means nothing and is not an ordering: it is a seat, not a rank. **Which two Persons** hold it is checked in the `auth` domain layer, since the database holds no durable representation of who Bishop Oriel Ballano and Pastora Geraldine Ballano are, and inventing one — a flag on the Person, a reserved identifier — would make the two most consequential accounts in the church depend on a row somebody could edit.

**What the check reads is deployment configuration.** The two Persons are named to the application by their Person identifiers in its environment, validated when the process starts. Nothing in the database says who they are, which is the property the paragraph above requires.

What settles it is whether editing the source would be an **escalation for whoever can edit it**. A flag on the Person is editable under `people.edit_basic`, which an ordinary Leader holds over their own subtree. A `settings` row is editable under `settings.manage`, which is Admin's — and Admin deliberately holds neither seat, so a setting would let Admin name themselves into one and collapse the separation this section builds between `accounts.manage` and the two most visible accounts in the church. The environment is editable by whoever deploys the API, and that person already holds `JWT_SECRET` and can mint a session for any account that exists. Binding the seat to configuration hands them nothing they did not already have.

**It is enforced in two places, and the second is the one a restore cannot skip.** At the moment the role is granted, a request naming a Person who is not one of the two is refused with `INVARIANT_VIOLATION` (Section 22) — a rule about what may be recorded, whoever submits it, which is the distinction that section draws against `SCOPE_DENIED`. And when an account's effective authority is assembled, a `SENIOR_PASTOR` row whose account belongs to any other Person contributes nothing: no role default, and no exemption from the rules Section 5 decides by role rather than by capability.

The second is not redundancy for its own sake. The count moved from a counting trigger to a unique index precisely because `pg_restore --disable-triggers` skips a check that runs, and a check made only where the row is written is skipped by a restore in exactly the same way. The identity half therefore needs an enforcement point that every request passes through, not only the endpoint that writes the row.

**Which code such a refusal answers depends on which of those two consequences did the refusing**, and both follow one principle: the code names the half that failed.

Where the request needed a capability the row would have carried, and nothing else the account holds carries it, the refusal is `CAPABILITY_DENIED` (Section 22): the row contributes none of the role's capabilities at **any** scope, so `SCOPE_DENIED` would send an administrator to widen a scope that does not exist. The qualifier is load-bearing — an account holding a second role, or an explicit grant, keeps whatever that names, and is then refused on its own terms. That is the opposite of the rule below for a capability held at a scope covering nothing, and the two differ on exactly what those codes distinguish: a grant issued at a narrower scope than this section permits still *names* the capability, so it is held and only the scope is unusable, while a refused `SENIOR_PASTOR` row names nothing at all.

Where the actor holds the capability by any other route — another role's defaults, or an explicit grant at any scope that capability permits — and it is the withheld **exemption** that refuses, that is a statement about the actor's authority over a target rather than about what they hold, and it answers `SCOPE_DENIED`, exactly as Section 5 invariant 4 does for every other actor. Nothing here is a special case of that rule; the account simply no longer holds a role that rule exempts.

Where the configuration is what is wrong rather than the row, this means a real Senior Pastor is told they hold nothing while `account_roles` says otherwise. That is the accepted cost of failing closed, and what resolves it is the error the system logs at the refusal, which names both possible causes — a row that bypassed provisioning, and configuration that is unset or wrong.

**Where the configuration is absent the check fails closed, and the API still starts.** A fresh installation has to boot and run the initial import (Section 2) before either Person exists to be named, so this cannot be a value the process refuses to start without. Absent — unset, or blank — means no `SENIOR_PASTOR` account can be provisioned and any existing row confers nothing, and the process says so at startup.

**Anything else that does not name one or two distinct, well-formed identifiers stops the process**, and that includes a value which is present and names nobody. A bare separator is what a deployment template renders for an empty list, so it is among the likeliest ways this arrangement fails — and it *looks* configured, which is the whole of the distinction being drawn: a blank value and a missing one both read as "not set yet", while a typo strips both Senior Pastors of their authority just as silently and leaves nothing for a reviewer to notice.

**The value is read once, when the process starts.** Naming the two after the initial import, and a succession later, each take effect on the next restart. That is the one operational step between the import having created them and their holding the role, and it is written down because an operator who sets the variable and sees nothing change would otherwise conclude the check is broken.

**The free seat is read unfiltered**, because the index it has to agree with is. A row held by an account this rule refuses to honour still occupies its slot, and reporting that seat as free would offer a provisioning request a seat the insert then rejects.

**A succession is an amendment to Section 4 and a configuration change together.** Section 4 names the two Senior Pastors, so who holds the role is recorded in this specification and approved as any other change to it is. Revoking the role row frees the seat; the configuration follows the section. Neither alone moves a seat.

`granted_by` is null only for a role granted by a **system action**, which is the first Admin account and nothing else: there is no account above it to have granted it. Section 21 makes the same allowance for `audit_log.actor_id`, which has four permitted writers — the first Admin account, the DCC calendar command, since 2026-09-28 the command resetting an administrator's second sign-in step (Sections 6 and 9), and since 2026-11-01 the pause of a name after ten wrong passwords, which nobody signed in caused (Section 6, decision 0413). `granted_by` still has one, and the two allowances are no longer parallel. Every other role grant has an actor.

```text
capability_grants
- id
- account_id
- capability         an identifier from the list above
- scope_type         OWN_SUBTREE | SUBTREE_EXCL_SELF | NETWORK | WHOLE_CHURCH
- scope_network      nullable, required where scope_type is NETWORK
- read_only          defaults to true
- reason             required; a grant explains itself
- granted_by         required; an explicit grant is always issued by an Admin
- granted_at
- revoked_at         nullable
```

**Role defaults are specification, not data.** The role catalog above is the authority for what each role carries, and it is not editable at runtime. Changing a role default is a change to this document and a deploy, which is what keeps the catalog and the running system from diverging. `roles.manage` governs which roles and grants an account holds, and Full view and *Approves Cells*, which pick among the Leader default sets this catalog states, never what a role means.

**Every capability check names both halves.** The guard resolves a capability and a scope for the actor, then evaluates the scope against **the request's primary target** — the record being read or written. Neither half alone is sufficient, and an account with no matching row is denied: the absence of a grant is a denial, never a default allow.

**An endpoint that declares no capability is denied.** The capability and the target are declared on the endpoint, and an endpoint declaring neither is refused rather than allowed. This is what makes Section 2's structural enforcement real: forgetting the declaration closes an endpoint instead of opening it, which is the failure a busy afternoon actually produces.

Exactly two kinds of exemption exist, and each endpoint taking one names its reason where it is written:

- an endpoint reachable **without authentication**, which is a closed list: sign-in (both its steps, and setting up the second where Section 6 requires one), token refresh, the password reset and activation flows (activation's username suggestion included, decision 0337), confirming a new email address from the link sent to it (decision 0415), and the liveness probe. These have no token to present yet, are presenting the refresh token as the credential, or are presenting a link mailed to the holder as the credential. The probe answers only whether the process is serving and reads nothing belonging to the church
- an endpoint requiring **authentication and no capability**, because it acts on the caller's own session: reading their own claims, signing out, ending their own sessions, **and setting their own username and reading its suggestion** (ruling of 2026-10-13, decision 0337), **and changing their own password, the current one asked** (ruling of 2026-10-14, decision 0351), **and asking to change their own email address, the current password asked** (ruling of 2026-11-01, decision 0415), **and ticking that they read the Privacy Notice** (ruling of 2026-11-16, decision 0496), which records only that tick on their own account and takes no account from the request. **Or because it returns only records the caller's own account created: the Cell leadership requests they sent** (ruling of 2026-09-21), keyed on the caller's account and taking no identifier from the request. **Or because it reads the verse on `Record`**, the one setting every signed-in account is shown, which describes nobody (ruling of 2026-11-02, decision 0425); changing it still needs `settings.manage`

Beyond those requests, which carry what their sender asked, the decision on it, and the category and day of the Cell a handover or a restart named as they stood when it was sent (decision 0346), and the username suggestion and the refusal of a taken name, signed in or at activation, which read which names other accounts hold and nothing more about them (decision 0337, which accepts that a taken name shows an account exists), none ever covers an endpoint that reads or writes a Person, a Cell, attendance, a report, an account other than the caller's own, or a setting other than reading the verse on `Record`. Adding an endpoint to the unauthenticated list is an amendment to this section, not a decision taken in a controller, because that list is the whole of the API's unauthenticated surface and its value is that it can be read in one place.

A request is allowed where **any** active role default or active grant for that capability covers the target. Authority only widens; there is no mechanism for narrowing a role default on one account, and none is needed — removing the role or disabling the account is the answer.

**The guard is not the whole check.** Several operations impose further conditions that a capability and a scope cannot express, because they concern objects other than the primary target. Reassigning a person is the clearest: Section 5 requires the person's *current* leader and their *new* leader both to be within the actor's scope, forbids the actor acting on themselves, and forbids acting on anyone upline of them. That is three objects with three different rules, and a grant carries one scope.

Those conditions are enforced in the owning module's domain layer — `hierarchy` for Section 5, `cells` for the Section 10 workflow — and are additional to the guard, never a substitute for it and never expressible as a scope value. A developer who implements the guard and believes the rule is implemented has built half of it.

`SUBTREE_EXCL_SELF` exists for the case where a scope value is *chosen* to match a prohibition: `cell.request_leadership`, where the object the scope resolves against is the object the actor may not be (Section 10).

**It does not enforce that prohibition, and must not be relied on to.** Section 10's rule is categorical — "no holder of the capability, at any scope, may name themselves" — and a scope value delivers it only while the grant carries that scope. A grant of this capability at `NETWORK` or `WHOLE_CHURCH` is an ordinary row: this section permits authority beyond a role's defaults, and the rule refusing a grant for being too *narrow* has no counterpart refusing one for being too wide. At Whole Church the scope check returns before the target is read at all. The prohibition is therefore a domain check in the module that owns the workflow, exactly as it is for Section 5 invariant 4 — which Section 10 names as the same prohibition for the same reason.

A grant is revoked by setting `revoked_at`, never by deleting the row. The history of who could do what, and when, is part of the audit record.

**`read_only` is valid only on a read capability.** The forty-one divide cleanly:

- **Read:** `people.view_subtree`, `dcc.view_subtree`, `cell.view_subtree`, `reports.view_subtree`, `audit.view`, `conquest.view_subtree`, `suynl.view_subtree`, `training.view_subtree`
- **Write:** every other capability in the list

**This list is enforced by the database as well as by this section**, and a capability added here owes **two** migrations before any grant of it can exist: `capability`, the enumerated type `capability_grants.capability` stores, must gain the identifier — without which no grant of it can be stored at all, whatever the flag says — and `capability_grants_read_only_is_a_read`, which enumerates the read capabilities by name, must gain it if it is one. The nine Conquest, SUYNL and Training capabilities took both across `0017_growth_capabilities.sql` and `0018_growth.sql` (Sections 27 and 28), two migrations rather than one because PostgreSQL refuses to use a value added to an enum inside the transaction that added it: the enum gained all nine, and the CHECK constraint gained the three `view_subtree` ones alone, the six confirming capabilities staying out of it because adding a write capability there would make a `read_only` grant of it storable. **The read list has a third home and it is in the application**, where a `read_only` grant of anything else is dropped at runtime; a capability added to the list above owes an edit in all three places, and naming two of them is how one gets missed — which is what happened to the three above, whose CHECK constraint was omitted from the first version of that migration and caught in review. **The three homes agree**, and `api/test/database/schema.spec.ts` compares the constraint against the application's list so that a fourth capability cannot diverge them silently. The role defaults in the catalog above are a separate mechanism and neither migration gates them: they are declared in code, and what makes a Conquest, SUYNL or Training default unusable today is simply that no module and no route exists yet.

A grant of a read capability may set `read_only` true or false; true is the default and the normal case, and false is meaningless there but harmless. A grant of a **write** capability with `read_only` true is **rejected at creation**, not stored and silently ineffective. Without that rejection an Admin granting a management capability and leaving the flag at its default creates a row that grants nothing, with nothing to indicate why the holder is being denied.

The flag exists because a scope widened beyond a leader's normal management scope is a reporting grant unless something says otherwise (above). It is the visible difference between letting someone see a Network and letting them change it.

**An identifier supplied by a client is compared canonically, always.** A `uuid` column compares case-insensitively and application code does not, so a person named with their identifier in uppercase is one record to every query and a different string to every comparison written in the application. Identifiers are therefore normalized at the request boundary, and any comparison that decides authority normalizes again rather than trusting that they were.

**The boundary normalizes every route, not the routes that remember to ask.** It is applied globally, to path parameters, query parameters and bodies alike, so a route added later is inside the rule without its author knowing the rule exists. A pipe wired onto each parameter, and a transform wired onto each identifier field, were both first attempts and are exactly the failure Section 2 gives as the reason the capability guard is declarative: a convention held per call site is only as reliable as the least familiar developer writing the newest one.

**A value is canonicalized only where the field's name says it is an identifier *and* the value is UUID-shaped**, and the intersection is what makes it safe to run over a whole request. Each half stops a different corruption. Name alone would rewrite a Member ID, which is `M-` and six digits (Section 3). Shape alone would rewrite a **credential**: a password is arbitrary bytes, case-sensitive, and nothing in its content marks it as one — so a password that happens to be UUID-shaped would be silently lowercased and that account could never sign in again. Field names are chosen by this system; the contents of a password are not.

Which names count is Section 22's field-naming convention, and it is load-bearing here rather than tidy: the boundary keys on it literally. A bare `id` is in the set because a path parameter binds under exactly that name, so excluding it would put every path parameter outside the rule — which is the case the boundary was written for.

Arguments this application constructed rather than received are skipped, by the framework's own bucket for anything that is not a body, a path parameter or a query. Today that means the authenticated actor and the idempotency claim.

**Two different things are outside the rule, and only one of them is an exclusion.** An uploaded file or a raw body falls in the same bucket and *is* client input, so a route binding one — or an identifier decorator built as a custom parameter — needs naming here rather than inheriting the skip. But a request header, a session, a host and a caller's address are not offered to any pipe at all, whatever bucket they would land in, so naming them here would not reach them: an identifier arriving in a header is normalized by the code that reads it or not at all. The `Idempotency-Key` is the one that exists, and it reaches a `uuid` cast in SQL rather than a comparison in TypeScript.

The distinction is recorded because the first version of this paragraph collapsed it, describing a remedy that works for half the set it implied.

**The idempotency fingerprint canonicalizes separately**, because interceptors run before pipes and it would otherwise be taken over the spelling the client used. Left raw, one retry of one request with an identifier in a different case fingerprints differently and is answered `IDEMPOTENCY_KEY_REUSED`, which Section 22 makes permanent — turning an ordinary retry into a dead end.

**What this does not do is validate.** Whether a value is a UUID at all is decided by the capability guard for the one target it resolves scope against (Section 7, the guard checks one target) and by the DTOs for every field they declare. A path parameter that is neither — a second identifier in a route path, which Section 22 already sketches — is validated by neither, and reaching a `uuid` comparison with one produces a database error rather than an answer. A route with a path parameter the guard does not resolve against must validate it itself.

This is stated in Section 7 because the consequence is an authorization one. Invariant 4 below is two identifier comparisons and is the only check on its path that fails **open**; against the one actor class it exists to stop, a comparison that answers "this is not you" is the whole of the escalation. The same defect has also appeared where it merely fails closed — a duplicate acknowledgement that could never be satisfied, blocking a Person from being created at all (Section 3), and a lock that took two keys for one person and serialized nothing (Section 5).

**Invariant 4 of Section 5 binds every operation that can reassign, not only the reassignment endpoint.** A sex correction can perform a reassignment (Section 4), so it refuses a target that is the actor's own Person or anyone upline of them unless the actor holds Admin or Senior Pastor. The Whole Church rule below does not cover it and cannot: that one asks how far a grant reaches, and this one asks who the actor is relative to the target. A holder of an explicit Whole Church grant passes the first and must not pass the second, or the capability becomes the escalation route it is Admin-only to close.

It is refused whether or not the particular correction turns out to force a reassignment. The capability moves a person between Networks either way, and a rule that switched itself off depending on whether the target currently holds an edge would be one nobody could reason about — including the actor, who cannot see that state before submitting.

This rule is decided by **role** rather than by capability, and Section 5 states it that way deliberately: what matters is that Admin and the Senior Pastors sit outside the pastoral incentive the rule guards against, not that they hold something extra.

**A capability this catalog gives only at Whole Church, apart from a default a tick
selects or the Network Admin role carries, covers nothing when granted narrower.** The guard cannot hold that on its own: it asks whether a grant covers
the request's target, so a grant issued at `OWN_SUBTREE` passes for everyone inside
that subtree. A grant of one of these at any narrower scope therefore covers no
target at all, and the request is refused with `SCOPE_DENIED`.

**`SCOPE_DENIED` rather than `CAPABILITY_DENIED`**, which is the opposite of how a
`read_only` grant of a write capability is treated, and the difference is the point.
That one is rejected at creation and so never exists; this one exists and names the
right capability with the wrong scope. An administrator diagnosing it needs to be
sent to the scope, and `CAPABILITY_DENIED` would send them to grant a capability
they had already granted — which is the distinction this section draws between the
two codes.

The rule is general rather than named per capability, because the hole is. It was
first closed for `people.correct_sex` alone, and the same shape was open on
`accounts.manage`, `roles.manage`, `people.merge`, `records.backdate_effective_date`,
`settings.manage`, `people.manage_lifecycle` and `cell.approve_leadership`. The last is
also held narrower through *Approves Cells* (decision 0352), which is a role default the
tick selects and not a grant; an explicit grant of it narrower than Whole Church still
covers nothing. `people.manage_pastoral_assignment` has had the same shape since *Moves people*
(decision 0356), and whether an explicit grant of it narrower than Whole Church covers nothing,
as this rule reads, is recorded as open in `CLAUDE.md` rather than settled by that reading, and `cell.move_members` has had it since decision 0357, under the same open question. `people.set_title` has been Whole Church only since it was created (decision 0374). The Network Admin role's default at `NETWORK` (decisions 0469 and 0519, the latter adding `people.merge`) is a role default and not a grant, as the ticks are, and an explicit grant narrower than Whole Church stands as this rule says.

**`audit.view` joined them by owner ruling** (ruling of 2026-11-03, decision 0430), on a
ground of its own: an audit entry keeps the values it changed, birthdays, mobile numbers and
what was searched for among them, so a reader of the log at any scope would read those for
every Person. The log is the Admin's alone. It had been kept out of this list because an
entry resolves through its target, which has a purpose only while the capability can be held
narrower; it now cannot, and the route that reads the log, the Admin's Audit Log (decision
0428), also requires the `ADMIN` role, so a Whole Church grant to any other account reads
nothing there either. `accounts.manage` was the worst of them: a subtree-scoped grant is a
route to provisioning yourself an Admin account and signing in as one, which is the
escalation the whole catalog is arranged to prevent. Naming them one at a time is as
many chances to miss the next.

A **wider** grant is untouched. This section contemplates Admin issuing authority
beyond a role's defaults, and this rule is about a grant that cannot mean what it
says, not a cap on anyone.

**`people.correct_sex` exists at Whole Church and at no narrower scope**, and is the
case that first established the rule above. The catalog above gives it one scope, and the rule is stated here because the guard alone would not hold it: the guard asks whether the actor's grant covers the target, so a grant issued at `OWN_SUBTREE` would pass for anyone inside that subtree. Held at a subtree scope it becomes exactly the escalation route this capability is Admin-only to close — moving a person between Networks, and re-parenting them in the process, without ever holding `people.manage_pastoral_assignment` (Section 4). A grant of it at any narrower scope therefore covers nothing, and the operation refuses with `SCOPE_DENIED`, in the same spirit as the `read_only` rejection above: a row that cannot mean what it appears to mean is refused rather than honoured in part.

`read_only` belongs to `capability_grants` and to nothing else. **A role default carries no such flag**, and none is to be derived for one: a role's authority is exactly what the catalog above says it is. Anywhere an account's effective authority is presented — `/api/v1/auth/me` is the case that exists — authority carried by a role reports no `read_only` value rather than an invented one, because a client branching on a value this specification never defined is branching on a rule that does not exist.

**That response also names the roles this system honours** (ruling of 2026-09-20). Honoured rather than held: a `SENIOR_PASTOR` row on an account whose Person is not one Section 4 names authorizes nothing, and naming it would tell a reader they hold an authority every request they make will refuse. It is a list, because `account_roles` permits more than one active row and provisioning's one-role rule is a rule about provisioning. A client still derives no role from the capabilities. It could: the response marks each one `role` or `grant`, and the role defaults differ. But a client that mapped a set of role-sourced capabilities back onto a role name would be keeping its own copy of this section's catalog, and would start lying the day a default moves here — which is the reimplementation this section keeps out of clients.

The backend/API is the sole authority for authorization. Web and mobile UI filtering is never sufficient security on its own (Section 1, Principle 4).

---

## 8. People Search

Support searching for a specific person by name.

When an authorized user opens a person, show their pastoral path, for example:

```text
Oriel
  -> Raymond
       -> Mark
            -> Juan Dela Cruz
```

Search results and profile fields must respect authorization and pastoral scope.

The path is returned **topmost first**, ending with the person. Each node carries the
Member ID and the full name — two of the five fields this section already publishes
church-wide — the identifier, which is a handle rather than a fact about them, and
**whether that node is a Network root**.

Topmost rather than root-first, because the chain terminates at whoever holds no open
assignment and that need not be a root: invariant 3 makes zero assignments legitimate
for three kinds of Person, and nothing requires a leader to hold one.

The root marker is what carries that distinction, and it is not decoration. A Network
root and a Person with no assignment at all both produce a path of one node, and
Section 5 says a Person with no row "is therefore never a root; surface them as such
rather than silently rendering them as a second root of the tree". Without the marker
the two are the same payload and the rule has nothing carrying it.

**The whole chain is returned, and the endpoint is scoped on the person asked about
rather than redacting the nodes.** Every scope a grant may carry keeps that inside
this section's field rule, and the two that do so keep it for different reasons.

Under a subtree scope the path *passes through the viewer*: everything above them is
their own upline and everything below is already theirs, so there is no third kind of
node. That argument depends on subtree membership being decided by the same walk the
path is built from, and a change to either has to re-establish it.

Under a Network scope the viewer need not be on the chain at all, so that argument
does not apply and a different one does: Section 5 forbids a cross-Network edge
absolutely, so every node of a chain belongs to one Network, and a grant covering the
subject covers each of them individually. Whole Church covers everything by
construction.

**A path of one node that is not a root also says why** (decisions 0270 and, for this
line, the owner's ruling of 2026-09-22): `no_leader_reason` is `ARCHIVED`, `OUTSIDE_TREE`
or null. It is a fact about the person asked about, so it goes to every reader the path
goes to, a Network or Whole Church reader outside that person's branch included.

### Church-wide search and duplicate prevention

Leaders may search the Person directory by name. **It finds the searcher's own pastoral scope** (ruling of 2026-09-13, decision 0244); since the ruling of 2026-10-25 (decision 0389) only a searcher whose scope is the whole church reaches the church-wide directory. *This sentence read "the church-wide Person directory … primarily for identity resolution and duplicate prevention", and decision 0244 quotes it as the sentence its ground refutes: duplicate prevention is answered by the church-wide duplicate-candidate lookup of Section 3, never by this search. The glosses derived from it were corrected first and this was left, so the section stated the refuted purpose before stating the rule.*

**Where a search is offered is a separate question from what it returns** (decisions 0244 and 0389). **Every search a leader makes, the People screen and every person picker, finds only people within their own pastoral scope** (ruling of 2026-10-25, decision 0389): adding a Person names a leader they oversee, adding a member to a Cell somebody they oversee, naming a new pastoral leader on a reassignment a leader they oversee, and naming the members of a new-Cell request people beneath them (decision 0369). Naming who ran a Cell meeting (decision 0274) adds the leaders above them on their pastoral path, sent as `upline`, each with the five fields below, because an upline leader who stepped in is outside their scope. **The church-wide directory is a Whole Church searcher's alone**, and the API refuses it to anybody else as `SCOPE_DENIED`, whether a screen or a request from outside the application asks. **The school's three pickers are the exception, each under a Whole Church capability of its own** (Section 29): the Registrar's person picker under `equipping.manage`, and the Coordinator's Teacher and Guide searches under `equipping.coordinate`, the first finding current Cell Leaders in the tree alone and the second people in the tree who have passed SOL 1 or a later level (decisions 0499 and 0501); each is bounded and recorded as a church-wide search is (decision 0303). Section 3's duplicate-candidate lookup is a different route and still reaches the whole church. **Two pickers search one Network** (ruling of 2026-09-27, decision 0299): adding a member to a Cell searches the Cell's Network, and naming a new pastoral leader the Network of the person moved, because Sections 10 and 5 refuse any other; a new-Cell request's members are searched in the prospective leader's Network. The narrowing follows the Cell or person acted on and never the searcher, is applied by the API, narrows rows and widens nothing. For an actor whose scope is the whole church nothing changes, since their scope *is* the church.

**The search is the *Edit People* tab, and opens on the search alone, for every account** (ruling of 2026-10-23, decision 0385, extending decision 0348 to the recording screens and replacing the opening list of decision 0259; a tab of its own since the ruling of 2026-12-06, decision 0526, its label reading *Find someone to edit, by name or Member ID*): nothing is listed until a search, and what a search finds is limited to the searcher's scope as above. **Nothing is written under the search before it is used**, its label saying what to type (ruling of 2026-11-07, decision 0455); from `sm` up an ⓘ beside the label, opened on a tap or a click as `Record`'s is (decision 0454), says that it finds the people the reader oversees and that *Add People* checks the whole church as the name is typed, so to start there before adding somebody new. The tab exists to find one person to open and edit, and a leader reaches their own people on the Cells, SUYNL and Record screens. **Adding a person is the *Add People* tab, first, which opens on the form itself** (ruling of 2026-12-06, decision 0526, replacing the *Add* button of decision 0354 that sat beside the search, where a leader looking at the tab did not find the form), and the search carries no *Add* button. **It is offered only to an account holding `people.create`** (ruling of 2026-10-14, decision 0350), so a Senior Pastor, who holds none (decision 0326), is not offered a form whose save would be refused, and the `People` item opens on *Add People* for an account holding it and on *Edit People* for one that does not. With no term the route lists the actor's own scope, A to Z by first name (decision 0359), and each row the actor may read in full names the person's pastoral leader. Church-wide mode never lists without a term. A term is at least two characters once normalized in the actor's own scope, and at least three church-wide (decision 0303). In the actor's own scope a term also matches a Member ID by prefix; never church-wide, where a prefix would page the directory.

**A church-wide search is bounded and recorded** (ruling of 2026-09-28, decision 0303). It returns at most 20 people per request, and a `limit` above 20 is refused rather than cut. An account may make at most 30 a minute. Each one is written to the audit log with the term as searched and how many people it returned, and a refused search writes nothing (Section 21). This binds every request for the church-wide directory, which since decision 0389 only a Whole Church scope may make.

**Who opened or looked up a person's record is kept for a year, and shown to the Admin** (owner, 2026-11-01, decision 0414). Each read of a person's full record (`GET /api/v1/people/{id}`) is kept, with who and when, whichever screen asked: the person's page, and also the screens that read a record to name or check a person, such as a Reports or Branch drill-down or a Cell dialog. Lists and searches are not kept, nor a read of one's own record, nor a refused one. **So a list or search row carries no birthday, civil status or mobile number** (owner, 2026-11-01): no list shows them, and a list that carried them would hand them over a page at a time with nothing kept. They come only with reading the one record, and a save of a person's details answers without them too (Section 7, decision 0442). Section 22 permitted the narrowing (decision 0328), and the web application changed with it. A second read of the same record by the same person within ten minutes is the same one. The Admin reads it at the foot of the person's page, *Who opened this record*, newest first, through `GET /api/v1/people/{id}/views` under `accounts.manage` at Whole Church, which by default only the Admin holds (Section 7). A viewer who is the person's pastoral leader now is marked so. A row is removed at the first read after it is a year old, and never shown once it is. It is written once the record has been read, and a failure to write it is logged and never fails the answer. **When one person reads more than a hundred different people's records in an hour, each active Admin is emailed**, at most once a day for one person and twenty times a day in all (Manila days), as decision 0413 caps the sign-in alert; a send that fails still spends that day's alert.

**The field rule below is untouched by that**, and so is duplicate prevention: it is answered by the church-wide duplicate-candidate lookup, which the Add a Person screen performs as a name is typed, and Edit details as a name, the birthday or the mobile number is changed (decision 0396), and never by this screen. **Since decision 0389 the pickers are narrowed with the screen**, each to the searcher's own scope, naming who ran a Cell meeting adding the leaders above them. A Cell may still hold members its leader does not pastor (Section 10), added by an actor whose scope reaches them or moved by one whose `cell.move_members` covers both Cells (decision 0357).

For a person within the searching leader's authorized pastoral scope, return full profile fields as normally authorized.

For a person outside the searching leader's authorized pastoral scope, return only the minimum information necessary to identify a possible existing record:

- Member ID
- Full Name, with any title first (Section 3)
- Sex
- Current Network
- Current Direct Leader's name, the same way

Do not expose, for a person outside the searching leader's pastoral scope:

- birthday / date of birth
- calculated age
- civil status
- mobile number, or any other contact detail
- DCC attendance, DCC history, or DCC classification
- Cell attendance, Cell history, or Cell classification
- Cell membership or Cell IDs
- reports
- account information
- complete pastoral/downline information

**Section 3's duplicate-candidate lookup also says whether a candidate outside the scope is archived** (decision 0404), so that an encoder asks for them to be restored rather than adding them again. **Since decision 0405 it names nobody outside the scope**: not their name or Member ID, only that somebody with a similar name is recorded in another branch.

**This list bounds the church-wide directory, not every surface that names a person.** It is written about *searching* — the people search this section defines, whose church-wide mode a Whole Church searcher reaches (decision 0389). It is not a rule that a person's Cell membership is invisible to everybody outside their pastoral branch, and reading it that way would forbid a Cell Leader their own roster.

The distinction is the direction the question is asked from. A search starts from a person and would otherwise let any leader assemble a profile of anyone in the church. A Cell's roster starts from the Cell, and is shown only to those authorized over that Cell — its leader, their upline within scope, Admin, a Network Admin of its Network, and the Senior Pastors: the set Section 10 authorizes to *change* that membership, and the two Senior Pastors, who see the whole church (Section 4). Nobody else learns anything about a person they could not already act on.

**A Cell legitimately holds members the reader has no pastoral scope over**, because Section 10 makes membership independent of pastoral assignment, and Section 10 separately requires a Cell's current members to be presented at the point of closure. So a Cell's own membership surface necessarily discloses the association this list protects in a search, and it is the disclosure the operational rules require rather than an exception carved for convenience.

What travels with it is decided by the surface rather than by this list. A membership list carries the names and Member IDs this section already publishes and nothing further — no birthday, no contact detail, no classification. Section 12's **roster view** carries each member's attendance for the month as well, because that is what it is for, and it reaches the same readers this rule admits. Neither is an exception: this list bounds what a *search* returns about a person outside the searcher's pastoral scope, and a Cell surface is bounded by authority over the Cell instead.

**A person's own Cell is asked from the person, and is bounded by authority over the person** (ruling of 2026-09-15). `GET /api/v1/cells/people/{id}/membership` shows a reader who holds a person in scope under `cell.view_subtree` that person's current Cell and its leader's name, and the Cells that person leads, each with its category and meeting day as it stands today (decision 0259), and nothing of any Cell's other members. Where the Cell is led outside the reader's scope, that discloses a Cell ID this list withholds from a search for its leader. It is chosen rather than derived: the question is about the person the reader is authorized over, the leader's full name is one of the five fields above, and requiring authority over the Cell would leave a leader unable to see where somebody in their own scope attends.

Selecting an existing person during a duplicate-resolution workflow reuses that Person record but must not automatically transfer pastoral ownership, Cell membership, or any other relationship. Any such transfer requires its own explicit, authorized action.

Senior Pastors retain authorized whole-church visibility across both Men's and Women's Networks per Section 4 and are not subject to the out-of-scope restriction above, with one exception: a Registrar account's record, which only the Admin reads (Section 29). Admin access follows explicit administrative permissions per Section 7. A Network Admin's search and pickers stay inside their own Network, which is their scope, and the church-wide directory is refused them; Section 3's lookup gives them, for a match in the other Network, the line a leader gets for one outside their scope, naming nobody (decision 0469).

---

## 9. DCC Attendance

Sidebar: recorded under `Record` and read under `Reports` (Section 19, ruling of 2026-09-14).

**DCC is the Doulos Cell Celebration** (ruling of 2026-09-25, decision 0291).

DCC uses Blackboard-style checklist attendance.

### DCC calendar

DCC attendance follows the official church Sunday calendar. There is exactly one applicable DCC event per Sunday, church-wide — Men's Network and Women's Network attend the same DCC event. Special events, conferences, revival meetings, leadership meetings, or other gatherings do not automatically create additional DCC attendance events for this reporting domain.

Therefore a calendar month has 4 or 5 applicable DCC events — never an unexplained arbitrary limit. The figure follows the actual Sundays rather than a fixed number, and what decides it is the calendar rather than the almanac: an applicable event is a row the calendar holds, so a Sunday whose event was removed does not count, and neither does one the calendar has not reached. N is defined on that basis below.

### DCC has no meeting status

The three-status model in Section 13 is specific to Cell meetings and does not apply to DCC. `NOT_HELD` in particular has no DCC equivalent.

A Cell meeting is one leader's meeting, and only that leader can say whether it took place. DCC is a single church-wide service. Whether it happened is one fact about the whole church, known to church leadership, not something several hundred leaders each report separately.

Where the church holds no service on a given Sunday — a calamity closing the building, or a Sunday absorbed into a conference — that Sunday simply carries no DCC event. The month then has one fewer applicable event, and every report follows automatically.

Removing a Sunday from the DCC calendar is a deliberate Admin action, never inferred from an absence of attendance records. It requires a reason, is audit logged (Section 21), and must be visible on any report covering that month, so that a month showing four events where the calendar shows five is explained rather than merely odd.

**It reaches a Sunday whose week is open only** (decision 0335). Removing a Sunday moves that month's N and every monthly-attendance bucket derived from it, so doing it after the window has shut changes a period already reported — which Section 20 says a closed month's figures do not do. The calendar of a closed week is fixed exactly as its attendance is, and for the same reason. This is the mirror of the rule below that the generation command never fills a closed week; the calendar is settled in both directions when the week closes.

A leader who has not yet submitted their people's attendance for an event that did take place is a reporting gap, not a cancelled service. Those are tracked as coverage.

**That gap may be drilled into by `GET /api/v1/dcc/events/{id}/coverage-gaps`, and the drill-down names the responsible leaders within the actor's scope who owe a record for the event** (ruling of 2026-09-09). It is guarded by `dcc.view_subtree`, the same capability as the index it explains and for the same reason: it carries a figure measured over the actor's subtree, and a recording capability names no subtree. A removed event has no gaps rather than every leader in it, because nobody owes a record for a service that was not held. It is an attention list on Section 15's terms: filtered, **never ranked, never colour-graded**, ordered by name or date and never by how far behind somebody is, and each entry names the leader whose record resolves it. **An event that has not happened names nobody** (ruling of 2026-09-09, decision 0229), on the same rule as its coverage figure: nothing resolves a record for a service that has not been held, and an entry no act resolves is what this list must never carry. **Its screen is withdrawn** (ruling of 2026-10-14, decision 0342): Record's DCC Records Due names those leaders for every open Sunday, and the route remains with no screen reading it.

A count alone cannot be acted on, and Section 19 puts outstanding work above the figures for exactly that reason. Nothing new is disclosed: every roster line already carries its responsible leader, and the ruling of 2026-09-03 settled that this domain publishes per-person figures by design.

**The scope is the whole of the constraint.** The list covers the actor's own pastoral subtree, and reaches the church only where the actor's grant does. The same data shown church-wide and ordered by how many records are missing is the leaderboard Section 13 forbids as a default or landing view, and forbids comparing leaders who do not oversee one another — so it is the ordering and the audience that are governed here, not the fact.

### What an event takes a record for

Three states stop an event taking one, and a submission against any of them is refused: a **removed** Sunday, an event whose **Manila day has not begun**, and one whose **week has closed** (decision 0335). The first two answer `INVARIANT_VIOLATION` and the third `PERIOD_CLOSED`, which Section 22 gives its own code for the reason it gives — the record is not wrong, the period is shut, and only Admin may amend it.

**The roster read answers rather than refusing.** `GET /api/v1/dcc/events/{id}/roster` succeeds for all three, says the event is not recordable and why, and carries the checklist. A removal must be visible on any report covering that month (above), and a 409 on a read leaves a client with nothing to render but an error.

**The checklist is a paginated collection**, on Section 22's ordinary terms: `limit`, an opaque `cursor`, and `(first_name, last_name, member_id)` as the order (decision 0359) — the same key `GET /api/v1/cells/{id}/members` pages by. Nothing here bounds a checklist's size: it is a leader's direct pastoral children *plus* the children of every account-less leader beneath them, and the covering arrangement that grows it can persist (below). A client submits what it has read, page by page or in one request; a submission is not required to carry the whole checklist.

### What a submission does with each line

Many of a submission's lines repeat what is already recorded. Three rules follow, and each is about a line rather than about the request.

- **A line whose value equals the stored one writes nothing.** No new row and no version bump. Superseding to record the same fact writes a history entry saying nothing happened, and moves a version every other client then has to resolve against — so a leader fixing one name would invalidate every other client's copy of the roster. It also decides the capability: an unchanged line is not an amendment, so it sits under `dcc.take_attendance`.
- **A person is named once.** Two lines for one person are two claims about one record, and applying both would supersede the first from inside a single request. Refused rather than de-duplicated: which the leader meant is not something the server can decide, and taking the last silently discards a claim somebody made.
- **A correction reason belongs only to a correction.** On a line creating a record it has no subject, and stored it would afterwards read as a reason for the original. It stays optional on a correction, matching the nullable column above — requiring one per changed line puts a dialog in front of a leader who noticed one mistake in twenty names.

A version sent for a person with no record is **not** a `VERSION_CONFLICT`: there is no second value to show, which Section 22 says is what a conflict must carry. It is an `INVARIANT_VIOLATION`, and it is unreachable from any state a client could have read — nothing removes a `dcc_attendance` row, so a live row exists once one ever has.

**A line that writes nothing takes no part in the version check either**, and for the same reason. A covering leader working from a stale roster, submitting a value that already agrees with what is stored, would otherwise be refused a `VERSION_CONFLICT` whose two sides carry the identical value — which is not the choice Section 22 requires a conflict to present. The version guards against overwriting a change nobody saw, and there is nothing here to overwrite.

**A refusal about scope is decided before anything about the record can change what the caller is told**, which is Section 7's ordering rule in this domain and is stated in its words. Whether an actor may reach a person at all is `dcc.take_attendance`, checked against the person and never against what is stored; `dcc.submit_on_behalf` is checked next, against whether the person is on the actor's checklist and so against nothing stored either; and the amendment capability is checked after both, by an actor already in scope. *This said "before anything about the record is read" until 2026-09-03 and named only two of the three, which left the strongest reading of it violated by the very path it governs — a line is loaded and compared before any of them. Section 7 was amended and this was not, in the same commit, so the two sections stated one rule at two strengths for a day.* Deciding it the other way round makes the refusal itself disclose the record: the capability named would depend on whether a record exists and on what it says, and Section 8 withholds DCC attendance for anybody outside the viewer's scope. The same order governs the refusals that describe the Person — archival, a merge, and whether they had a pastoral leader on the date are each withheld by Section 8, and only "no such person" is safe first, because Section 8 publishes minimal identity church-wide.

### DCC submission window

A DCC Sunday is due and closes as the week it ends does, on Section 13's weekly rule, where the deadline, Late, the close and the start on 26 October 2026 are stated (decision 0335); a line is first made when its first version is written. After the close only Admin may amend it, using `records.backdate_effective_date` (Section 7), with a reason, audit logged, and invalidating that month's stored figures (Section 20).

**The amendment is a flag on `POST /api/v1/dcc/events/{id}/submit`**, on the terms Section 13 states for the Cell route: the capability is required in addition to `dcc.take_attendance` rather than in place of it, a reason is required, an audit entry names it, and absent the flag a closed week refuses for an Admin too. One shape across both domains, because an amendment is a submission with a different precondition and nothing else. **The Admin reaches it from the Sunday's own screen**, as Section 13 says of a Cell meeting (decision 0411). A person's DCC list tells an account holding `dcc.submit_on_behalf` and `dcc.take_attendance` at Whole Church, or a Network Admin of that person's Network (decision 0469), and nobody else, whose checklist each line is on (`checklist_of`, this section's submitter walk as of that Sunday), so the person's Sunday opens that checklist; and while amending, the amendment's reason is sent as each corrected line's too.

DCC coverage is shaped differently from Cell coverage. A Cell has one leader and its coverage counts recorded meetings out of scheduled meetings. A DCC event is church-wide, and many leaders each record their own people, so DCC coverage counts **how many responsible leaders have a record for the event**, not how many events exist. It measures whether the record exists, never who entered it — a submission made on behalf, or by an upline standing in for a leader who holds no account (below), completes that leader's coverage.

Report that figure at every scope, as a single line, on the same terms as Cell coverage: factual, no ranking of leaders by it, and no derived score (Section 13).

**The events of a month are listed by `GET /api/v1/dcc/events?month=YYYY-MM-01`, under `dcc.view_subtree`** (ruling of 2026-09-09). A month is the unit this section already uses — the submission window, the coverage figure and the reporting routes all take one — so no window width has to be invented and then owed. The deciding case is a **removed** Sunday: a month view shows it in its place as the decision it records, where a rolling window would slide past a gap without naming it and a listing across the thirteen-month horizon would bury it.

**The capability is the viewing one rather than the recording one, and the reason is the figure.** Each row carries that event's coverage measured over the actor's subtree, and a recording capability names no subtree to measure over. `dcc.view_subtree` does, is a Read capability, and is grantable `read_only`, which a figure somebody may read without recording anything should be. `dcc.take_attendance` still guards the roster and the submission this index leads to: the index is a read, what it leads to is a write, and the capabilities differ because the acts differ.

A row carries the event's date, whether it is recordable, and its coverage as **two figures** — leaders with a record out of leaders who owe one, never divided. **A removed event and one whose Manila day has not begun both carry no coverage** (ruling of 2026-09-09, decision 0229), because nobody owes a record for a service that was not held or has not happened. The row is still listed and says why it takes no record: the calendar runs thirteen months ahead and this section wants the month seen whole. A month whose window has **closed** is the opposite case and keeps its figure, which is the frozen record Sections 13 and 20 require a report covering that month to keep showing. Rows are ordered by date and never by coverage, and none is colour-graded (Sections 13, 17 and 19).

**Over a month, that single line is the number of leader-events with a record over the number of leader-events owed** (ruling of 2026-09-09), summed across the month's events. Both terms are reported and the figure is never divided into a percentage. The Senior Pastors' *Recording Progress* boxes divide a different count, of leaders (decision 0325, Section 19). Section 20 attributes coverage "by the obligation rather than by the record", and this is that sentence made arithmetic: a leader owes one record for each event they were the responsible leader at, and coverage is the fraction of those obligations discharged. It inherits the instant Section 20 already fixes — the denominator is the responsible leaders **as of the event date** — so a leader assigned in the third week owes records from that date and not before it, with nothing further needed to make a mid-month arrival correct. **Over a week, a quarter or a year it is the same sum over that period's events** (ruling of 2026-09-26, decision 0294).

*The mean of the per-event ratios was rejected: it weights every Sunday equally however many leaders it involved, so a sparse event moves the month as much as a full one, and the line comes to depend on the shape of the calendar rather than on what was recorded. Counting only leaders who recorded for **every** event was rejected too — it measures per-leader completeness rather than whether records exist, and one missed Sunday removes a leader from the numerator entirely.*

**Where no leader owed a record for any event in the month, the figure is `0 of 0` and is shown** — not an error, not a gap, and not omitted. Section 5 already names `0 of 0` as a real state for the other domain, "the coverage line being the evidence that its leader reported nothing", and a scope with nobody responsible for anybody has nothing to report and says so. *Whether a month with a calendar **gap** is reportable at all is a different question, recorded as open in `CLAUDE.md` and untouched by this rule: this fixes how per-event figures combine, not whether the month should have been reportable.*

```text
dcc_events
- id
- event_date          a Sunday, Asia/Manila; unique
- removed_at          nullable
- removed_by          nullable
- removal_reason      nullable, required where removed_at is set
```

`event_date` is unique, which is what makes the generation command idempotent as a property of the table rather than of the command.

A removed event is retained rather than deleted, so a month showing four events where the calendar holds five is explained by a record rather than by an absence.

```text
dcc_attendance
- id
- dcc_event_id
- person_id
- present
- responsible_leader_id    nullable only for a Network root (below)
- recorded_by
- recorded_at
- superseded_at            nullable
- superseded_by            nullable
- correction_reason        nullable
- version
```

At most one non-superseded row may exist per `(dcc_event_id, person_id)`, enforced by a partial unique index where `superseded_at` is null. `superseded_by` holds the id of the replacing row, not an actor. **No DCC operation closes a record with nothing replacing it**, and this is stated because Section 13 has one and the symmetry is misleading: that path is a `RESCHEDULED` meeting declared `NOT_HELD`, and `NOT_HELD` has no DCC equivalent (above). A removed Sunday keeps its event row and supersedes no attendance. So a live row exists for a person once one ever has — which is what makes the refusal stated above, at the end of *What a submission does with each line*, unreachable — and `dcc_attendance_chain_contiguous` enforces that rather than assuming it. *An earlier version of this sentence said "the refusal below", of a refusal forty lines above it.*

**Enforced by refusing the shape, not by comparing two instants.** The trigger refuses a `dcc_attendance` row naming itself as its own successor because it is one, at any length. Stated as a rule about the shape because the first version enforced it as a side effect of a comparison — a self-referenced row was checked against its own `recorded_at`, so a close whose two ends were the same instant compared equal and raised nothing — and a rule that holds for every case but one is the "resting on nobody writing the row" this paragraph exists to stop. Migration 0013 records which cases the side effect reached and which it did not; the reachability argument is kept there rather than here, because it has been stated wrongly twice and each restatement of it in a second place is another copy to get wrong.

A correction never overwrites. The prior row is marked superseded and a new row written, so the record carries its own history (Section 1, Principle 12; Section 14).

### Generating the DCC calendar

DCC events are generated automatically, one per Sunday, on a rolling horizon of at least twelve months ahead. Every Sunday carries an event unless an Admin has deliberately removed it.

Do not create events lazily on first use. If an event exists only once somebody has recorded attendance against it, then a Sunday nobody submitted for has no event at all — and a missing event becomes indistinguishable from a cancelled service. That is precisely the ambiguity the Cell meeting statuses exist to remove (Section 13), and it must not be reintroduced here.

**A Sunday carries no applicable event only where a decision says so.** A removal is never an absence — a removed event keeps its row, carrying who removed it and why — so "no applicable event" always means a row that records a decision, and there is no state in which a month is quietly short by a Sunday nobody accounted for.

A missing **row** is a different thing and is never a decision: it is a Sunday before the calendar's first (`dcc_calendar_start`, below), one past the date it has been generated to, or a gap left by a lapse — which the command below fills while the month is open. The Admin dashboard publishes the horizon date (Section 19) so the two can be told apart without guessing, and a report covering a month with a gap is wrong until the gap is filled, which is why filling it is a remedy rather than an alteration.

Coverage is measurable against a denominator that exists before anyone submits anything.

**A command advances the horizon, and the deployment schedules it.** `npm run generate:dcc` creates the Sundays that have no row. It is idempotent: running it twice, or daily, changes nothing the second time, which a unique constraint on `event_date` makes a property of the table rather than of the command.

**It generates thirteen months ahead, against a floor of twelve.** The rule above is "at least twelve months", so a top-up *to* twelve satisfies it at the instant it runs and at no instant afterwards. The target is a month clear of the floor, and the command is scheduled monthly, so an ordinary run never approaches it.

**It fills a Sunday it finds missing, forward from `dcc_calendar_start` and no earlier, and it never reaches a Sunday whose week has closed** (decision 0335). Within an open week a gap is filled like any other missing Sunday: the week is open, leaders can still submit, and the event counts in N and in coverage exactly as one generated on time.

**A closed week is left alone, and the command reports it rather than repairing it.** Adding a Sunday to a week that has closed creates an event no leader was ever able to submit against — so every leader reads as having failed to record for it, and its arrival moves N from four to five and puts `Completed` out of reach of everyone who attended every service that month. Both are the failure Section 13 exists to prevent, reached through a remedy rather than through a status, and no rule about which figures such an event joins avoids them: the harm is that nobody had the opportunity, and that does not stop being true.

So a run that finds a closed week short **says so and changes nothing**. What to do about it is a decision somebody takes with the facts in front of them, not something a scheduled command does on its own.

**What makes that acceptable is the horizon date on the Admin dashboard** (Section 19). Reaching a closed week at all requires the schedule to have failed *and* nobody to have looked at that date. The dashboard is what keeps this remedy from being needed, which is a better place to spend the mechanism than a repair with no good answer.

Two things it never does:

- **It never revives a removed Sunday**, because a removed event keeps its row and is therefore not missing.
- **It never removes anything.** Removing a Sunday is the deliberate, reasoned Admin action above, and is not something a top-up decides.

**The horizon is surfaced, because a schedule that stops is otherwise invisible.** The command prints the date the calendar reaches on every run, including a run that creates nothing, so the schedule's own output carries it from the first day the command exists. The Admin dashboard carries the same date (Section 19) once there is a dashboard to carry it. Both, because they fail differently: the printed line is seen only by whoever reads the schedule's output, and the dashboard is seen by somebody whether or not the run happened at all. That is the part the command needs and does not get for free: an argument that placed this obligation with the deployment "alongside the backup schedule" does not carry, because a backup job reports its own failure and a command nobody runs reports nothing (Section 25, rule 19).

A command rather than a background job, because Section 2 does not require queues or workers for the initial release and Section 13 declines to introduce one — so a scheduler here would be the first. What makes that acceptable is the horizon plus the dashboard, not the tolerance: with the date visible, a lapse is a task somebody sees, and thirteen months is long enough that seeing it in a week is soon enough.

**The calendar has a first Sunday, held in `settings` as `dcc_calendar_start`.** It records when this church's calendar began, which is what lets a report over an earlier range say "before we started" rather than "no service".

**It is seeded null and set once, by the command's first run, to the Sunday on or before that day.** The command refuses to move it afterwards. A literal in the migration was refused because it would differ per deployment and nothing here has a pattern for that; deriving it from the earliest record was refused because it would move as records are added.

That one write is the calendar's own creation rather than a settings change, which is why it does not make the command a second writer of `settings.updated_by` null in the sense Section 7 guards: the key is null exactly once, and after that only an Admin moves it, under `settings.manage`, audited with its previous and new values like any other.

**The command runs as a system action** and writes its audit entry with a null `actor_id`, which Section 21 permits for one. It has no interactive actor: it is invoked by a schedule, and requiring `ADMIN` — as the tree import does, where a person adjudicates duplicates — would mean either a stored credential or a person running it weekly. It writes nothing a capability governs — it creates Sundays in open months, which is what the calendar is for — so there is no actor to check and no argument for one. The entry's target is the event, one per event created, because Section 21 requires a target and one entry per action performed; a run that creates none writes none.

### Attendance is face to face

Only physical attendance at the DCC service is recorded. Online or streamed participation creates no attendance record and affects no classification, monthly attendance bucket, total, or Participation report (Section 16).

This is a deliberate exclusion, not an omission. Recording attendance is a leader's responsibility for the people under them (below), and that responsibility rests on a leader knowing who was in the room. Do not add an online attendance state, a viewing record, or a separate present-state value for remote participation.

Naming Participation matters, because that is where the exclusion has pastoral rather than merely numerical effect: a person who watches every week online is indistinguishable from one who has stopped attending, and will appear on the list of people with no DCC attendance in three months. That is a consequence of the rule, and it must be a known one rather than a surprise.

The same rule applies to Cell meetings, and is stated in Section 12.

### Responsible leader for DCC attendance

The responsible leader for a person's DCC attendance is their **direct pastoral leader, as of the event date** (Section 5).

Every person has exactly one direct pastoral leader, so every person is covered exactly once. A leader records their **direct** pastoral children only; totals aggregate upward through the tree, so no leader re-records people their downline has already recorded, and nobody is missed between two levels.

**Cell leadership is not involved.** A leader who disciples people but leads no Cell is still the responsible leader for their direct children's DCC attendance. This is deliberately different from qualifying as a leader for counting (Section 11): responsibility for attendance follows position in the pastoral tree, while counting follows Cell leadership. A person may be a responsible leader without being counted as a leader, and that is correct.

**Fixed as of the event date.** A later reassignment never moves historical records. If a person moves from one leader to another in November, October's DCC records remain with whoever was responsible in October, and re-running October's report returns the same figures (Section 3).

**The date is a day and an assignment starts at an instant, so the instant is named.** The responsible leader is the direct pastoral leader in force at the **latest instant of the event's Manila day that has already passed** — the earlier of the end of that day and the moment the record is written. It is always inside the event's own day, which is what "as of the event date" means at day granularity.

Both simpler readings break a path this section requires. Resolving at the **start** of the day refuses the VIP workflow below, which creates the Person with their pastoral leader and records their attendance in one sitting at the service: that assignment begins on the Sunday, so at 00:00 the person has no open row and the rule below refuses the record. Resolving at the **end** of the day unconditionally resolves a record written during the service against an instant that has not happened, which is precisely when leaders record.

**Nothing recomputes it.** The value is written once and frozen, which is the paragraph above stated as a mechanism rather than as an outcome. A correction carries its predecessor's responsible leader rather than resolving it again — Section 14 lists the responsible leader among what a correction preserves, and the append-only shape writes a new row whose obvious implementation would otherwise resolve every column afresh.

**An event whose Manila day has not begun takes no attendance record.** The calendar runs thirteen months ahead (below), so most rows are for services that have not happened, and the submission window does not refuse them: a future week is open, because it does not close until three Mondays after its deadline. A record against a future Sunday advances a person's classification in months nobody has reported. It is also what makes the instant above exist at every moment a record can be written.

**Only an Admin, and a Network Admin within their own Network, records on behalf** of another leader by default (Section 14, decisions 0322 and 0469); an upline leader sees whether it is done. **Nobody records their own DCC line, whatever capability they hold, except the two Network roots**, who have no leader (owner ruling of 2026-10-07, decision 0322). The responsible leader remains the direct pastoral leader; the actor is recorded separately. Coverage measures whether the record exists, not who entered it, so a submission made on behalf completes that leader's coverage for the event.

**Where the responsible leader holds no account**, the submission falls to the nearest upline leader who does.

**Stated as one function over the chain, because the two clauses above are one rule.** A person's **submitter** is the nearest person holding an account, starting at their direct pastoral leader and walking up — the direct leader first, then that leader's leader, and so on. A leader's checklist is every person whose submitter they are. **The Sunday recording screen shows it in sections** (ruling of 2026-10-04, decision 0312): first the people whose direct pastoral leader is the reader, headed *Your 12* with how many of them are marked, and left out when empty; then one section per leader without an account whose people fall to the reader, headed by that leader's name and saying they had no account on that Sunday (decision 0403), with no count (Section 13); then the two Network roots, on a checklist holding them. The total marked stays above, and one Save covers every section. Who is on the checklist is unchanged.

The walk does not stop after one level. Where a leader without an account has a downline leader who also has none, it passes through both and the deeper leader's children land on the same checklist. That follows from "nearest account-holding upline" being a property of the whole chain, and is written out because a reader building the first clause plus one level of the second gets a checklist that silently omits people.

The walk is resolved at the same instant as the responsible leader, above — every step of it, not only the first. A reassignment high in a branch would otherwise move a historical checklist while the records beneath it stayed frozen. **Who holds an account is read as of the Sunday too** (owner, 2026-10-28, decision 0403), for recording, on Record's lists and on *Recording Progress* alike (decision 0325). A leader given an account owes the Sundays from the moment it was created, activated or not; a Sunday before it stays with the leader above who covered it, who records and corrects it until its week closes. Until that ruling recording and Record's lists read it now (decision 0336), so a new account took up every open Sunday from before it, and the leader who had covered them could no longer record them. **Where nobody above a person held an account on the Sunday**, the walk is made again with the accounts held now, so the line is still somebody's: a Network root given an account after the Sunday keeps their 12 for it (owner, 2026-10-28, decision 0403). **That second walk is for recording and Record's lists only**: *Recording Progress* counts such a line against nobody, so a week already closed never moves when an account is given later (owner, 2026-10-28; decision 0325). **Where nobody above held one then and nobody above holds one now**, as for the two Network roots' 12 while neither holds an account, an administrator records the line: an account holding `dcc.take_attendance` and `dcc.submit_on_behalf` at Whole Church (ruling of 2026-11-01, decision 0418), or a Network Admin of the person's Network (decision 0469). DCC Records Due offers them Record, which opens the checklist of the leader at the top of that chain, a Network root, with that leader's people on it as though they held an account. A leader in the chain given one takes the lines of everyone beneath them, the earlier open Sundays included, and *Recording Progress* still counts such a line against nobody. Only a chain ending at a Network root is covered, and only the root's checklist is read this way.

Holding an account means a row exists, not that it can be signed into. Section 6 permits an account left pending, and this section already requires the covering arrangement to persist with one — so a leader whose account was minted and never activated is their own submitter and can file nothing. That is a provisioning state with a remedy in Section 6, and not something a checklist routes around quietly.

An account is provisioned when a person becomes a Cell Leader (Section 6), so a leader who disciples people but has not yet opened a Cell cannot sign in. They remain the responsible leader — the definition follows position in the pastoral tree and never depends on whether someone can log in.

The interface must make this workable. A leader's DCC checklist shows their own direct pastoral children, **and** the direct children of every downline leader for whom they are the nearest account-holding upline. That qualification matters: where a leader with an account sits between them and the leader without one, the obligation is the nearer leader's, and showing it to both leaves each assuming the other will submit.

Coverage will then show such a leader as covered by someone else every week, and that is worth seeing rather than hiding: a leader carrying several account-less downlines is stretched, and nothing else in the system would reveal it.

The arrangement is intended to be temporary. When that leader takes a Cell, their account becomes provisionable and, once provisioned, they become their own submitter and the covering load falls away. Leadership is earned by leading a Cell (Section 11), and the account follows the Cell rather than preceding it.

Provisioning is not automatic. Section 6 requires an actor holding both `cell.manage_leadership` and `accounts.manage` against that person, and where only the first is held the account step is left pending. A pending account can persist, so the covering arrangement must be able to persist with it rather than assuming it resolves on its own.

A Network root leader has no pastoral leader and therefore no responsible leader (Section 5, Network roots). Admin records their attendance, and roots are excluded from coverage denominators.

**They reach them through scope rather than through the role.** A root has no direct leader, so the walk above has nowhere to start and a root appears on nobody's checklist. The two Network roots therefore appear on the checklist of any actor whose `dcc.take_attendance` grant is Whole Church, whenever that actor's account was made (decision 0403), and their records carry no responsible leader.

Resting it on the grant rather than on the `ADMIN` role is deliberate and is the narrow reading. The role catalog above gives `dcc.take_attendance` at Whole Church to Senior Pastor as well as Admin, and a Senior Pastor **is** a root — so a role check would leave neither Senior Pastor able to record their own attendance or the other's, the two people in the church whose attendance nobody else can record either. "Admin records their attendance" says why roots are special and who fills the gap; it is not a role requirement, and it settles nothing about the word elsewhere.

### DCC classification

Classification is derived from lifetime DCC attendance history:

- 1st DCC attendance -> `VIP`
- 2nd -> `2ND_TIMER`
- 3rd -> `3RD_TIMER`
- 4th -> `4TH_TIMER`
- 5th and beyond -> `REGULAR`

Classification is **evaluated as of the end of the reporting month**, from the attendance history standing at that moment. A person who was a VIP in October and attended again in November is a VIP on October's report forever. Without this rule a closed month's figures move every time someone attends again, which Section 20 forbids and Section 3 makes a reproducibility guarantee. Cell classification carries the identical rule (Section 12).

Do not let leaders manually maintain classification when it can be derived from attendance history.

#### Attendance before the system

**A person's stage counts the Sundays they attended before the system with those recorded here** (ruling of 2026-12-01, decision 0521). The Admin, or a Network Admin over a person of their own Network, records how many DCC Sundays and how many Cell Group meetings a person attended before their attendance was recorded here: shown as *None*, *VIP*, *2nd Timer*, *3rd Timer*, *4th Timer* or *Regular*, held as 0 to 5, each named for the stage it gives on its own, *Regular* being enough for Regular by itself (ruling of 2026-12-04, decision 0522, replacing "4 or more"; a count saved as 4 before it stays 4). It is one dialog with one required reason, audited as `attendance_before_system.recorded` with the old and new counts. This is not a stage set by hand. It records attendance the system never saw, and the stage goes on being derived from attendance: two Sundays before and one recorded is a `3RD_TIMER`. Section 12 counts the Cell meetings the same way.

- **A count takes effect from the earliest week still open when it is saved** (owner, 2026-12-02). A period reads the latest count whose week begins on or before the period's last day, so a closed week, and so a closed month, keeps the stages it was reported with (Sections 3 and 20, decision 0335), even where the month holding a closed week is still open. The count moves a person's stage only: it adds nobody to a period's population and moves no monthly-attendance bucket.
- **It is changed by saving another, never by editing one.** `attendance_before_system` is append-only. A save that changes neither count writes nothing, and a count saved meanwhile is answered `VERSION_CONFLICT` with both sides (Section 14).
- **Who may change a saved count is a setting.** It is *Admin only*, or *Admin and Network Admins* (their own Network), and the Admin chooses it on Settings. A Network Admin may always set a count the first time.
- **The Admin closes it and may reopen it.** While it is closed, nobody sets or changes a count, and the counts already saved still count. Closing needs no reason, and reopening needs one; both are audited.
- **A merged pair takes the larger count**, the DCC count and the Cell count each on its own (Section 3). Both describe one person's attendance before the system, so adding them would count it twice. **The pair is one count from then on** (owner, 2026-12-02): the dialog shows the count the stage uses, a change is versioned across the pair, the switch below decides a change to it, and a save on the record kept replaces the counts the merged records carried, so one carried in by mistake can be corrected down.
- **Who.** The routes declare `dcc.take_attendance` against the person, and the `ADMIN` or `NETWORK_ADMIN` role is then required. A Network Admin must also hold the person under `cell.take_attendance`, and is refused a Network root, a Senior Pastor and an administrator (Section 7). An archived record, or one merged into another, is refused.

The routes are `GET` and `PUT /api/v1/people/{id}/before-the-system`. The person's page shows each count under its stage, and shows the Admin or a Network Admin who set it and when, with the link that changes it.

#### One person's attendance and classification

`GET /api/v1/dcc/people/{id}/attendance` returns one person's live DCC attendance records, newest event first and paginated on Section 22's terms, with their classification (ruling of 2026-09-15). It carries `dcc.view_subtree`, resolved against the person, and names no period, so it asks about now: the actor must hold the person in scope today. A person who does not exist answers `NOT_FOUND`. The classification is counted from every record standing now, by the rule the monthly report applies: present, live records on Sundays that were not removed. A record on a removed Sunday is listed, marked as removed, and not counted. The count is taken over the person's own records, because the monthly figures cover only people who attended in the month asked for, and a test holds the two in agreement. The response carries that count as `attended`, and the count before the system as `before_system` (decision 0521). The classification is made from the two together, and neither is a total of the list, so Section 22's rule against total counts on a collection does not reach them. Nothing on this route changes a classification: one that looks wrong is corrected by correcting the record behind it, or the count before the system.

**A person's page also shows their Sundays attended in the current month and the month before, each as attended of N** (ruling of 2026-09-19, decision 0260). Attended is counted as above; N is the one defined below, Sundays still to come included, so the page and the monthly report never disagree about one person's month. Each figure names its month and says so while it is open. The month's Sundays are read under `dcc.view_subtree` against the reader.

### Adding a DCC VIP

When adding a VIP:

1. Search existing People first.
2. Reuse existing Person if matched.
3. Otherwise create one Person record using the core personal fields, **including the pastoral leader they are being placed under**.
4. Ask for a mobile number. It is required unless *Not given yet* is ticked (Section 3), and this is the moment it is most likely to be given and most needed later: a first-time visitor who does not return is exactly who Participation reporting surfaces (Section 16), and a leader cannot follow up a name alone.
5. Ask for a birthday on the same footing. It is required on the same terms (Section 3), it is asked here for the same reason, and it is the field most likely to be declined at a first conversation — so record what is given, tick *Not given yet* for what is not, and never a placeholder. A leader adds it later under `people.edit_basic` once it is offered.
6. Record DCC attendance only.
7. Do not automatically create Cell attendance.

The Person becomes available to other authorized modules, but participation remains domain-specific.

### A DCC attendance record requires a pastoral leader

Every DCC attendance record carries a responsible leader, and that is the person's direct pastoral leader (below). **The rule is written over the edge, not over the row.** A Person whose open pastoral assignment carries a null `leader_id` has no leader above them, and a Person with no open assignment row at all has no assignment to resolve one from; the two are different states and only the first is a Network root (Section 5, Network roots).

A Person with no open assignment row cannot have DCC attendance recorded, because there is no responsible leader to record it against. A Network root has an open row and no leader above them, which is the intended state rather than missing data: their attendance is recorded by Admin, their record carries no responsible leader, and they are excluded from coverage denominators. They remain in every unique-people total; nothing here removes the two Senior Pastors from the figures they appear in.

This is why step 3 above captures the leader at creation rather than leaving it for later. In practice the answer is already known outside the system: someone brings a visitor, and the leader they are being placed under is settled by that relationship before anyone opens the application. The workflow records a decision the church has already made.

Naming the leader on the creation form is not a side effect of another action, which Section 5 forbids. It is a field on the form, entered deliberately, and it creates a pastoral assignment subject to every invariant in Section 5 — in particular the same-Network rule.

Section 5 still permits a Person to exist with no active assignment, which happens during bulk import and wherever a record is created before the placement is settled. Such a Person simply cannot have DCC attendance recorded until they have a leader.

### DCC monthly reporting

For a selected month, primary `TOTAL` means unique people who attended at least once in that scope/period.

Do not present a separate attendance-occurrence total as the primary pastoral KPI.

Provide two independent views of the same unique population:

#### Classification view

- VIP
- 2nd Timer
- 3rd Timer
- 4th Timer
- Regular
- Total unique people

Each person must appear in exactly one classification bucket for the report snapshot.

#### Monthly Attendance view

Classify each unique person by how many DCC services they attended that month.

Let **N** be the number of applicable DCC events in the month — the Sundays that carry a DCC event, per the DCC calendar above. N is normally 4 or 5, and is fewer where a Sunday carries no service. It is a count of rows the calendar holds, so it is exactly the calendar's own answer and never a count of Sundays; that is the whole of the rule, and the calendar is the only thing that decides it.

Buckets are derived from N:

- Once
- Twice
- Thrice
- ... continuing to N-1
- Completed (N/N)
- Total unique people

Never label buckets from the number of Sundays in the calendar. A month with five Sundays where one carried no service has N = 4, and its highest bucket is `Completed (4/4)`.

`Completed` always means attendance at every applicable DCC event that month. It is never a fixed number and never an arbitrary reporting limit.

Cell monthly attendance derives its denominator the same way (Section 12), but the two domains diverge deliberately beyond that: DCC aggregates its buckets at any scope because one applicable event set covers the whole church, while a Cell's N belongs to that Cell alone and its buckets are a Cell-scope view only. Section 12 gives the reason.

All bucket counts must sum to the same unique total.

These buckets exist for a month only. A DCC report over a week, a quarter or a year (decision 0294) carries the classification view and not this one, because N is defined over a month.

---

## 10. Cell Groups

A Cell Group is a first-class entity.

A Cell Group has only the required operational information:

- internal UUID
- human-readable system-generated Cell ID, e.g. `CELL-001842`
- leader
- category
- day schedule
- time schedule
- lifecycle state: `ACTIVE` or `CLOSED`

No Cell Name is required.

```text
cells
- id
- cell_id             CELL-000000, server-assigned, immutable, never reused
- state               ACTIVE | CLOSED
- closed_at           nullable
- closure_reason      nullable, required where closed_at is set
- closure_note        nullable, required on every closure since decision 0355 (before it, where the reason is OTHER)
- created_at
```

Leader, category and schedule are not columns here. Each is effective-dated in its own table, so a Cell's report for a past month reads the values in force then (Sections 10 and 11).

### Cell ID generation

The internal UUID is the key every relationship points at. The Cell ID is a human-readable handle for staff, reports, and conversation — the same split as Person (Section 3, Two identifiers, two jobs). A screen shows it on the Cell's own pages and where a Cell is chosen, and elsewhere names the Cell by its category and meeting day where the screen is given them (decision 0306). The Cells page is the one list that also shows it, under each Cell's name, because it is where a Cell is looked up and its search finds one by its ID (decision 0427).

- Format `CELL-` followed by six zero-padded digits, from a database sequence.
- Assigned once, at creation, by the server. Immutable thereafter.
- **Never reused.** A closed Cell keeps its ID permanently (Cell lifecycle, below), and reassigning it would make two different Cells share an identifier across time.
- Gaps are expected and acceptable. The Cell ID is a handle, not a count of Cells.
- **It encodes nothing.** Not category, not Network, not year, not leader.

The last rule matters more here than it looks. Category is editable and the Cell ID deliberately does not change with it (Category changes, below), so an identifier such as `YTH-0042` becomes a lie the moment a Youth Cell becomes Young Pro. Every attribute a Cell ID might encode is an attribute that can change.

### Cell categories

Exactly, youngest to oldest, which is the order every screen and every report column shows them in:

- `J12_KIDS`, shown as *J12 Kids*
- `YOUTH`
- `YOUNG_PRO`
- `COUPLE`

**J12 Kids is the fourth category, and the first in order** (ruling of 2026-11-03, decision 0431). It is a Cell like the others in every rule: its members share their leader's Network, so a J12 Kids Cell is boys with boys or girls with girls, and it is counted beside the other three in *# of Cell Groups*, whose four categories add up to its total.

A Cell Leader can lead one or many Cell Groups. Never assume one Cell Leader = one Cell Group.

Example:

```text
Mark
  -> CELL-001842 / Youth
  -> CELL-002193 / Young Pro
  -> CELL-003104 / Couple
```

### Category changes

```text
cell_categories
- id
- cell_id
- category           J12_KIDS | YOUTH | YOUNG_PRO | COUPLE
- actor_id
- started_at
- ended_at           nullable
```


Cell category is editable over time, e.g. Youth -> Young Pro.

- Keep the same Cell ID.
- Preserve category history with effective dates.
- Historical reports must use the category valid at the time being reported.
- **A closed Cell carries the category it held when it closed** (ruling of 2026-09-04). A closure ends the open category row on its effective date, so a Cell closed on 10 March has no category row valid at 31 March — and Section 12 evaluates a month's figures as of the end of the reporting month. The category valid at the time being reported is therefore read at the last instant the Cell existed, which is the same thing as the last category it held. *Excluding the Cell instead was the alternative and is refused: Section 10 says a Cell closed part-way through a month simply has fewer recorded meetings, not none, so dropping it from the month would discard meetings it did hold. This is the idiom Section 13 already uses at the same boundary — for a meeting's own lookups the closure instant is read as the end of that day.* Most reports never reach it, because a count of Cells or Cell categories means active Cells unless the report says otherwise.
- Audit category changes.

The capability is `cell.manage_configuration` (Section 7), which governs a Cell's schedule on the same terms. Unlike a schedule change, a category change takes effect on the date it is made: nothing derives a count of scheduled meetings from a category, so there is no figure a mid-month change would silently rewrite. **It is changed from the Cell's page, beside the change of when it meets** (ruling of 2026-10-18, decision 0367), offered to whoever the server allows and never for a closed Cell, saying that it takes effect today.

### Schedule changes

Day and time are editable over time, and are effective-dated exactly as category is:

```text
cell_schedules
- id
- cell_id
- day_of_week          ISO 8601: 1 is Monday, 7 is Sunday (Section 20)
- time_of_day          wall-clock time in Asia/Manila, with no offset of its own
- actor_id
- started_at
- ended_at nullable
```

`day_of_week` is stored as the ISO day number rather than as an enumeration, because every use of it is arithmetic against a calendar: a month's scheduled meetings are derived by comparing it against `EXTRACT(ISODOW ...)`, and Section 20 already begins a week on Monday. `time_of_day` carries no offset, because a standing weekly schedule means the same wall-clock time each week rather than a fixed instant; Section 20 supplies the zone.

`id` and `actor_id` were added to this shape on 2026-08-28, with migration 0009. Every other effective-dated table in this specification has a primary key and this one had no natural one, and a schedule change is audited as a category change is — so it carries the actor `cell_categories` carries. `cell_memberships` deliberately does not, and the reason is below.

This is not optional bookkeeping. Scheduled meetings for a month are derived by running the Cell's configured day against the calendar (Sections 12 and 13), so a report for a past month must use the schedule that was in force **during that month**, never the current one.

Without history, moving a Cell from Saturday to Sunday in June silently rewrites the coverage figure for every earlier month, because March has five Sundays and four Saturdays. A month recorded as `4 of 4` becomes `4 of 5`, and shifts again on the next schedule change. That breaks the guarantee in Section 3 that a past period's figures do not move.

**A schedule change takes effect at the start of the following month.** A Cell moving from Saturday to Sunday, decided in August, runs on Sunday from 1 September. A month therefore has exactly one schedule throughout.

**A second change made before the first takes effect corrects it, and is permitted.** Both resolve to the same instant, so the second closes the pending row at its own `started_at` — the zero-length row Section 5 makes inert — and opens the corrected one there. Nothing that was ever in force is disturbed: the row governing today is untouched, and the row that goes inert is the pending one, which never governed anything.

Refusing it was tried and stranded the leader it was meant to protect. A leader who queues the wrong day on 5 August cannot fix it until 1 September, and a change made then lands on 1 October — so one mistake costs a whole month meeting on a day nobody agreed to, with Section 12 computing that month's coverage against it. Nobody can shorten that, Admin included, because a forward-dated correction is not an operation this specification defines.

**The cost is a boundary in the history where nothing changed, and it is accepted rather than hidden.** A leader who queues Sunday and then reverts to Saturday leaves three rows: Saturday until the month boundary, an inert Sunday, and Saturday again after it. Every as-of query answers correctly at every instant; what reads oddly is "how long has this Cell met on Saturday", which sees a boundary. Section 5 permits no other shape — withdrawing the pending change would mean reopening the row it closed, which is the in-place rewrite Principle 12 forbids, and closing it without a replacement would leave an `ACTIVE` Cell with no schedule.

It follows that a Cell's refusal to record a change that changes nothing is a check against the row **currently open**, which after a first change is the pending one. It is not a guarantee that the history holds no boundary without a change across it.

A Cell running for a whole month has 4 or 5 scheduled meetings. A Cell created or closed part-way through a month has fewer, because its schedule row opens at approval (Creating a Cell, above) or ends at closure. That is a partial month rather than an anomaly, and N follows from the meetings actually recorded either way.

**The denominator is the month's whole schedule, including days it has not yet reached** (ruling of 2026-09-11). So a line read on the 10th shows every meeting the month holds and not only those already due, and a leader who has recorded everything so far reads `1 of 4` rather than `1 of 1`. That is deliberate on two grounds: it is what a leader can predict from their own calendar, where a bounded count changes every week; and Section 17 requires the open flag beside it, so a partial line says in terms that the month is still running. **It does not match the DCC coverage line and is not meant to** — that figure counts obligations, which accrue as each event happens (Section 9), while this one counts recorded meetings against a schedule that is known in advance.

**Behind is the meetings that have come and have no record, and it is the only thing a control keys on** (ruling of 2026-09-21). A Cell is behind by the number of its scheduled meetings whose Manila day has begun, whose week is still open (owner, 2026-10-13, decision 0335) and which have no record, each matched to a record by its scheduled date, so a meeting only an Admin can still record is behind on no surface — the predicate and the counting Section 17 gives the Branch screen, over the schedule derived as the denominator above is and bounded at today, so a closed Cell's stop at its closure. The Cells list carries it on every row, computed by the server, and "behind" means that on every surface using the word: the Branch screen, Section 15's attention list, and the Reports coverage table, whose filter shows only the Cells behind. No control keys on the whole-month denominator, which would name a Cell for meetings that have not happened, and nothing derives behind by subtracting one figure from another. It never divides the coverage line, which stays two figures; how many Cells of a list are behind is a count of that list's rows over every page, shown in words beside its complement, and the list keeps its order.

**A schedule row governs a date when it is in force on that date, and both ends of that comparison are Manila dates rather than instants** (ruling of 2026-09-01). So a Cell created on a Saturday morning has a scheduled meeting that evening, and a Cell closed on a Saturday keeps the meeting it held that day — the second being Section 13's rule, which requires day granularity at that edge and gives the reason: a meeting compared as an instant falls outside every row, finds an empty roster, and becomes unrecordable though the Cell held it.

The opening edge is settled the same way rather than differently. Not by symmetry — a bound granular one way at one end and the other way at the other is two rules wearing one name, and every reader would have to know which end they were near. The cost is accepted and stated: nothing checks the time, so a Cell approved at four in the afternoon derives a meeting at ten that morning, which its leader answers by declaring `NOT_HELD` with `LEADER_UNAVAILABLE`. That is one action, and it produces an honest record. The reverse error has no remedy at all: a meeting the schedule does not derive can be recorded by nobody, and Section 13 offers no route to add one.

Mid-month changes were considered and rejected. Resolving them per week is possible but leaves a month able to hold three or six scheduled meetings, sometimes two on consecutive days, and the coverage denominator becomes something a leader cannot predict from their own calendar.

A Cell needing to move a **single** meeting at short notice — a lost venue, a clash — does not use the schedule for it. That is a `RESCHEDULED` meeting (Section 13). The two mechanisms are deliberately separate: the schedule is the Cell's standing day and time, and a reschedule is one meeting moving once.

Two invariants here are expressible as database constraints and must exist as constraints, not only in service code (Section 5, Database enforcement):

- one active schedule per Cell — a partial unique index on `cell_id` where `ended_at` is null
- **a schedule row starts either on the first day of a month in Asia/Manila, or at the Cell's `created_at`** — a trigger, not a check constraint, because the second half compares against a column on another table

The exception is the Cell created part-way through a month, which opens its first schedule row at approval. **The test is the Cell's `created_at`, not whether the row is the first one**, and the difference is not pedantic: correcting a first schedule row entered wrongly closes it and opens the right one at the same instant (Section 5), so the corrective row is the Cell's *second* and still belongs at approval. A first-row test refuses it; a `created_at` test admits it, and admits any number of later corrections to the same instant.

**The two halves are in different frames, and the zone is not optional.** "First day of a month" is a calendar-day test, and Section 20 makes every date derivation Asia/Manila — so a legitimate row starts at Manila 00:00 on the 1st, stored as 16:00 UTC on the last day of the *previous* month. A trigger comparing `date_trunc('month', started_at)` in UTC refuses every schedule change there is, while a Cell *created* during a working day on the 1st passes by accident: the defect hides in exactly the rows the rule is not about. `created_at` is an instant and needs no conversion.

**The schedule row and the Cell are written from one expression.** Equality with a column on another table is exact: `created_at DEFAULT now()` beside an application-computed `started_at` differs by microseconds and aborts every Cell creation, with a failure that reads as a clock problem rather than as a rule. Section 4 records the same trap for the Network change and the reassignment it forces, and it is written here for the same reason — an implementer meeting the violation separates the two timestamps, which does not fix the write.

**Backdating needs no exception of its own.** Every other legitimate row starts on a first of month, a correction included: a schedule change takes effect at the start of the following month, so correcting one recorded against the wrong month still lands on a first of month. `records.backdate_effective_date` governs how far *back* an effective date may be set, which is a question about the actor and lives in the domain layer as it does everywhere else. It does not govern what kind of date is legal, which is this trigger's business alone.

An earlier draft made the trigger advisory, on the reasoning that it could not see the backdate exception. It does not need to: every row this specification describes starts on a first of month or at the Cell's creation, and a closure is never reversed (Cell lifecycle, below), so no operation opens a schedule row anywhere else.

Changing a Cell's schedule is governed by `cell.manage_configuration` (Section 7), and is audited as a category change is.

### One leader's Cells start at least two hours apart

**Two Cells led by one person never start less than two hours apart** (ruling of 2026-10-26, decision 0392). One leader cannot be at two Cell meetings at once, and the owner found one leader on live leading a Cell on Sunday at 12:00 and another at 12:15.

- **What is compared.** The leader's `ACTIVE` Cells, by every schedule row not yet over: the day and time in force and a change waiting for next month (Schedule changes, above) both count. So do the leader's `PENDING` requests: a new-Cell request, a restart included, by the day and time it asks for, and a handover by the schedule rows of the Cell it hands over. A closed Cell and a declined or approved request do not count.
- **How it is measured.** By day of week and start time, to the second, around the week, so the distance wraps past midnight and past the week's end: Saturday 23:00 and Sunday 00:30 are ninety minutes apart and clash. Two hours exactly is allowed.
- **Where it is checked.** When a new-Cell request is sent and again when it is approved, a restart being one; when a handover is requested and approved, comparing the Cell's schedule against the incoming leader's; when a Cell's day or time changes, against its leader's other Cells; and when Admin creates a Cell directly. Each takes the leader's person lock first (Section 5), so two writes for one leader are decided one after the other.
- **No exception.** Not for Admin, and not for somebody else running one of the meetings: a Cell's leader is the person responsible for it.
- **The refusal names what the asker may see** (owner, 2026-10-26). It answers `INVARIANT_VIOLATION`, and its `details.clashes` names each Cell or request it clashes with, by its Cell ID where it has one, its category, day and time, where the asker may see it: a Cell, or a pending handover of one, where their `cell.view_subtree` covers its current leader, and a pending new-Cell request where they sent it, approve Cells church-wide, or are a Network Admin of its Network. Anything else is said to exist and never named, with `details.others` true, because Section 8 withholds a Cell outside the reader's scope.
- **Existing clashes stay as they are.** Nothing that already clashes stops working, and nothing already recorded changes. Admin is shown them on the Cells page, under **Time Clashes**, through `GET /api/v1/cells/schedule-clashes` under `cell.manage_lifecycle` at Whole Church, or a Network Admin for their own Network (decision 0469), by the times in force now and in first-name order. That route is not paged, an exception to Section 22's cursor rule: it holds one row per leader with a clash, and the rule keeps the list from growing. Admin fixes each by changing a day or time or by handing a Cell to the person who really leads it. A clash is only ever reached that way from data entered before this rule.

### Creating a Cell

A Cell is created through a two-step workflow: the prospective leader's upline **requests** it, and **an approver of that branch, a Network Admin of that Network, or Admin, approves** (decisions 0352 and 0469). **No actor may approve a request they submitted.**

Outside initial encoding (Section 2), this is the only path by which a Cell comes into existence. `cell.manage_lifecycle` governs closure and confers no power to create one (Cell lifecycle, below).

**The same two steps govern handing an existing Cell to a new leader**, and the reason is Section 10's own rather than an analogy. What the workflow controls is not the Cell, it is the decision that a person is ready to lead one: no leader decides alone that one of their own disciples should lead. That is as true of a handover as of a creation, and it is the half that holds whether or not the incoming leader is already leading something else.

Without it, `cell.manage_leadership` at own/subtree scope would let a leader hand a Cell to their own disciple with nobody else involved — the outcome the creation workflow exists to prevent, reached by the one route it did not cover.

A handover is what a leader stepping down means where the Cell continues. Where nobody takes it on, the Cell is closed instead, which is what `LEADER_STEPPED_DOWN` is for (Cell lifecycle, below).

**Step one — the request.** A leader upline of the prospective Cell Leader submits a request naming that person. For a new Cell it also carries the category, the day and the time; for a handover it names the existing Cell instead.

**A new-Cell request, a restart included, also names three members** (ruling of 2026-10-15, decision 0353). The prospective leader is not one of them and is not counted. Three different people other than the prospective leader is the request's shape, refused `VALIDATION_FAILED`. **Each must be beneath the leader asking** (ruling of 2026-10-19, decision 0369), within the scope of the `cell.request_leadership` grant that sends the request — for every role holding it its own subtree excluding itself, wider only through an explicit grant — and no holder of the capability, at any scope, names themselves as one; either is refused `SCOPE_DENIED`, naming the line, before any check about the person. Each must also be a current Person and in the prospective leader's Network now, which are rules about what may be recorded and are refused `INVARIANT_VIOLATION`, naming the line, after the scope checks (Section 7). **Somebody already in another Cell may be named** (ruling of 2026-10-16, decision 0357): they stay in their Cell while the request waits and move into the new Cell when it is approved, in the approval's transaction, and only an approver holding `cell.move_members` over their current Cell approves it. The members are part of what the request asked (*A decision is final*, below). Approval re-checks them and adds them (*Approval revalidates the target* and *On approving a new Cell*, below). A request with no members named, which only one sent before this ruling can be, is approved without them. A handover names none.

**A third thing a new-Cell request may name is a closed Cell it restarts** (ruling of 2026-09-20). A Cell closes and its people sometimes come back; a closure is never reversed (Cell lifecycle, below), so resuming one is a new Cell that records where it came from. The request carries `restart_of_cell_id`, approval sets `restarted_from_cell_id` on the Cell it mints, and nothing about the closed Cell changes. Four rules bound it. A closed Cell is restarted at most once, because two Cells claiming to resume one Cell claim one history between them; a restart may itself be restarted, so the chain runs backwards and never branches. A Cell closed `CREATED_IN_ERROR` may not be restarted, that reason being a statement that it should never have existed. A restart names the Cell's **last leader**, because what the link asserts is that this Cell resumes under the person who led it — somebody else taking those people on is an ordinary new Cell, and its category, day and time are the request's own, filled in from the closed Cell and changeable. **The closed Cell carries the same second-object rule a handover's does**: the actor must have it within their authorized scope, which resolves `cell.manage_lifecycle` against its leader — its **last** leader, the closed-Cell fallback reaching a second object a request names (Section 7, ruling of 2026-09-21). A restart therefore inherits the consequence stated below for a handover — an actor granted `cell.request_leadership` and not `cell.manage_lifecycle` cannot request one. The former leader may not restart their own Cell, which is the self-exclusion below rather than a new rule. Like any new-Cell request it names three members (decision 0353, above), re-checked at approval, where one who has since joined another Cell is moved (decision 0357); the rest of the former members are re-added through the membership route. The capability is `cell.request_leadership` (Section 7), held over the actor's subtree **excluding themselves**. In practice this is a leader saying that one of their own disciples is ready to lead.

**The guard resolves against the incoming leader, and the Cell is checked in the domain layer.** A creation has one object and a handover has two — the leader taking the Cell on and the leader giving it up — and they need not share a branch, since Cell membership does not mirror pastoral assignment (Cell Membership, below). The prospective leader is what the scope is about, because the thing being decided is whether that person should lead; so the guard resolves against them, exactly as it does for a creation.

The Cell is the second object and carries its own rule: **the actor must have the Cell within their authorized scope**, under `cell.manage_lifecycle` over the Cell's leader — its current leader, any leader upline of them acting within their own subtree, or Admin. Until decision 0355 these were also the terms that governed closing it. Without it an unrelated upline could give away a Cell belonging to a branch they have nothing to do with. Section 7 settles the shape: the guard checks one target, and a rule about a second object is a check in the owning module.

**That check resolves `cell.manage_lifecycle` against the Cell's leader**, as the sentence above says, and is stated here so the next implementer converts it the same way this one did. The list of holders is not restated in code: resolving the capability against the Cell's leader is what produces it. `OWN_SUBTREE` is a Leader's default for that capability, and Admin holds it at Whole Church, which is how the other names on the list are reached. **Since decision 0355 closing itself needs that capability at Whole Church, or a Network Admin's default over their own Network (decision 0469)**, while this check still needs it only over the Cell's leader, which a Leader holds over their own subtree: a leader may hand over or restart a Cell they could not close.

*Not `NETWORK`, and an earlier version of this paragraph said "`OWN_SUBTREE`, `NETWORK` and `WHOLE_CHURCH` resolve to exactly that set". A Network-scoped grant covers every Cell in a Network irrespective of pastoral position, which is wider than the list above — "any leader upline of them **acting within their own subtree**". Only a Network Admin holds it at that scope by default (decision 0469), and holding no `cell.request_leadership` never reaches this check, so the gap opens only through an explicit Admin-issued grant. Closing a Cell had the same gap until decision 0355; since closing needs Whole Church or a Network Admin's role default, an explicit Network grant closes nothing, and the gap is this check's alone. It is named here rather than smoothed over, because the sentence was the stated reason for not restating the list in code.*

**It cannot be `cell.request_leadership`**, which the guard has already used. That capability is held at subtree **excluding self**, and the commonest handover there is has the actor *as* the Cell's current leader — a leader stepping down and naming their own disciple. Resolving the Cell through a self-excluding scope would refuse precisely the case this workflow exists for.

The consequence is narrow and is accepted rather than discovered: an actor granted `cell.request_leadership` and not `cell.manage_lifecycle` cannot request a handover. The Senior Pastor role is in that position (decision 0326), so they ask an administrator, and the outcome reads correctly in any case — somebody who holds no authority over a Cell also cannot give it away.

No holder of the capability, at any scope, may name themselves. Without that exclusion a leader whose only Cell has closed — who keeps their account (Section 11) — could restore their own Current Cell Leader status, re-enter New Cell Leaders for the period, and restore their upline's Leaders-with-12+ count, with no upline involved and with Admin, who has no pastoral basis to judge readiness, as the only reviewer. Section 5, invariant 4 writes the same prohibition for pastoral assignment, for the same reason.

**Step two — an approver, a Network Admin or Admin approves** (ruling of 2026-10-15, decision 0352). The capability is `cell.approve_leadership`. Admin holds it at Whole Church and may approve or decline a request. A Network Admin holds it across their own Network and may do the same there (decision 0469): the prospective leader must be in it, and so must a Cell a handover or a restart names, resolved as for *Approves Cells* below. A Leader account an administrator has ticked *Approves Cells* (Section 7) holds it over its own branch: the prospective leader must be in its subtree, and so must the Cell a handover or a restart names, resolved through the Cell's leader, or a closed Cell's last leader. Such an account may not decide a request it sent, one naming its own Person as the new leader, one naming a Cell that Person leads, or one whose new leader is that Person's own direct disciple, whom Section 16's *Leaders with 12+ Direct Leaders* and Section 27's *Raise 12 leaders* count for it; those go to Admin, and each is refused `SCOPE_DENIED`, as approving one's own request is. **No holder of the capability, at any scope, approves a request naming themselves as the new leader**, a domain check as the matching rule for requesting is. An approval Admin thinks wrong is undone as this section already provides: a new Cell or a restart is closed as `CREATED_IN_ERROR`, and a wrong handover is handed back by a new request. A decision itself stays final (below).

The enforceable control is the per-request rule stated above: **no actor may approve a request they submitted.** That is what must be checked on every approval, and it holds even where one person happens to hold both capabilities. Do not rely instead on the two capabilities never meeting in one actor — Admin holds both by default, and separation expressed only through role defaults is separation an Admin-issued grant can undo (Section 7).

*Admin held approval alone until decision 0352, on the ground that approving a new Cell Leader meant provisioning their account. That ground had already gone: approval leaves the account step pending for an administrator (below, decision 0152).*

**Approval revalidates the target.** The state at approval governs, never the state at request.

**The members a new-Cell request names** (decision 0353): each is checked again as at the request, and the approval is refused `INVARIANT_VIOLATION`, naming the person, where one no longer qualifies, or `SCOPE_DENIED`, naming the person and the requester, where one is no longer beneath the leader who requested it (decision 0369).

**The prospective leader**, for both kinds. Reject the request, creating nothing, where they have since been archived (Section 3), absorbed by a Merge (Section 3), or moved outside the requester's authorized subtree. For a new Cell, approval must also confirm that they and their pastoral leader share a Network, because a Cell inherits its leader's Network and Section 5 forbids a cross-Network edge.

**A Network change is caught by the subtree condition rather than by a condition of its own**, and that is said here because the obvious reading of it cannot be built. An earlier version of this list named "had their Network changed" as a fourth condition. Nothing records the prospective leader's Network when the request is made — `cell_leadership_requests` carries no such column — so the condition had no baseline to compare against, and no implementation could evaluate it.

It needs none. A Network change forces a pastoral reassignment into the new Network at the same instant (Section 4), and no pastoral edge crosses Networks (Section 5) — so every ancestor of the moved person is now in the other Network, the requester is not among them, and the subtree condition above fires. The request is then refused for the thing that actually changed: the pastoral relationship it rested on no longer exists.

**The residual is one scope value, and naming it as "a wider grant" would be wrong.** Every role holding `cell.request_leadership` holds it at subtree-excluding-self (Section 7), so the ordinary case is covered entirely. Of the wider values an Admin-issued grant may carry, a **Network** grant catches a Network change more directly than the subtree condition does — scope is decided against the person's *current* Network, and after a change that is no longer the granted one. Only a **Whole Church** grant misses it, because scope is satisfied before the target is read at all.

Nothing is corrupted where it does miss. A new Cell inherits its leader's Network as it stands at approval, which is correct, and a handover is refused by the leader-to-leader check below. What survives is a request gone stale with nobody told, which is a pastoral cost rather than a data one.

Recording the Network on the request and comparing it at approval was the alternative, and it was rejected: a column, a migration and a rule, bought to detect a state the tree already reports and whose only undetected form is harmless.

**The Cell, for a handover.** Reject where it has since been closed; where the incoming leader and the Cell's current leader do not share a Network, for the same reason; where the Cell's leader is now the person the request names, since a handover that changes nothing is refused (above); and **where the Cell has moved outside the requester's authorized scope**.

That last one is not hypothetical, and it is why both objects are revalidated rather than only the one the guard resolved against. The Cell's leader may be pastorally reassigned while the request sits pending, which carries the Cell out of the requester's subtree; approving anyway would complete a handover of a Cell they no longer oversee, which is exactly the harm the scope rule was written for.

Without revalidation, approval creates an active leadership assignment for an archived Person and proceeds to provision their credentials — precisely the outcome Section 3's archive guard exists to prevent.

**Both conditions are asked of the requester, and asked whole.** Each is the question the request step itself asked — `cell.request_leadership` over the prospective leader, `cell.manage_lifecycle` over the Cell — put to the account named in `requested_by` rather than to the approver, for the reason the two paragraphs above give. What step two asks of the approver is asked at approval too (decision 0352).

**One refusal covers both halves of that question, and which half moved is not distinguished.** The predicate is the whole of the requester's authority, so it answers no where the person or the Cell moved out of reach, and equally where the requester has since lost the capability or the role carrying it. That is "the state at approval governs" applied without qualification, and the conservative direction is taken where this section would otherwise be silent: a relaxation must not become a capability by omission.

**Account status is not part of that predicate, and saying so is the point.** A disabled Account keeps its roles and its grants — Section 6 makes disablement an authentication decision, so it stops the holder signing in rather than emptying their authority — and a request submitted by an account since disabled is therefore still approvable. Consulting status here would be a rule about what a grant means, which belongs to Section 7 and to every capability at once rather than to this endpoint. It is named because the opposite reads as obvious and would otherwise be assumed: an approval is not evidence that the requester could still act today.

**It strands nothing**, which is what makes the strict reading safe here where it was terminal for declining. Declining stays available on every pending request, so a request whose requester has left is declined `SUBMITTED_IN_ERROR` and submitted afresh by whoever now holds that pastoral relationship — the honest record, because the judgement the request expressed no longer has anybody standing behind it. It answers `SCOPE_DENIED`, which is what Section 22 reserves for a statement about an actor's authority over a target.

**On approving a new Cell**, in a single transaction:

- the Cell is created as `ACTIVE`, with a server-assigned Cell ID (above)
- its category history row opens (Category changes, above)
- its schedule row opens (Schedule changes, above)
- the Cell leadership assignment is created for the named leader (Section 11)
- the three members the request names become members of the Cell, from the same instant, each audit logged as a membership change (decision 0353); the person locks the approval takes cover them, and one who is in another Cell at approval, whether named so or since joined, is moved out of it in the same transaction, which needs the approver to hold `cell.move_members` over that Cell (decision 0357) and is refused `SCOPE_DENIED` or `CAPABILITY_DENIED` otherwise. The new Cell needs no such check, being reached through `cell.approve_leadership`. The members' current Cells are read after the person locks are held, join the up-front `cells` lock set in its order (Section 5), and are what the `cell.move_members` check reads

**The account is not created in that transaction, and the leader is left with the account step pending.** Approval writes the audit entry Section 21 names for exactly this state — "Cell leadership assignment left with account provisioning pending" — and the account is provisioned afterwards through `POST /api/v1/accounts`.

**That entry is written on every approval of either kind, unconditionally**, and the qualification that reads naturally here is the one to avoid. It is tempting to skip it where the incoming leader already leads a Cell, on the grounds that they already have an account — but leading a Cell and holding an account are not the same fact, and the state where the two part company is the one this entry exists for. Direct creation during initial encoding (Section 2) and every earlier approval both produce a current Cell Leader with the account step still pending, so conditioning on Cell leadership suppresses the entry in precisely the case where an account is genuinely owed.

The honest test — whether an Account exists for that Person — is not one this module may perform. `cells` does not read `accounts`: Section 6 has `auth` ask `cells` whether a Person is a current Cell Leader before it may provision a `LEADER` account, so the dependency runs that way, and asking back would close the cycle Section 2 keeps open.

So the entry over-records rather than under-records, and the trade is deliberate. A spurious entry says an account was pending for somebody who had one, which the next reader resolves by looking; a missing entry leaves the only trace of a genuinely pending account nowhere at all.

The reason is Section 6's own, stated there and applied here: "an actor authorized only to assign Cell leadership may record the leadership assignment, but must not thereby cause an account to be created or an activation email to be sent. The account step is left pending for an authorized actor and is separately audit logged." Section 6 also requires an email address before an account exists, and nothing on the approval path carries one — a Person holds no email (Section 3), and a request records none.

Two further reasons it is not folded in. Provisioning is where the dual-authorization rule, the Senior Pastor seat and the duplicate-address refusal live (Section 6, Section 7), and one place that gets those right is better than two. And an activation email cannot be sent inside a transaction, so folding the step in would put a delivery failure behind a committed Cell: an endpoint that commits its idempotency completion and then fails hands the client an error while the store holds the success every retry replays (Section 22).

The cost is that approving a new Cell and provisioning its leader's account are two actions rather than one. That is the same shape Section 2 already accepts for the Cells created during initial encoding, and the audit entry is what stops it being silent.

The category and schedule rows are not optional extras. A Cell created without a schedule row has no derivable set of scheduled meetings, and therefore no coverage figure for its first month (Section 12).

**On approving a handover**, in a single transaction: the outgoing leadership assignment ends and the incoming one opens at the same instant. The account step is left pending on the same rule as above, and its entry is written here too — an incoming leader who already leads a Cell will commonly have an account already (Section 6: one Person has one account however many Cells they lead), and that is exactly the case the paragraph above declines to test for. One transaction is not a preference — Section 11 requires an `ACTIVE` Cell to hold exactly one leadership assignment, and the two writes pass through a state that satisfies neither on its own.

Nothing else about the Cell changes. It keeps its Cell ID, its category history and its schedule history, because none of those is a fact about who leads it. Its members stay where they are: they belong to the Cell, not to the person who was leading it.

**A handover may leave the outgoing leader with no Cell at all**, and where that was their only one they stop being a current Cell Leader from that instant (Section 11), exactly as a closure would leave them — and they keep their account, on the rule this section already states for the leader whose only Cell has closed.

**Everything takes effect at approval, never at request.** New Cell Leaders is defined by when a leadership assignment starts (Section 16), so a request submitted on 30 September and approved on 2 October belongs to October. Nothing about a request is backdated to when it was made.

**Direct creation during initial encoding.** While initial encoding is open (Section 2), Admin may create a Cell and its leadership assignment directly, without a request, and a Network Admin may for a leader of their own Network (decision 0492). That path closes with the phase and is not available afterwards, to either. It needs `cell.approve_leadership` at Whole Church, or across a Network together with the `NETWORK_ADMIN` role, so an account holding it only through *Approves Cells* is refused (decision 0352). A Network Admin is also refused a leader who is a Network root, a Senior Pastor or holds an `ADMIN` or `NETWORK_ADMIN` account, whom the Admin alone makes a Cell Leader (decision 0492, point 6). A Network Admin's refusal for a leader outside their Network is `SCOPE_DENIED`, made before anything is said about the person, so it is the same whether or not the person exists or is archived (Section 8). The Cells page offers *New Cell* to both, and the leader search on it finds a Network Admin's own Network alone.

```text
cell_leadership_requests
- id
- kind                    NEW_CELL | HANDOVER
- prospective_leader_id
- requested_by
- category                J12_KIDS | YOUTH | YOUNG_PRO | COUPLE, required where kind is NEW_CELL
- day_of_week             required where kind is NEW_CELL
- time_of_day             required where kind is NEW_CELL
- state                   PENDING | APPROVED | DECLINED
- decline_reason          nullable, from the fixed list below
- note                    nullable, required where the reason is OTHER
- decided_by              nullable
- cell_id                 required where kind is HANDOVER; for NEW_CELL, null until approval sets it
- restart_of_cell_id      nullable; the closed Cell a NEW_CELL request restarts
- named_cell_category     nullable; the category of the Cell a handover or a restart names, when sent
- named_cell_day_of_week  nullable; that Cell's meeting day, when sent
- requested_at
- decided_at              nullable

cell_leadership_request_members        the three members a NEW_CELL request names (decision 0353)
- request_id
- person_id
```

**A request records what the Cell it names was called when it was sent** (ruling of 2026-10-14, decision 0346). A handover and a restart name a Cell by its identifier, and the sender reads their requests back with no capability because that list returns only what their own account created (Section 7). So the list names such a Cell by the category and day the request recorded at sending, never by the Cell's present ones, which would show a sender a Cell's details after it has left their branch. Both are set together or not at all, only on a request that names a Cell, and never rewritten. A request sent before they existed recorded nothing and is named by its Cell ID.

**The Cell a restart became is named as it was opened** (ruling of 2026-10-14, decision 0347). Where the closed Cells list says what resumed a closed Cell, it names the new Cell by the category and day of the approved request that minted it, which approval created it from and which is never rewritten, rather than by the new Cell's present ones. So the name does not follow the new Cell after it changes or is handed outside the reader's branch. A Cell with no such request is named by its Cell ID.

`kind` is a **closed enumeration**. A third value is an amendment to this section, not a convenience.

`cell_id` is required where the kind is `HANDOVER`, as a check constraint rather than as a note: the per-Cell uniqueness rule below is a partial unique index, and a null does not conflict in one, so a `HANDOVER` row with no Cell would escape the rule entirely.

**A handover naming the Cell's current leader is refused.** The scope rules do not prevent it — that person may well be the actor's own disciple — and the approval would end and reopen one leadership at a single instant, leaving an audited operation that changed nothing and a boundary in the history where nothing happened. Section 4 refuses a sex correction that changes nothing and Section 5 refuses a reassignment to the leader a person already has, both on that reasoning; this is the same case.

**One table rather than two**, and the name says what the workflow is about. Both kinds carry the same state machine, the same decline reasons, the same approver and the same two steps; splitting them would duplicate all four and let them drift. `kind` decides which columns are required, and `cell_id` is the one column meaning something different in each: for a handover it names the Cell at request, and for a creation nothing names it until approval mints it.

**Request states.** A request is `PENDING`, `APPROVED`, or `DECLINED`. Never add another. A `PENDING` request creates no Cell, holds no members (the three a new-Cell request names hold nothing until approval), records no attendance, changes no leadership, and appears in no count or metric.

**Two uniqueness rules, one per kind, and they are not the same rule.** Each answers the ambiguity its own kind actually has.

- **At most one `PENDING` `NEW_CELL` request per prospective leader.** Two of them are indistinguishable downstream: both may be approved, and nothing catches the duplicate, because a leader may legitimately lead many Cells. A partial unique index on the prospective leader where the state is `PENDING` and the kind is `NEW_CELL`.
- **At most one `PENDING` `HANDOVER` request per Cell.** Two handovers of one Cell to two different people are contradictory rather than indistinguishable: both may be approved, and the second silently ends the leadership the first opened. A partial unique index on `cell_id` where the state is `PENDING` and the kind is `HANDOVER`.

**Neither is widened to cover both kinds, and that is deliberate.** A pending new Cell for a person and a pending handover of some other Cell to the same person are different questions about different Cells, both legitimate — this section says in terms that one leader may lead many. Widening the first rule across kinds would make the second unsubmittable rather than declinable, and `DUPLICATE_REQUEST` exists in the list below precisely so that a person adjudicates a case like that rather than an index refusing it.

Declined requests are retained — they are part of the record of how a leader was developed.

**Declining.** Whoever may approve a request may decline it (decision 0352), with a reason, from a fixed list:

- `LEADER_DEVELOPMENT_CONTINUING`
- `TIMING_DEFERRED`
- `DUPLICATE_REQUEST`
- `SUBMITTED_IN_ERROR`
- `OTHER` — requires a note

The list is fixed and not administrator-configurable, for the reason given in Section 13. It is deliberately short and neutral. A decline is a durable record about a named person, and an unconstrained free-text field is exactly where a judgmental label about a prospective leader would be written (Section 1, Principle 7). A decline records that a Cell was not opened at this time. It never records an assessment of the person.

**The requester may decline their own request.** The prohibition above is on *approving* one, and the reason it exists does not carry: the requester benefits from an approval, which is why a second party is required for it, and benefits from a decline not at all. `SUBMITTED_IN_ERROR` is in the fixed list for exactly this, and it is the reason a requester will ordinarily use — a leader who named the wrong person, or who has since learned that the timing is wrong, withdrawing their own request.

Stated rather than left to fall out of the silence, because the alternative is terminal rather than merely stricter. `cell.approve_leadership` was Admin's alone until decision 0352, so on a deployment with one Admin a request that Admin submitted could be approved by nobody — correctly — and declined by nobody either. It would stay `PENDING` for ever, and the per-leader uniqueness rule above would then block every future `NEW_CELL` request for that prospective leader, permanently.

A decline still carries `cell.approve_leadership`, so a leader who holds it nowhere cannot decline their own request; the case this rule reaches is an Admin who submitted one. It changes nothing about who may *approve*.

**A decision is final.** A `DECLINED` request is never later approved, an `APPROVED` one is never reversed, and neither is returned to `PENDING`. What a request asked — its kind, the person it names, the members it names (decision 0353), who submitted it and when — is immutable from the moment it is written; the category, day and time a `NEW_CELL` request asks *for* stay writable while it is `PENDING`, so a mistyped time is corrected rather than declined and resubmitted.

The way forward from a decline is a new request, not a revived one. That keeps the declined row as what this section already requires it to be — the record of how a leader was developed — and keeps `decided_by` and `decided_at` answering who decided and when, which a re-decision would overwrite. Where a decline was `TIMING_DEFERRED` and the timing has since changed, submitting again is the honest record: two requests, two dates, one outcome each.

Reversing an approval is a different operation and is not this one. A Cell created in error is closed (`CREATED_IN_ERROR`, Cell lifecycle below), and a handover completed in error is corrected by handing the Cell back — each an ordinary authorized action with its own audit entry, rather than a decision rewritten in place.

**Seeing the queue.** Pending requests appear on the Admin dashboard (Section 19), and to an account holding `cell.approve_leadership` those it may decide, on *Cells to Approve*, the last tab of the Cells page (decision 0366), carrying its count, each row naming the kind of request, the new leader, the Cell's category, day and time, the members a new-Cell request names (decision 0353), and who sent it (Section 19, decision 0352), and a request's outcome appears to the requester in their own outstanding work (Section 19). Neither is a notification; notifications remain confined to Section 13. This surface is necessary rather than optional: a pending request holds up a real leader's account provisioning, so the person who can act on it must be able to see it.

**Why two steps.** Creating a Cell mints a Cell Leader, and that act moves Current Cell Leaders, New Cell Leaders for the period, and the requesting leader's own progress toward Leaders with 12+ Direct Leaders (Section 16). The requester benefits from the outcome, so a second party is required.

The same shape governs the other actions where a leader would benefit from the result. Archival reduces a leader's own People count, and is performed by Admin or a Network Admin, with no in-app request (decision 0397). Person Merge lowers totals for periods already reported, and is performed by Admin or a Network Admin within their own Network (decision 0519) — not held by Senior Pastors (Section 3, Section 7).

**What the system does not model.** The church communicates a new Cell Leader to the Senior Pastors and their direct leaders outside the application, in conversation. Do not build a notification or an approval tier for that. It is a different thing from the queue above, which is the workflow's own task surface; an approver deciding a request there is the workflow's one approval, not a tier added to it (decision 0352).

### Cell lifecycle

A Cell Group is `ACTIVE` or `CLOSED`. Every count of Cells, Cell Leaders, Cell categories, and Cell members means active Cells unless a report explicitly says otherwise.

#### Closing is declared, never inferred

No period of inactivity closes a Cell. Not three months of `NOT_HELD`, not three months of silence, not any threshold.

The reasoning is the same as for `NOT_HELD` itself (Section 13). A leader honestly declaring `NOT_HELD` through a difficult quarter is engaged and telling the truth; closing their Cell for it teaches them to record `HELD` instead. A leader who has reported nothing has told the system nothing, and inferring closure from silence asserts a fact on no evidence.

Automatic closure would also defeat two rules deliberately written elsewhere. Archiving a Person who leads a Cell is rejected until the Cell is resolved (Section 3); if Cells closed themselves, that decision about their members could be waited out instead of made. And Cell Leader is the qualification for a Leader account (Section 6), so an inferred closure could remove a real leader's system access while they are caring for a sick parent.

Prolonged inactivity is a signal worth surfacing to a person, and Section 15 requires it. It is never an instruction to the database.

#### Closure reasons

Exactly (ruling of 2026-10-16, decision 0355):

- `MERGED_INTO_ANOTHER_CELL` — shown as **Merged into another Cell**
- `LEADER_STEPPED_DOWN` — shown as **Leader stepped down**, with no replacement leader
- `LEADER_MOVED_AWAY` — shown as **Leader moved away**
- `LEADER_LEFT_THE_CHURCH` — shown as **Leader left the church**
- `LEADER_PASSED_AWAY` — shown as **Leader passed away**
- `MEMBERS_STOPPED_ATTENDING` — shown as **Members stopped attending**
- `CREATED_IN_ERROR` — shown as **Created in error**
- `OTHER` — shown as **Other**

`MEMBERS_DISPERSED` is no longer accepted for a new closure. A Cell already closed with it keeps it, shown as **Members dispersed**.

Multiplication is deliberately absent, and must not be added. When a Cell multiplies, a disciple opens a new Cell and the original continues under the same leader. Multiplication creates Cells; it never closes one. A leader who hands a Cell to a disciple and stops leading has not closed anything: that is a handover (Creating a Cell, above), and the Cell continues under its new leader. `LEADER_STEPPED_DOWN` is for the case where nobody takes it on.

Keep every reason factual and free of judgement (Section 1, Principle 7). A closure is an operational fact about a Cell, never an assessment of its leader.

#### What closing does

Closing a Cell is governed by `cell.manage_lifecycle` (Section 7). Creating one is not: outside initial encoding (Section 2), a Cell comes into existence only through the request-and-approve workflow above, and `cell.manage_lifecycle` confers no power to create. Closing is an explicit, authorized, audited action carrying an effective date, a reason and a written explanation. **Only an account holding `cell.manage_lifecycle` at Whole Church closes a Cell** (ruling of 2026-10-16, decision 0355), which by default is Admin alone, **and a Network Admin, whose role carries it across their own Network, closes a Cell there** (decision 0469): the capability held over a subtree does not close. A Leader keeps that subtree default for the second-object check a handover or a restart makes (Creating a Cell, above). There is no request to close; a leader who thinks a Cell has ended says so to the administrator, who talks it through with the Senior Pastors first. **Only an Admin may give the reason `CREATED_IN_ERROR`** (ruling of 2026-10-11, decision 0330), because it takes the Cell out of every past month's # of Cell Groups and # of Cell Leaders (Section 19), and lowering already-reported figures is data correction.

**Every closure carries a written explanation** (decision 0355), in the closure note and within the length it already had: it is what the Senior Pastors read. The database refuses the change to `CLOSED` without one, and refuses it giving `MEMBERS_DISPERSED`; a Cell closed before that ruling keeps the note and reason it had.

On closure, as one transaction:

- the Cell's state becomes `CLOSED` as of the effective date
- the active Cell leadership assignment ends on that date (Section 11)
- active memberships end on that date, preserving every membership record in full (Section 10, Managing Cell membership)
- the open category row ends on that date
- the open schedule row ends on that date

**The last two were settled on 2026-08-29 and this list carried three writes until then**, while two other passages in this section already assumed five. The coverage rule above says a Cell closed part-way through a month has fewer scheduled meetings "because its schedule row opens at approval or **ends at closure**", and the Reopening ruling below argues against reversal partly on what "un-ending its schedule and membership rows" would do. Both presuppose the write this list omitted.

The schedule half is forced independently of that reading: a schedule row left open on a closed Cell keeps deriving one scheduled meeting a week for ever, so Section 12 gives a Cell that no longer meets a coverage denominator, and the figure gets worse every month. The category half has no such consequence and is closed for consistency — the two rows open together at approval, an `ACTIVE` Cell is required to hold one of each, and a rule ending one of a pair needs a reason that does not exist here.

Both halves are constraints rather than conventions, on the same terms as the leadership and membership rules beside them. Migration 0009 enforced the ACTIVE side only and recorded the CLOSED half as an open question; migration 0010 settles it, and 0009's comment stands as written because a merged migration is not edited in place.

Members must be dealt with explicitly rather than silently. Present the Cell's current members at the point of closure, allow them to be assigned to another Cell in bulk, and allow them to be left unassigned by explicit choice. People left without a Cell appear in the attention list in Section 15. Closure is not blocked on reassigning them — `MEMBERS_STOPPED_ATTENDING` has nowhere to send them, as `MEMBERS_DISPERSED` did before decision 0355 — but it must not complete without the decision being made and recorded.

**A destination Cell must be within the actor's authorized scope, under the same scope rule as an ordinary move (Managing Cell membership, above).** The scope is checked under `cell.manage_membership`, as it was before decision 0357 split moving out into `cell.move_members`; that ruling leaves closure unchanged. A leader closing their Cell may place members into Cells they hold scope over and must leave the rest unassigned; they may not put people into a Cell belonging to a branch they have nothing to do with. *Since decision 0355 only a Whole Church holder of `cell.manage_lifecycle`, or a Network Admin, closes. By default that is Admin, who also holds `cell.manage_membership` and `cell.move_members` at Whole Church (decision 0357), so every destination is within scope, and a Network Admin holds both across their Network, so a destination there is; a closer holding `cell.manage_lifecycle` without `cell.manage_membership` over a destination is still bound by it. The rule is unchanged, and the next two paragraphs argue it as it stood when a leader could close their own Cell.*

One rule rather than two, and the asymmetry it passes over is named so the choice is a knowing one. The membership rule was written about a leader **taking** somebody out of a peer's Cell; a dispersal is **giving**, which is the milder act. Giving is still not free: this section makes membership the leader's to manage, and members arriving unrequested change that leader's coverage denominator and every figure Section 16 derives from it, with no decision recorded by the person who now carries them.

What makes the restriction bearable is that this section already built the escape. Closure is never blocked on placing anyone, members may be left unassigned by explicit choice, and Section 15's attention list exists so those people are surfaced rather than lost. The leader places whom they can, leaves the rest, and the cross-branch handoff becomes a conversation between two leaders — which is what it is. The cost is stated rather than discovered: a leader whose members mostly belong in other branches does part of the work and leaves a queue for somebody else, which is the friction Section 5 already imposes on a cross-branch pastoral move, deliberately.

**No row of a closed Cell may end after the Cell did.** The rule holds for leadership and membership rows, and it reaches rows closed by an earlier handover as well as the ones this operation writes — the database enforces exactly that.

**It reaches category and schedule rows too, and there it is stated as "in force at or after the closure" rather than "ends after it".** That is not a softening. A row is in force over `[started_at, ended_at)`, so the two wordings agree on everything except a row of zero length, which is in force at no instant at all — and admitting that one case is what makes a Cell closable.

The case is a pending schedule change. A schedule change takes effect at the start of the following month (Schedule changes, above), so a Cell with one queued holds an outgoing row ending on the 1st and an incoming row starting on the 1st and still open — both carrying timestamps in the **future**. Neither can be ended at a closure earlier than that, because `period_ordered` refuses a period ending before it starts. Under the literal wording that Cell is closable by nobody, its own leader and Admin alike, since a forward-dated closure is not an operation this specification defines.

So the closure ends each such row at the **later of the closure and the row's own start**. A row already running ends at the closure. A row that had not started yet ends at its own start, which makes it zero-length and therefore inert to every as-of read (Section 5) — the honest record of a schedule change that was decided and will now never take effect. A row that had already ended before the closure is left alone.

**A fourth case is the one that has to be said out loud: a row that already carries an `ended_at` reaching past the closure has it moved back.** The outgoing half of a pending schedule change is exactly that, and so is any configuration row on a Cell closed with a backdated effective date. This is the one write in the system that shortens a closed period of an effective-dated row in place, and Section 5 otherwise forbids rewriting such a row.

It is permitted here, and confined: the value replaced is always one that reaches beyond the closure, so what is removed is a period the Cell no longer existed for. Where the closure is dated today that period had not happened yet. Where it is backdated, part of it had — and that erasure is not a new cost, it is the cost this section already accepts in writing for backdating a closure, made concrete: a closure dated to the first of the month leaves that month with almost no scheduled meetings, and the schedule rows are how.

The alternatives are worse and are named so the choice is knowing. Leaving the row is the state the rule forbids. Refusing the closure makes a rescheduled Cell unclosable, which is what two withdrawn formulations did. Closing it and opening a replacement records a schedule for a Cell that has none.

The reach was genuinely undecided until the closure endpoint settled it, and the two wordings had to be told apart rather than assumed equivalent: reusing the leadership rule verbatim is what produced the unclosable Cell, and the reason that rule has its shape — a leadership or membership row can always be ended at the closure instant — is exactly the reason it does not carry (Section 25, rule 19).

**The effective date has a floor: the latest of the `started_at` of every open leadership and membership row on the Cell, and the `ended_at` of every closed one.** Below it the closure would end a period before it began, or leave a row of a closed Cell ending after the Cell did, and the operator would meet a raw constraint violation rather than an answer.

**Category and schedule rows contribute no term, and that is the whole of what makes the floor statable.** They are ended at the later of the closure and their own start, which is satisfiable for any date whatever, so they bound nothing. A floor that included them sat in the future for every Cell with a pending schedule change — which is how three earlier formulations failed, twice by making such a Cell unclosable and once by excluding rows that had not started yet without reaching the outgoing row, which has.

`cells.created_at` contributes no term either, and for a reason rather than by oversight: an ACTIVE Cell always holds exactly one open leadership row (Section 11), the first one starts at the Cell's creation, and a handover leaves a closed row whose `ended_at` is the handover instant. One of the two terms therefore already dominates it in every state the schema permits, and the floor is never empty. A term that can never bind reads as though it were doing work.

**The bound is inclusive**, unlike Section 4's, which is strict. There the strictness is earned: a zero-length row goes inert and silently removes the period it recorded, so the instant itself is not an honest answer. Here a closure dated at exactly an open row's `started_at` closes that row zero-length, and the relationship it records genuinely had no duration. A floor refuses what the schema refuses and nothing more.

**A refusal names the earliest legal date, or says that none exists.** An effective date is a Manila calendar day and the floor is an instant (Section 20), so the earliest legal date is the first Manila midnight at or after the floor — the floor's own day where the floor falls exactly on it, and the day after otherwise. Where that day is later than today the closure cannot be backdated at all, and the refusal says so and points at submitting no effective date, which always succeeds. That is the ordinary case rather than a corner: a Cell whose membership changed today has a floor inside today. Naming tomorrow would be naming the one answer guaranteed to be refused again, which is the failure Sections 4 and 5 already write this refusal to avoid.

**"Always succeeds" is unqualified here and qualified in Section 4, and the difference is the inclusive bound two paragraphs above.** Section 4's floor refuses a date at or before it, so two operations landing in the same millisecond tie and the tie is a breach — which is why that section states the undated outcome with an exception — "succeeds in every case but one" — and answers `RESOURCE_BUSY` for it. Here a date exactly at the floor is legal, so a floor read from rows already written can never refuse an undated closure, whose instant is at or after every one of them. Reaching that refusal would need a row stamped ahead of the clock, and nothing writes one. The branch is kept as a fail-safe rather than removed, because the floor is read from rows rather than guaranteed by a constraint, and it answers `RESOURCE_BUSY` if it ever fires.

Stated because Section 4's qualification was in fact copied into this section once, in the change that added it there, and the reason for it did not carry. That is the same failure this section records under **What closing does**, where reusing the leadership wording verbatim produced the unclosable Cell (Section 25, rule 19).

**The floor says how far back a closure *can* be dated; `records.backdate_effective_date` says who may date it back at all.** The two are independent, and were settled separately — this half before the floor was. Any effective date earlier than the current day requires that capability (Section 7), which is Admin's.

**Earlier than the current *day*, and an effective date equal to today is not backdating.** It resolves to Manila midnight and so is hours behind the instant an undated closure takes, but the harm this rule guards is a closure reaching back to the first of the month, and nothing inside the current day reaches it. An implementation stricter than this refuses a request the rule permits, and the closer meets a capability refusal where the floor is what actually applies.

**A backdated closure also requires a note, and the closure reason is not it.** Section 7 says backdating "always requires a reason"; every closure already carries one from the fixed list, so reading that requirement as satisfied by the closure reason makes it vacuous and backdating adds nothing to what an ordinary closure records. What is owed is an explanation of the *backdating*, which is what Section 5 requires of a backdated reassignment and for the same reason — a correction to the past that moves totals already reported has to say why. The `effective_date.backdated` audit entry carries it.

**One note carries both, whatever the reason.** Since decision 0355 every closure already requires a note of its own, so this rule adds no field — the same note explains the closure and its date. That is a weaker outcome than a separate field for the backdating and it is accepted rather than papered over: the alternative is a second free-text field, which is structure this specification does not otherwise describe and which Section 26 would have to index, to obtain a distinction nothing can enforce. Two sentences in one note is what a person actually writes, and the audit entry preserves it whole. *Until decision 0355 only `OTHER` required a note, and for the other reasons the note existed only because the closure was backdated.* The closer may always date a closure today, so nothing is blocked — what they give up is an accurate scheduled-meeting count for the days between the Cell's last meeting and the closure being recorded.

That trade is deliberate, and the reason is the coverage line rather than consistency with Sections 4 and 5. A leader who has submitted nothing all month and then closes the Cell effective the first of it leaves that month with almost no scheduled meetings, and the record of their silence goes with it. Section 13 exists to obtain honest reporting, and a date field that quietly erases a month is the same defeat as a status that punishes honesty. Letting the closer reach back within the open reporting month — the window Section 13 gives attendance — was considered for its consistency and rejected for handing that vector to every leader, inside exactly the period where it does most damage. *That argued against a leader closing their own Cell, which decision 0355 has since withdrawn; the rule stands for the Whole Church holder who closes now.*

**A closure takes both of this system's lock classes, in the order Section 5 states: the people first, then every Cell it touches.** It changes a Cell's state and writes a membership row per dispersed person, so it needs both — and a membership write already takes that pair in that order, which fixes it rather than leaving it to be chosen.

The people are known from the request rather than from a read, which is what makes the ordering possible at all: this section already requires an explicit decision about every member, so the list arrives with the closure. That list is bounded in length, and Section 22 carries the number and the code because a bound a client cannot discover is one it meets as an unexplained refusal. What it owes after the locks is a check that the list is the Cell's actual current membership, refusing where it is not — a member added or removed since the client read the roster means the decision was made about a different list, and the closure asks for it to be re-read rather than proceeding.

The Cell being closed is taken at the strength its own write needs; each dispersal destination is taken only strongly enough that it cannot close underneath the memberships being written into it, which lets ordinary membership work on those Cells proceed alongside. Section 5 carries what each strength is and why taking a row twice is what breaks the rule.

**Three orderings were written before this one and each was refuted**, the last by reproducing a deadlock, and every one of them read as sound. What settled it was execution: each clause is held by a case that fails without it, and the two shapes that used to deadlock are kept as cases that still do, so the rule cannot quietly regress into one of them.

**Scope over every Cell the operation touches is checked again inside the closure's own transaction, after whatever locks it takes.** The guard decides on the connection pool before the transaction opens, so a handover landing in between leaves its answer describing authority the actor no longer has — the staleness Section 24 records for an intermediate ancestor, reached here through the Cell rather than through the tree. The guard's decision stays the one that refuses early and cheaply; the check after the lock is what the write actually rests on. It reaches the Cell being closed and each dispersal destination, under the capability each of those is governed by — authority to close a Cell says nothing about where its members may be put.

The same applies to an ordinary membership move, whose destination the guard decides on the same terms and which now re-checks it inside its own transaction as well. That half was owed and unbuilt for one slice: the membership endpoint re-checked only the *source* Cell, which the guard never resolved at all, and left the destination resting on an answer taken before the request queued.

A closed Cell keeps its Cell ID permanently. The ID is never reused, for the same reason a Member ID is not (Section 3).

Attendance already recorded against a closed Cell remains exactly as recorded, and historical reports for periods before the closure are unaffected. A Cell closed mid-month simply has fewer recorded meetings that month, and the denominator follows automatically (Section 12).

#### Reopening

A closed Cell is not reopened as an ordinary action. Where a ministry restarts, create a new Cell.

**A closure is not reversed, including one recorded in error.** A Cell that was closed by mistake is corrected the same way a ministry that restarts is served: create a new Cell. The mistaken closure stands in the record, with the reason and the audit entry it carried.

Three answers were weighed and this is the one that needs no exception to a rule stated elsewhere. **Reopening the ended rows** conflicts with Section 5, which never overwrites a row in place, and it moves months already reported: a Cell closed through March and April had no recorded meetings and no members, and un-ending its schedule and membership rows retroactively gives those months a denominator, against Section 3's reproducibility guarantee. **Opening new rows at the reversal date** is honest about the period the Cell spent closed and forces a third case into the schedule rule above, which exists to keep a month holding exactly one schedule.

Refusing costs something real and it is stated rather than discovered: a Cell closed by mistake keeps its closed record, and its history is split across two Cell IDs. That is tolerable because this section already accepts that a Cell ID is never reused, that gaps are expected, and that the ID encodes nothing — and because closure is not an easy accident. It needs a capability, a reason from a fixed list, and an explicit recorded decision about every member.

It also follows the shape this specification uses wherever two rules meet: reject and require the conflict resolved, rather than resolving it silently (Section 4 for a Network change, Section 3 for archiving a Cell Leader).

### Cell Membership

Cell membership is a distinct, explicit relationship from Cell Leadership (Section 11) and Cell Attendance (Section 12).

Model membership historically, e.g.:

```text
cell_memberships
- id
- person_id
- cell_id
- started_at
- ended_at nullable
- source/reason (optional)
```

**This shape carries no `actor_id`, and that is a decision rather than an omission.** Every membership change is audit logged with actor, person, Cell and effective date (below, and Section 21), so the actor is recorded — in `audit_log`, where it is recorded for every other operation too. `pastoral_assignments` is the closest analogue in this specification, is the most heavily authorized and audited relationship in the system, and carries no actor column for the same reason. `cell_categories` and `cell_schedules` differ because each states a configuration decision about a Cell rather than a relationship between two Persons, and Section 10 gives each of them an actor in its own shape.

A person currently belongs to a Cell when they have an active (not ended) Cell membership record for that Cell.

A Cell member is assigned to exactly one active Cell Group at a time. This is distinct from Cell Leadership: a Cell Leader may lead multiple Cell Groups (conducting different Cell meetings for different sets of people, Section 11), but an ordinary member's active assignment is always to a single Cell.

A Cell's monthly denominator is its own recorded meetings and is never combined across every Cell the same leader happens to lead (Section 12). For example, if Mark leads `CELL-001842` (Youth) and `CELL-002193` (Young Pro), Juan — assigned to `CELL-001842` — is evaluated only against `CELL-001842`'s meetings; `CELL-002193`'s meetings are not part of Juan's denominator. Do not introduce a "primary Cell" concept — the single active assignment already defines this relationship.

**A person's attendance is recorded against the Cell whose meeting they attended**, always, and moving between Cells never alters a record already made.

How a person who moved is presented in monthly reporting is defined in Section 12: they appear in the report of each Cell whose meetings they attended. Whether that is the right answer is open, and Section 12 records it as a fairness question rather than a Stop Condition — an implementer follows the rule and does not stop.

What holds regardless: their attendance at each Cell stays in that Cell's meeting records; they are counted once at leader and Network scope; and they remain in Total People and in Participation (Section 16) whatever their Cell membership.

At leader and Network scope this changes nothing, because those totals deduplicate with `COUNT(DISTINCT person_id)` (Section 12) and the person is counted once regardless of how many Cells they passed through.

### Only members are recorded

Cell attendance is recorded only for the Cell's own members. The roster for a meeting is exactly the people holding an active membership of that Cell on the meeting date.

Where a meeting was rescheduled (Section 13), the roster is taken from the **actual date the meeting took place**, not the date it was originally scheduled for. Membership can change between the two, and the roster should be the people who could actually have been there. The meeting still belongs to its original reporting month; only the roster follows the actual date.

There is no visitor or guest state. A person coming to a Cell for the first time is added as a member by the leader, and then recorded present. A person is either a member of the Cell or is not recorded against it.

This keeps one list on the leader's screen rather than two, and keeps the roster, the membership, and the monthly denominator the same set of people.

Attendance at another leader's Cell is not recorded. Someone who visits a Cell they do not belong to is not marked present there, and their own monthly denominator remains their own Cell's meetings.

The consequence is accepted deliberately: a person who attends once and does not return remains a member until removed, and counts toward that leader's member total. Removing them is an ordinary authorized action (below), made by their Primary, the Admin or a Network Admin since decision 0357, so this is routine tidying rather than a defect. Do not compensate for it by inventing a visitor state or by expiring membership automatically — membership ends when a person ends it (Section 10, Cell lifecycle applies the same principle to Cells).

Cell attendance still never creates or ends membership by itself. Membership changes only through the explicit workflow below, and marking someone present is not that workflow.

### Managing Cell membership

Two capabilities divide it (ruling of 2026-10-16, decision 0357). **`cell.manage_membership`** adds somebody who is in no Cell, and is held by the Cell's current leader over their own Cells, by any leader upline of that Cell's leader acting within their own authorized pastoral subtree, by Admin, and by a Network Admin across their own Network (decision 0469). **`cell.move_members`** moves a member out of a Cell, to another Cell or to none, which is removing them. It is held by a Leader ticked *Moves people* over their own subtree (Section 7), meant for the Primaries, by Admin, and by a Network Admin across their own Network; a Senior Pastor holds neither (decision 0326). A move needs it over both Cells, so a move to a Cell in another branch is made by the Admin or that Network's Network Admin, once the two Primaries agree, and nothing is requested in the application. Adding somebody already in another Cell is a move. The old Cell's leader is not asked. A leader without it is offered no move and no removal, and reads that moves to another Cell are made by their Primary.

A person has **at most one** active Cell membership. Zero is legitimate: a Person who attends DCC but belongs to no Cell, a newly encoded Person, and an archived Person all have none.

Moving a member from one Cell to another closes the current membership and opens the new one **within a single transaction**. It must never leave two open memberships, and never silently drop a person out of every Cell. Enforce with a uniqueness constraint over the person where `ended_at` is null, exactly as pastoral assignment does (Section 5).

**A person's current Cell is read from the person** (ruling of 2026-09-15). `GET /api/v1/cells/people/{id}/membership` returns the Cell the person currently belongs to, with that Cell's current leader, or none, and separately the Cells the person currently leads (Section 11), because a Cell's leader holds no membership row and leading a Cell counts as having one, as it does on the people-without-a-Cell list (Section 15). It carries `cell.view_subtree`, resolved against the person, and names no period, so it asks about now: the actor must hold the person in scope today. A person who does not exist answers `NOT_FOUND`. A list's people are read together through `GET /api/v1/cells/people/membership` (decision 0308). Resolving through the person rather than through the Cell's leader shows a reader the Cell, and its leader's name, of somebody in their scope whose Cell is led outside it, and nothing of that Cell's other members (Section 8). It returns the two apart and settles nothing about whether a Cell's leader is a member of their own Cell.

The member and the Cell's leader must belong to the same Network, consistent with the homogeneous-network rule (Section 4). A Network change must not leave a person holding a membership the rule no longer permits; resolve both together or reject the change (Section 4).

Cell membership does not have to mirror pastoral assignment. A person may be pastorally under one leader and a member of another leader's Cell. These are separate relationships (Section 1, Principle 3), and neither one changes the other. **But somebody in no Cell, added directly, must be within the actor's own scope** (ruling of 2026-10-25, decision 0389): on `POST /api/v1/cells/{id}/members`, `cell.manage_membership` must cover them as well as the Cell, so a leader adds only people they oversee, and somebody from another branch is added by an actor whose grant reaches them, the Admin. It is decided before the person is read, so the refusal, `SCOPE_DENIED`, says nothing of whether they exist or are archived (Section 8). Somebody already in a Cell is moved, which `cell.move_members` over both Cells decides as before (decision 0357), so a ticked Primary still moves a member between two of their own Cells whoever pastors them. **A refused move of somebody outside the actor's scope gives that same refusal** (ruling of 2026-10-26, decision 0390): the same code, words and empty details whether or not they are in a Cell, so the answer says nothing of their membership (Section 8). It is decided before anything about the person, so neither that they are already in this Cell nor that a merge absorbed them is told apart. Only a move the actor may make is told apart, and its Cells are inside their branch. For somebody they oversee the move's own refusals are unchanged, their Cell being visible to them under `cell.view_subtree`. A new Cell's three members keep decision 0369's rule, named by the requester from beneath them.

Archiving a Person ends their active Cell membership from the archive effective date, preserving the membership record in full. Restoring them does not automatically restore the membership; re-adding them to a Cell is a separate authorized action.

**Three refusals, settled on 2026-08-29 because the membership endpoints could not avoid answering them and this section was silent.** Each answers `INVARIANT_VIOLATION` (Section 22): they are rules about what may be recorded, whoever submits it.

- **An archived Person is not added to a Cell.** This section already ends their membership at archival and makes re-adding a separate action after a restore; it did not say what happens to a request naming somebody still archived. Every neighbouring rule points one way — Section 5 refuses an archived Person as the destination of a pastoral assignment, Section 3 refuses archiving somebody who leads a Cell — and an archived Person does not acquire new live relationships.
- **A Person absorbed by a Merge is not added.** The surviving Person holds the identity (Section 3), so the request names a record that is no longer anybody.
- **Adding somebody already in the Cell is refused.** Section 4 refuses a sex correction that changes nothing and Section 5 a reassignment to the leader a person already has, both because an audited operation whose before and after are identical misleads whoever reads the log. Here it would also put a boundary in the membership history where nothing happened, so "how long in this Cell" answers wrongly ever after.

Whether the first two should additionally be database constraints is open, and the asymmetry an earlier version of this sentence claimed does not exist: `pastoral_assignments` carries no constraint for the archived-or-merged rule either. Both are application-layer checks today — `assertLeaderIsAssignable` for a pastoral edge, `CellsMembershipService` for a membership — and the open question is whether either should become a constraint, not why one is and one is not.

Every membership change is audit logged with actor, person, Cell, and effective date (Section 21). **A Cell's Members page says who added a member, where it was not the Cell's own leader** (ruling of 2026-11-10, decision 0464, the owner's choice from screenshots, who kept every holder able to add rather than the Cell's leader alone): `GET /api/v1/cells/{id}/members` gives each member `added_by`, the Person behind the latest *added* or *moved* entry naming that Cell, read from that entry rather than stored on the row; null where that Person is the Cell's current leader or no entry names anybody. A new Cell's starting members are named by whoever sent its request, who chose them, rather than by its approver. It discloses who made the membership the reader is already looking at and nothing else of the log, so it is not the audit log read `audit.view` guards.

Cell membership, like Cell Leadership and Cell category, must preserve history so that current and past membership can both be determined.

---

## 11. Cell Leadership

Do not model Cell Leader merely as a free-text role.

Prefer an explicit leadership assignment, e.g.:

```text
cell_leaderships
- id
- person_id
- cell_id
- started_at
- ended_at nullable
```

A person is a current Cell Leader when they have at least one active Cell leadership assignment on an `ACTIVE` Cell (Section 10). Closing a Cell ends its leadership assignment on the closure effective date; a leader whose only Cell closes is no longer a current Cell Leader from that date, and this is recorded rather than inferred.

**An `ACTIVE` Cell has exactly one active leadership assignment, and a `CLOSED` Cell has none.** Not at most one: a Cell with no leader is not a state this system has, and it must be impossible rather than merely unusual.

Three rules lose their subject at once if it is possible. `cell.manage_membership` is held first of all by the Cell's current leader (Section 10), and there would be nobody. A Cell takes its Network from its leader, which is what the same-Network rule on membership compares against and what approval revalidates (Section 10) — and it would be underivable. And Cell attendance is recorded by a leader against their own Cell (Section 12), with no one to record it.

Enforce it as a **deferred** constraint trigger, on both tables. Deferred is what lets a Cell change hands at all: ending one assignment and opening another leaves the Cell momentarily with none, and a check firing at COMMIT sees only the state the transaction ends in. Any operation that replaces a Cell's leader is therefore a single transaction, whatever workflow authorizes it. The partial unique index over `cell_id` where `ended_at` is null still carries the *at most one* half (Section 5); this carries the *at least one*.

**A trigger is the weaker mechanism, and it is chosen knowing that.** This system has twice replaced a constraint trigger with a denormalized column under a partial unique index — the Senior Pastor slot and the Network root seat — because `pg_restore --disable-triggers` skips a trigger and never skips an index, and a restore is exactly when nobody is watching. Both of those enforce *at most one of something*, which is what a unique index expresses.

This rule is the opposite shape. "At least one" is a statement about a row that is **absent**, and no unique index constrains an absence: a `cells` row carrying its leader as a column would need that column to be non-null, which forbids the momentary state a change of leader passes through, and it would still need a two-table check to keep the column honest against `cell_leaderships`. The restore weakness is accepted rather than designed around, and what makes it tolerable is that a leaderless Cell is visible: every screen that names a Cell names its leader.

Both causes are defined operations rather than possibilities left open. A closure is Section 10's, and a Cell changing hands is Section 10's request-and-approve workflow, whose approval performs the two writes in one transaction for exactly this reason. A closure is never reversed (Section 10, Reopening), so there is no third path by which an `ACTIVE` Cell could find itself without a leader.

The leadership assignment record itself is preserved in full. History shows that the person led that Cell for that period.

Cell Leader is the normal qualification for a standard Leader login account.

### What "qualifies as a leader" means

For counting — Direct Leaders (Section 5) and Leaders with 12+ Direct Leaders (Section 16) — a person qualifies as a leader when they are a **current Cell Leader**: they hold at least one active Cell leadership assignment on an `ACTIVE` Cell.

Leadership is earned by leading a Cell, not conferred by designation. There is no commissioning flag and no leader role existing apart from actually leading a Cell.

**Section 28 records graduation from the church's schools, SOL 3 among them, and a graduation confers no leadership** (the second ruling of 2026-09-16). It records that somebody completed a school, or attended the Encounter. It grants no role, no capability and no authorization anywhere (Section 1, Principle 3), and it puts nobody into the count this passage defines: a person qualifies as a leader by holding an active leadership on an `ACTIVE` Cell and by nothing else. This church has SOL 3 graduates who lead no Cell, which is why the rule is stated here rather than assumed. *This paragraph read "no commissioning flag, no graduation status" until 2026-09-16, when a graduation status was created; the clause that mattered is the one that survives.*

A person with disciples but no Cell is not counted as a leader. They remain in Total People, they appear in the pastoral tree, and their own disciples count normally. They enter the leader count when their Cell opens.

**Qualification is not filtered by recent activity.** A leader whose Cell has met irregularly, or who has honestly declared `NOT_HELD` through a difficult season (Section 13), remains a current Cell Leader. Filtering the count on recent meetings would remove a leader for reporting truthfully, and would make every development metric flicker month to month with the timing of submissions.

The expectation of weekly meeting is real, and it is enforced through the Cell rather than through the count. A Cell that has genuinely stopped meeting appears on the attention list (Section 15), and a person closes it. Closing ends the leadership assignment, and that is what removes the leader from the count — a recorded human decision, never a filter applied at report time.

**Authorization never consults this definition.** Whether someone may reassign a person, manage Cell membership, or take attendance depends on their capability grant and their position in the pastoral tree (Section 7), not on whether they currently lead a Cell. A leader who has stepped back from leading keeps managing the people pastorally under them. Hierarchy position and system permission are separate concepts (Section 1, Principle 3).

---

## 12. Cell Attendance

Sidebar: recorded under `Record` and read under `Reports` (Section 19, ruling of 2026-09-14).

Cell Attendance uses the same familiar checklist UX as DCC but is a separate attendance domain.

DCC attendance and Cell attendance must never automatically create each other.

Cell attendance is face to face. Only physical attendance at the Cell meeting is recorded; online or remote participation creates no attendance record and affects no classification, monthly attendance bucket, total, or Participation report. This mirrors DCC (Section 9), and for the same reason: recording attendance is the leader's responsibility for the people in front of them.

### Cell classification

Cell has its own independent classification journey:

- 1st Cell attendance -> VIP
- 2nd -> 2nd Timer
- 3rd -> 3rd Timer
- 4th -> 4th Timer
- 5th+ -> Regular

A person may therefore be DCC Regular and Cell 2nd Timer, or vice versa.

**The Cell meetings a person attended before the system count too** (ruling of 2026-12-01, decision 0521), by Section 9's rule for the Sundays: a period reads the latest count whose week begins on or before its last day, and a closed week or month keeps the stage it was reported with. One person's Cell stage is read at `GET /api/v1/cells/people/{id}/attendance`, under `cell.view_subtree` against the person, as their current Cell is (decision 0248). It counts the meetings recorded here, across the record kept and every record merged into it, by the monthly figures' rule, with the count before the system beside them. The person's page shows it as *CG stage* on the Cell Group card.

Unless church rules later state otherwise, treat Cell classification as a Cell-ministry attendance history rather than resetting a person simply because they attended a different Cell Group.

### Cell monthly reporting

Two artifacts, doing two different jobs. Conflating them is a mistake this specification made twice and reversed twice; the note at the end of this section records why.

- The **monthly report** is statistical. It reconciles, it is reproducible, it aggregates. Its population is the people who attended.
- The **roster view** is operational. It shows a leader every member and who came. It reconciles with nothing, because it makes no statistical claim.

#### Classification

Population: the unique people who attended this Cell at least once in the reporting month.

- VIP
- 2nd Timer
- 3rd Timer
- 4th Timer
- Regular
- Total unique people

Classification is **evaluated as of the end of the reporting month**, from the attendance history standing at that moment. A person who was a VIP in October and attended again in November is a VIP on October's report forever. Without this rule a closed month's figures move every time someone attends again, which Section 20 forbids and Section 3 makes a reproducibility guarantee.

Classification carries no denominator, so it aggregates at any scope: a person's bucket is the same figure whichever Cell they attended.

**A week, a quarter and a year take the same rule** (ruling of 2026-09-25, decision 0293): the unique people who attended a Cell in the period, each at the stage reached by its last day. A week runs Monday to Sunday (decision 0054); quarters and years are the calendar's. A period still running shows the stage so far and says it is open; one that has not begun is not reported. Periods are never added together, because a person counted in three weeks is one person in the month.

#### Monthly Attendance

Population: the same unique people who attended this Cell at least once in the month. Both views therefore cover the same people and reconcile to the same total (Section 20).

Each Cell has one logical scheduled meeting per week of its configured schedule (Section 10, Schedule changes), and a Cell running for a whole month therefore has 4 or 5 **scheduled** meetings. *Per week of its schedule, not per calendar week: a schedule change takes effect on the first of a month while a week begins on a Monday, so a week straddling that boundary can hold two scheduled meetings under two schedules, reporting in two months. That is why a meeting is identified by its scheduled date rather than by its week (Section 13).* A Cell created or closed part-way through a month has fewer, and that is not an anomaly.

**A scheduled meeting dated when the Cell had no member is not owed** (owner, 2026-10-29, decision 0409). "Had a member" is the roster's own rule (Section 13): a membership whose Manila start date is on or before the meeting's date and whose end date, if any, is on or after it. Such a meeting is in no coverage denominator, is not behind, and is on no recording list, *Update Records*, *CG Records Due* and Recording Status included; it is not recorded either (Section 13). A Cell's leader holds no membership, so a Cell with only its leader owes nothing. It keeps the denominator out of a leader's hands: no screen or route ends a membership in the past except a closure, which ends the schedule with it, so no past meeting stops being owed (a future Admin tool that ends one in the past must say what happens to the meetings it owed, owner, 2026-10-30); a membership opened in the past, as a backdated closure's dispersal opens one, only makes more of a Cell's past meetings owed. A record already made on such a date stays as it was; the Reports figures and a Cell's own meetings page match records to owed meetings, so it is in neither term there, while the Cells list counts records on their own and its numerator counts it. **It reaches months already reported** (owner, 2026-10-30): a past month's Cell coverage may drop, and stored months were computed again once (migration 0034).

Scheduled meetings are not the denominator. The denominator is the meetings that actually took place and were recorded:

```text
N = count of HELD + RESCHEDULED meetings
    for the Cell, in that month
```

`NOT_HELD` meetings are excluded. Nobody can attend a meeting that did not take place, and counting one would mark every attendee absent for something that never happened.

Unreported meetings are excluded. An unreported meeting is an absence of data, not a fact about attendance (Section 13). Treating silence as non-attendance penalises disciples for a record their leader has not yet submitted.

Buckets are derived from N:

- Once
- Twice
- Thrice
- ... continuing to N-1
- Completed (N/N)
- Total unique people

`Completed` means attendance at every recorded meeting of this Cell in the month. Never label buckets from the calendar count.

**Where N is zero**, the Cell recorded no meetings, so nobody attended and the population is empty. The view shows the coverage line alone and no buckets.

**Where the *denominator* is zero — the Cell scheduled no meetings in the month — the line reads `0 of 0`, it is shown, and the Cell stays in an aggregate coverage denominator contributing zero to both terms** (ruling of 2026-09-09). It is reachable without any backdating: a month after the Cell's closure has no schedule row in force. Dropping such a Cell from the aggregate would break the ground this section gives for coverage leading — that its denominator is derived rather than submitted, so "recording less makes coverage worse, never better" — by making disappearance from the denominator a way of recording less and looking no worse. The arithmetic costs nothing, since adding zero to both terms changes no ratio; what it preserves is the denominator's **membership**, so a leader's aggregate names every Cell they hold rather than every Cell that happened to have a schedule. The line is shown rather than suppressed because Section 5 already treats `0 of 0` as evidence — "the coverage line being the evidence that its leader reported nothing" — and because suppressing it removes the one figure explaining a Cell that shows nothing. It is not an error state and carries no warning colour (Sections 13, 17 and 19): a Cell closed last month has done nothing wrong. *Listing such a Cell while excluding it from the figure was rejected: a figure and the list explaining it must be over the same set, or the rows do not add up to the total beside them.* Do not render a `Completed (0/0)` bucket: with no meetings there is nothing to complete, and a bucket whose condition every person satisfies is not a bucket.

Every Cell monthly attendance view shows recording coverage beside the buckets, as a single line — for example `4 of 5 meetings recorded`. Coverage is never a bucket and never a status.

Coverage is what stops a thin record reading as a strong one. A Cell that records one meeting of four and reports every attendee as `Completed (1/1)` is not a complete Cell, and the coverage line says so on the same screen, factually and without judgement.

#### Monthly Attendance does not aggregate

**Bucket views exist at Cell scope only.** At leader, Network and Whole Church scope, report unique people, classification, and coverage — never monthly-attendance buckets.

N belongs to a Cell. Two Cells in the same month can hold N = 5 and N = 2, so a member of the second who attended twice is `Completed` while a member of the first who attended twice is `Twice`. Placing both in one column makes aggregate `Completed` mean "attended everything their own Cell happened to record", which is inflated by exactly the Cells that recorded least. A leader recording one meeting a month would contribute the most `Completed` people in the Network.

That is the pattern Section 13 removes from meeting status, reappearing in a denominator. It is not fixable by relabelling, because the buckets have no common axis to relabel onto.

DCC aggregates precisely because it does not have this problem: there is one applicable event set for the whole church in a month, so every person shares one N (Section 9). The asymmetry is real and deliberate, not an inconsistency between the two domains.

#### The roster view

The monthly report cannot show a leader who did **not** come, because its population is people who attended. That person is often the one most worth seeing, so the leader gets a second artifact for it.

The roster lists every current member of the Cell with their attendance for the month — which meetings they attended, and whether they attended at all. It is available to the Cell's leader, their upline within scope, Admin, a Network Admin of its Network, and Senior Pastors.

It is an operational list, not a statistical report. It carries no buckets, no classification, and no totals that must reconcile with anything, and it is never aggregated across Cells. It reflects membership as it currently stands, so unlike the monthly report it is **not** reproducible for a past period and must not be presented as though it were.

Keep the wording factual. A member with no attendance is shown with no attendance; nothing labels them, scores them, or orders members against one another (Section 13).

#### Scope

A Cell report belongs to the Cell's leader. It appears within the authorized scope of that leader, their upline, Admin, a Network Admin of its Network, and Senior Pastors (Section 15). It is not resolved through the pastoral leader of each individual member, who may differ — membership need not mirror pastoral assignment (Section 10).

#### What is deliberately unsettled

Three questions about Cell monthly attendance remain live. Two have defined behaviour and are open only as to whether that behaviour is right; the third has none.

The rules above **do** define what happens in each of the first two cases. What is unsettled is whether the answer is the right one:

- A person who attended a Cell and has since left appears in that Cell's report, because the population is who attended it. Whether a leader should see someone no longer theirs is open.
- A member who joined part-way through the month is measured against the Cell's whole month, so `Completed` is unreachable for them and they read the same as a full-month member who came once. Whether that is acceptable is open.
- What an aggregate view should offer in place of buckets, beyond unique people and coverage, **was** genuinely undefined and is settled below (ruling of 2026-09-04).

The first two are fairness questions with a defined behaviour behind them; an implementer follows the rules above and does not stop.

#### What an aggregate view offers instead

**Nothing further. Unique people, classification and coverage are the whole of it** (ruling of 2026-09-04), and coverage is the figure to lead with — except on the two Senior Pastors' attendance tabs, which show none (decision 0327), and a Full view leader's, which show none either (decision 0363). Both read whether their people have recorded on Record's *Recording Progress*.

The reason is not that no replacement could be designed. It is that **the bucket denominator is self-reported**, and every candidate replacement inherits that. `N` counts the meetings a Cell actually recorded, so any figure expressed as a share of `N` rewards a Cell for recording fewer meetings — including the obvious repair of normalising each person against their own Cell's `N` before aggregating. That removes the cross-Cell inflation described above and leaves the incentive untouched: a person at one of one still outranks a person at three of four. The constraint this section already sets is the test, and it is about the incentive rather than the arithmetic — *no bucket rewards a Cell for recording fewer meetings*.

**Coverage does not have that property, which is what makes it the headline.** Its denominator is derived from the Cell's configured schedule against the calendar (Section 10), not from what anybody submitted. Recording less makes coverage worse, never better. It is the one figure on the screen that cannot be improved by doing less of the work it measures.

Classification aggregates for the reason already stated — it carries no denominator — and unique people is a count. So the three that aggregate are exactly the three that have no self-reported denominator between them, which is why the list is closed rather than merely short.

Where a pastor needs to act rather than to read, the idiom already exists and needs no new metric: an attention list, filtered and never ranked, of the Cells whose coverage is low — the same shape Section 13 names for meetings awaiting a record, and permitted by Section 15. That is a list of Cells to help, not a score.

Each of the first two was previously "fixed" by changing the definition, and each fix broke either reconciliation (Section 20) or reproducibility (Section 3). Settle them against real data during implementation, verify with the reconciliation tests, and record the ruling here.

Whatever answers them must satisfy all of: every person in the population lands in exactly one bucket of each view; both views sum to the same total; a closed month's figures never move; no bucket rewards a Cell for recording fewer meetings; and no person's silence is reported as another person's absence.

---

## 13. Cell Meeting Status

Exactly three user-facing statuses exist:

- `HELD` — shown to users as **Met**
- `RESCHEDULED` — shown as **Moved**
- `NOT_HELD` — shown as **Did not meet**

Never add other statuses. Stored enum values must never appear in the interface. Use the plain-language labels above so wording cannot drift from screen to screen.

**`HELD`** — the meeting took place on its scheduled date. Attendance is recorded against it.

**`RESCHEDULED`** — the meeting took place, or is planned, on a date other than its scheduled one.

**`NOT_HELD`** — the responsible leader explicitly reports that the meeting did not take place and is not being made up. A reason is required. No attendance is recorded.

### NOT_HELD is declared, never inferred

No job, deadline, or process may convert an unreported meeting into `NOT_HELD`. An unreported meeting means the leader has not yet told the system what happened. It does not mean the meeting failed to occur. Writing `NOT_HELD` from silence records a fact nobody established, and creates a false record that must later be corrected.

An unreported meeting is therefore not a status at all. It is an outstanding task, shown to the responsible leader as a meeting awaiting a record, and reflected in reports only through the coverage figure (Section 12).

**Where its state is shown, it reads *Not recorded***, in words and never a colour (ruling of 2026-10-13, decision 0338). It was *Awaiting a record*.

### Reasons for NOT_HELD

Exactly:

- `LEADER_UNAVAILABLE` — shown as **Leader could not be there**
- `WEATHER_OR_CALAMITY` — shown as **Weather or calamity**
- `HOLIDAY_OR_CHURCH_EVENT` — shown as **Holiday or church event**
- `NO_MEMBERS_AVAILABLE` — shown as **Members could not come**
- `OTHER` — shown as **Other**, and requires a note

The reason is required. The list is fixed and is not administrator-configurable: reasons that can be edited at runtime make reporting incomparable across periods. Adding a reason is a deliberate change to this specification. Review `OTHER` notes periodically, and promote a recurring one into the list on the evidence.

Reasons follow normal pastoral scope and are recorded in the audit log with the meeting.

### Leader present, nobody attended

If the leader was present and the meeting was available, the meeting is `HELD` with zero attendance. It counts in the denominator, and every member is recorded as not having attended. The opportunity existed, and that is the fact worth keeping.

`NO_MEMBERS_AVAILABLE` applies only where it was known in advance that no one could attend, so the meeting was not held. The interface must say so where the reason is chosen.

### Who conducted the meeting

Record `facilitated_by` on the meeting. It is nullable and defaults to the meeting's responsible leader — whoever led the Cell on its date, by the rule below, and not whoever holds the Cell when the record is entered. A meeting submitted after a handover would otherwise default its facilitator to somebody who was not in the room. A handover on the meeting's **own** day is the one case where the default can still name somebody who was not there, and the rule below states that cost rather than avoiding it; this field is how a leader says who actually ran the meeting.

**A facilitator must be a Person who exists, and that is refused rather than left to a foreign key** (ruling of 2026-09-04). It is the only field on this route carrying an identifier a caller chooses and nothing else resolves, so a well-formed body naming an absent Person reached the constraint and answered `INTERNAL_ERROR` — Section 22's named failure mode.

**Any current Person may be the facilitator** (ruling of 2026-09-22, decision 0274): one who exists and is neither archived nor absorbed by a merge, which is what Section 10 asks of a Cell member. Nothing narrower, because the examples below are a disciple or an upline leader, and a Cell legitimately holds people outside its leader's tree. The recording screen asks "Who ran the meeting?" on a first record of a meeting that met, defaulting to the leader, and since decision 0389 its search finds the leader's own scope and the leaders above them; somebody beyond both, such as a member another branch placed in the Cell, is still a valid facilitator and is not offered by the screen.

Where a leader cannot conduct their own meeting and another person runs it — a disciple, or an upline leader — record that person as the facilitator. Three roles are distinct, and all three may differ on a single meeting:

- **responsible leader** — whoever led the Cell on the meeting's date (Section 11); reporting rolls up to them
- **facilitator** — who conducted this meeting
- **submitter** — who entered the record (Section 14)

**"Whoever led it then", not "whoever leads it now", and the record is frozen.**
`cell_meetings.responsible_leader_id` is resolved from `cell_leaderships` when the row is
first written, and **nothing moves it afterwards** — not a handover, and not a later edit to
the meeting itself. That second half matters because this section permits a meeting to be
rescheduled twice and permits a `RESCHEDULED` meeting to become `NOT_HELD`, which has no
actual date and falls back to the scheduled one: each of those moves the instant the rule
below names, after the row exists.

Re-resolving on each edit would move a recorded meeting between leaders' totals inside a
period that may have closed, which Section 20 forbids and Section 3 makes a reproducibility
guarantee. The cost is accepted and is small: a meeting rescheduled across a leadership change
keeps the leader it was first recorded under, and `cell_meeting_changes` carries every move,
so the history is legible rather than merely consistent. This is the rule Section 9 states for
DCC — a reassignment does not move historical records — with the edits this domain has
and that one does not.

**The instant is the meeting's `actual_date` where it has one, and its `scheduled_date`
otherwise.** A week is not an instant, and a handover or a closure may land on any day
inside one, so resolving at the week's start would attribute a Saturday meeting to a
leader who handed the Cell over on the Wednesday — the outcome this rule exists to
prevent. The actual date is also where the meeting's **roster** comes from, so the leader
and the people are read at one instant rather than two. A `NOT_HELD` meeting has no
actual date and uses the scheduled one.

**A meeting that took place is recorded for every member of the Cell on its roster date,
exactly once, present or not.** `HELD` and `RESCHEDULED` alike — the reschedule takes the
roster of the day it moved to, and the rule is what makes that a complete account rather
than a partial one. `NOT_HELD` carries no attendance at all, so it is outside this. **A meeting dated when the Cell had no member has nothing to record** (decision 0409): it is not owed (Section 12), its screen says so and offers no form, and a first submission for it is refused, `INVARIANT_VIOLATION`, whatever its status. This is the rule Section 7 and this section have each cited as
"every member exactly once (Section 13)" while it was stated nowhere in its own words —
visible once the ruling below stopped resting on a Section 20 sentence that does not exist.
It generalises the zero-attendance case above rather than being deduced from it, and that
is said plainly because this paragraph exists to stop the rule resting on something that
does not say it: a meeting the leader attended alone "counts in the denominator, and every member is recorded as not
having attended", so a member left out is not a member marked absent but a member the
leader said nothing about. Nothing distinguishes the two in any figure this system computes
— both bucket views count attendees — which is why the rule is about what a leader
**declares** and is enforced at the submission rather than derived from a total.

**On the recording screen, one button marks the rest Absent once the leader has marked who
came** (decision 0395). It is offered only once at least one member is marked, names how many
it will mark, marks only members nobody has marked, and is the leader's own press: nobody
starts as Absent, and Save waits until every member is marked. The DCC checklist has no such
button, because it saves only the lines that are marked.

**The roster carries each member's recorded mark, or null where they have none** (ruling
of 2026-09-09). A `HELD` submission requires the whole roster — every member, present or
not, on the rule stated in its own right above and on Section 14's "a correction is an
account of the whole meeting, sent as a roster" — so a correction resubmits marks a client had no way to read: the roster named the people
and not what was recorded for them, and no route exposed `cell_attendance` at all. A
correction screen would then have rendered every member unmarked and overwritten the rest
with blanks. Section 7 grounds the field on the three grounds it re-derives there, rather
than on the accepted disclosure it states for the confirmation bit — the two are different
acceptances and the bit's grounds were never this field's — and the route's
declaration is unchanged, so it reaches no new **person**. *This read "Section 7's accepted
disclosure reaches it", which is the inheritance Section 7 now refuses in terms.* *It was written here as
"resolved against the meeting's **frozen** responsible leader, so it adds no reader", and
both halves were corrected on review the same day: Section 7 resolves an `ACTIVE` Cell's
meeting through its **current** leader, the frozen one answering only for a closed Cell
whose window is open; and "adds no reader" is true of the route and was read as more — an
actor holding `cell.take_attendance` without `cell.correct_subtree` now reads a mark they
may not change.* They are read under `cell.take_attendance`, the route's own
declaration (ruling of 2026-09-15). It is decision 0194's
rule for the DCC roster — a leader marking a checklist must see who is already marked —
applied to the domain that asks for more, not a new one.

**A member added after the meeting was recorded is asked about, not called not marked** (ruling
of 2026-10-26, decision 0391). The roster stays everyone in the Cell on the meeting's date, so
somebody added that evening, after the leader saved, is on it with no mark. Each roster member
carries `joined_after_recorded`: true where the membership's `started_at` is later than the
meeting's first `submitted_at`. It is a reading aid and moves no roster, mark or figure. While such a
member has no mark, the screen counts them as "added after it was recorded", asks whether they came,
and tells the reader to press Edit wherever that button is offered. A membership backdated before the
record, or added in the instant of the first save, is not flagged and reads as before.

**The mark carries no per-person version**, which is where a copy of the DCC line would
have gone wrong: a Cell submission carries **the meeting's** version and the server compares
that (decision 0164), while `cell_attendance.version` "orders one person's chain and is not
compared" (decision 0190). Offering it on a roster line would hand a client a number it must
not send back, beside the fields it must. The meeting's version is on the roster's `meeting`
object, which is the one a correction carries.

For a `RESCHEDULED` meeting that consequently means the leader may be read from a
different calendar week than the one the meeting reports in. That is already true of its
roster, and it is the right way round: the meeting's reporting period is a fact about
which week it belongs to, and its responsible leader is a fact about who was leading when
it happened — narrowed by the same-day rule below, which decides the one case where two
leadership rows cover the meeting's date and "when it happened" is not a fact the record
holds.

Two things require the freeze, and a third that looks like one does not. Section 1
principle 12 forbids rewriting the column on every handover, and a stored column can
carry only one answer. Section 20 requires a closed month's figures not to move, and
Section 14 makes the responsible leader a reporting dimension. *Section 16 does not: New
Cell Leaders counts a person's first qualifying leadership from `cell_leaderships`, so it
would not move by one however this column were resolved. An earlier version of this
paragraph claimed it would.*

**Scope is a separate question, and on one path it uses this same instant.** Section 7
names three **viewing** capabilities that resolve a Cell meeting through the Cell's leader
**as of the period being viewed**, and resolves it through the current leader under every
other capability — except against a **closed** Cell, where it resolves through whoever led
it on the meeting's date, this rule's instant, while the meeting's week is open.

*Three and everything else, rather than two lists of capabilities: this sentence carried
the two-list form for one commit after Section 7 stopped using it, which is the shape
Section 7 records as unable to decide a capability appearing in neither.*

That exception exists because a closed Cell has no current leader and the record would
otherwise be unfilable. It does not merge the two questions: who may act on a record and
who a record belongs to stay different, and they coincide here because the only person who
can sensibly file a meeting is the one who was leading when it happened — which on a
handover day means whoever the same-day rule below names, since scope and attribution read
one lookup and coincide there too.

**The capability decides that, not the HTTP method, and this sentence said "for a read"
and "for a write" until the ruling of 2026-09-02.** Read that way it contradicted Section
7 on an `ACTIVE` Cell: `GET /api/v1/cells/{id}/meetings/{meeting_id}/roster` is a read,
and Section 7 bundles it with the write it serves. It is guarded by `cell.take_attendance`
because it answers what taking attendance needs to know before it starts — a write's
pre-flight wearing a `GET` — and one resolution serves both.

So a leader who handed on an `ACTIVE` Cell is refused the roster of a meeting they led,
and **nothing is lost by that**: the current leader files it, and the freeze above gives
it to whoever led the Cell on the day, so the record is both filable and correctly
attributed. What that leader is refused is a view of a past period, which is what a
viewing capability is for and not what the capability that records is for.

*Three earlier versions of this paragraph were wrong in three directions. The first said
scope resolves "through the Cell's leader now", which is Section 7's answer for a write
offered as its answer for a read. The second said neither of Section 7's answers is this
rule, which stopped being true when Section 7 gained the closed-Cell exception that uses
it. The third split it by method, which made this section and Section 7 disagree about an
`ACTIVE` Cell — and the code settled that disagreement in a port docblock, which is not
where a rule lives.*

A meeting cannot be recorded for a date the Cell had no leader on. That is refused rather
than defaulted, because a meeting with no responsible leader is a record nothing rolls
up.

**Where two leadership rows both cover the meeting's date, the meeting resolves through
the earlier-starting one.** The lookup compares Manila dates, which the closure rule
below requires, and a handover landing on the meeting's own day therefore matches both
the outgoing and the incoming row — so the comparison alone cannot say which of two
people the meeting belongs to.

**The reason is not that a handover is usually recorded after the meeting**, which is
true on some days and false on others. It is that the other answer is not a fact about
the meeting at all. A meeting filed *before* the handover was recorded finds one row and
answers with the outgoing leader; the same meeting filed an hour later finds two. Under
the incoming reading those are different answers to the same question, so the leader a
meeting rolls up to would depend on when somebody got round to entering it — which
Section 3's reproducibility guarantee and this section's own freeze both forbid. Under
this rule the two agree, and the meeting's attribution is a function of the meeting.

**That stability argument is the whole of it, and the closure rule below is not a second
one.** A closure ends a leadership row with no successor, so there the outgoing
arrangement governs the day because nothing else could — which decides nothing about a
boundary that *has* two candidates. A first version of this passage cited it as support,
and so cited as authority the one sentence a reader would reach for to refute this rule.

**It decides reporting attribution and not only a scope answer**, which is why it is
stated here rather than left to a sort order. `responsible_leader_id` is frozen from this
lookup at the first submission and nothing moves it afterwards, and Sections 12 and 20
count a meeting under the leader it names.

**This narrows four sentences of this section rather than sitting beside them**, and each
says so where it stands: `facilitated_by`'s default, the freeze's "who was leading when
it happened", Section 7's coincidence argument, and the closure extension below. Every
one of them was written for a handover days away from the meeting, where "who was leading
when it happened" is unambiguous, and none of them was written against this case.

**It also accepts, at one day's width, the outcome the week-versus-day argument above
refuses.** That argument is not thereby wrong, and the difference is what the record can
answer. A week is up to seven days wide and the stored dates decide which side of a
Wednesday handover a Saturday meeting falls on, so resolving at the week's start discards
an answer the data holds. Within a single day the data holds no answer at all — a
leadership row carries an instant, a meeting carries a date, and nothing records what time
the Cell met. The week rule recovers a fact; this rule picks a convention where there is
no fact to recover, and picks the one that does not move.

**Both rows still exist and neither is rewritten.** This is a rule about which of two
legitimate rows a *meeting* reads, not about the leadership history.

**"Earliest-starting covering row" rather than "in force when the day began", and the two
differ in exactly one place.** A row is in force over `[started_at, ended_at)`, so a
handover taking effect at exactly 00:00 leaves the outgoing row covering none of the day
while its `ended_at` still falls *on* that date — and the rule as stated gives that
meeting to the outgoing leader, where the gloss would give it to the incoming one. Nothing
writes such a boundary today: a handover takes the instant it is approved, and the only
midnight boundary this system produces is a closure carrying an explicit effective date,
which opens no successor — backdated or not, since a closure dated **today** resolves to
Manila midnight too and Section 10 does not call that backdating.
Section 7 lists Cell leadership under `records.backdate_effective_date`, so a backdated
handover is a path this specification anticipates; whoever builds it decides that case,
and it is named here so they find it stated rather than discover it in a sort order.


**A meeting dated the day the Cell closed reads the Cell as it stood that day.** A
leadership row and a membership row are both in force over `[started_at, ended_at)`, and a
closure ends both *on* the closure date — so a meeting on that date would otherwise fall
outside every leadership row and find an empty roster. For a meeting's own lookups, and
only those, the closure instant is read as the end of that day: the leader is the one who
was leading when the Cell met, and the roster is the people who were members then.

A closure has no successor, so exactly one leadership row covers the closure date and "the
one who was leading when the Cell met" names it without ambiguity. **That is why this
paragraph decides nothing about a handover on a meeting's own day**, where two rows cover
the date and the rule above chooses between them.

Both halves or neither. Extending the leader lookup alone gives that meeting a responsible
leader and nobody to record present, which is worse than refusing it — and it would
falsify the rule above that the leader and the people are read at one instant.

**The case this reaches is a closure carrying an effective date equal to a day the Cell
met**, which under Section 10 means Admin backdating one. A closure dated *after* the last
meeting never touches the boundary, and an undated closure takes the current instant, so a
leader closing the Cell the evening it met has no problem either. The rule is stated
because the boundary is silent when it is crossed, not because it is crossed often.

Facilitating is never leadership. It does not touch `cell_leaderships`, never makes the facilitator a current Cell Leader, never counts toward New Cell Leaders (Section 16), and never moves Cell members into the facilitator's counts. A genuine handover of a Cell is a separate, deliberate change to `cell_leaderships`, made through the request-and-approve workflow of Section 10 and never as a side effect of who conducted a meeting. There is no threshold at which repeated facilitation becomes leadership.

### Submission window

**Every week is due at 12 noon, Asia/Manila, on the second Monday after it ends, eight days after its Sunday, and closes three Mondays after that at 12 noon** (ruling of 2026-10-12, decision 0335; the due date moved a week later by the ruling of 2026-10-25, decision 0387; *Late* lengthened from two weeks to three by the ruling of 2026-11-04, decision 0434). The week of 26 October 2026 is due at 12:00 on Monday 9 November and closes at 12:00 on Monday 30 November. A week runs Monday to Sunday (decision 0054), and a meeting belongs to the week of its **scheduled** date, which a reschedule never moves. A meeting first reported after the deadline is **Late** and still accepted; a correction never makes an on-time record late. Once the week closes no leader may record or correct it. This starts with the week of Monday 26 October 2026: a meeting dated before it keeps the earlier close, the **end of the 7th** of the following month (00:00 on the 8th being the first instant shut), and is never Late.

**A month is open while any of its weeks is, and closed when its last week closes**, the one holding its last day, which always closes last: 29 to 35 days after that last day, October 2026 at 12:00 on 30 November. **That can fall in the month after next** (decision 0434): November 2026 ends on a Monday and closes at 12:00 on Monday 4 January 2027, so on the first days of a month two earlier months can be open at once, and everything that looks back for open work looks back two months. Wherever this specification reads a month as open or closed for a figure, it means this; wherever it reads "the window" to allow a recording, it means the record's week.

**A meeting whose Manila day has not begun takes no record** (ruling of 2026-09-11). The window above states when a week closes and not when it opens, so a scheduled date later this week sits inside an open one — and a record against it would be a `HELD` meeting nobody has attended, advancing Section 12's unique-people total and a lifetime classification in a period nobody has reported. This is Section 9's rule for a DCC event, in the domain that had no counterpart, and it is the day's **beginning** rather than its end: a leader filing on the night of the meeting is who this section is written for.

**The whole of the 7th, and earlier drafts of this sentence said "at 23:59".** Read to the letter that shut the window at 23:59:00 and left the last sixty seconds of the 7th closed — a gap nobody wrote, and one no leader could discover: refused at 23:59:30 they are told the month closed, and every published rule says it closes at 23:59 on the 7th, which has not passed. `23:59` is how a person writes the end of a day on a clock with no seconds hand, and the cost of reading it that way is sixty seconds of grace a month on a boundary chosen for pastoral rather than technical reasons.

Once a week closes, its unreported meetings remain permanently unreported and outside the denominator, and a month's coverage is frozen when the month closes. Only Admin may amend a closed week, using `records.backdate_effective_date` (Section 7), with a reason, audit logged (Section 21), and invalidating that month's stored figures (Section 20).

**“Permanently” means absent an amendment, and an amendment may create a record where there was none** (ruling of 2026-09-04). A missing record is the commonest way a month is wrong, so an amendment that could only correct an existing one would not reach the case it exists for. *The objection this settles was that creating a record moves the month's numerator while its coverage denominator is frozen, leaving the two halves of the coverage line drawn from different populations. That rests on a misreading of what is frozen: this clause freezes the month against ordinary submission, and an amendment is the stated exception which — by this same sentence — invalidates the stored figures. Section 20 keys a stored figure to a version of the source records it derives from, so both halves are recomputed together from the amended records and never come from different populations. What stays permanently outside the denominator is a meeting nobody ever reported; a meeting reported late by an amendment has been reported.*

**The amendment is a flag on the submission route, not a route of its own** (ruling of 2026-09-01). `POST /api/v1/cells/{id}/meetings/{meeting_id}/submit` takes an optional amendment object carrying the reason; absent, the route behaves exactly as it does for an open month. Everything an amendment does is what a submission does — the roster, the per-line rules, the version check, the all-or-nothing rule, the idempotency obligations of Section 22 — and only *when* it is allowed and *who* may do it differ. A second route would have to stay behaviourally identical to this one forever. **The Admin reaches it from the meeting's own screen** (owner, 2026-10-27, decision 0411): on a meeting whose week has closed, an account holding `records.backdate_effective_date` at Whole Church sees "This week is closed. Only the Admin may amend it, with a reason that is kept in the audit log." and *Amend Closed Week*, which opens the page as it is while the week is open, asks "Why is this closed week being amended?" (required) and saves with *Save Amendment*. A closed Cell's meeting is not offered, Section 7 resolving it through nobody once its week has shut. Where the Admin also corrects whether it met, or a mark, the amendment's reason is sent as the correction reason too, so it is asked once. Leaders see no change.

The flag skips the window check and nothing else. `records.backdate_effective_date` is required **in addition to** `cell.take_attendance` resolved against the Cell, so an amendment widens *when* and never *what* or *whose*. Absent the flag a closed week refuses for an Admin too, so a retry that happens to arrive after the close never rewrites a closed period by accident.

What "invalidating that month's stored figures" obliges this route to do is **nothing**: Section 20 asks that each stored figure be keyed to a version of the source records it derives from rather than that each write path enumerate what it dirties. The obligation is the snapshot's, and it is stated where the snapshots are.

Before close, outstanding records are surfaced in two distinct ways, and they must not be confused.

**Every leader sees their own outstanding work**, always, on their dashboard: meetings awaiting a record appear as tasks with the action attached (Section 19). This is not a notification and is not limited to anyone; it is simply the leader's own list.

**Notifications go to the direct leaders of both Senior Pastors, and to Admin.** In-app notifications about outstanding records are sent to the direct pastoral children of Bishop Oriel Ballano, the direct pastoral children of Pastora Geraldine Ballano, and Admin. Nobody else receives one.

```text
notifications
- id
- recipient_account_id
- kind
- period              nullable, the month the content concerns
- payload             rendered at read time, never stored beyond what scope permits
- read_at             nullable
- created_at
```

**The Senior Pastors are deliberately not notified.** They retain full church-wide visibility and see everything they choose to look at (Section 7); they are simply not the people the application interrupts. Following up an outstanding record is the work of the leaders directly under them, and a notification reaching the top of the church for a Cell that has not filed a record inverts that.

Recipients see church-wide figures, including names, which exceeds the own/subtree scope a leader holds by default. That visibility is not implied by their position — Section 7 is explicit that a Senior Pastor's direct leaders receive no wider scope by virtue of being in the direct 12. It comes from an explicit, Admin-issued grant of `reports.view_subtree` at Whole Church scope, read-only, recorded and audited like any other grant.

Notification content never exceeds the recipient's granted scope. Where the grant is withdrawn, the notification narrows with it rather than continuing to disclose what the recipient may no longer see.

Notifications are in-app only. No email, no SMS, no push.

The system does send transactional email — password reset and account activation — and that provider stays (Sections 2 and 6). What this rule settles is that pastoral reminders add no channel beyond the application itself: no scheduled mail job, no queue, and no background worker, and no church data leaving the system inside a message.

The design is deliberate. Accountability in this church runs through pastoral relationship, not through the application: the two Senior Pastors and their direct leaders see where their Networks stand, and follow up with the people they oversee personally. A leader behind on records hears from their own leader, not from an automated message. The application's job is to make the gap visible to the person who will make the call.

**A meeting is identified by its Cell and its scheduled date, and has no row until it is
reported.** `(cell_id, scheduled_date)` is unique. A reschedule moves `actual_date` and
leaves `scheduled_date` alone, so the identity survives it — which is what "one logical
meeting, not two separate meetings" means.

*The date rather than the week, and the week was tried first.* "One logical meeting per
Cell per calendar week" is true of every week a schedule change does not straddle, and a
change takes effect on the first of a month (Section 10) while a week begins on a Monday
(Section 20) — so roughly six month boundaries in seven fall inside a week. The week of
Monday 30 March 2026 runs to Sunday 5 April; a Cell meeting on Mondays that moves to
Saturdays from 1 April has a scheduled meeting on 30 March, reporting in March, and
another on 4 April, reporting in April. Keyed on the week, one of the two is unrecordable
and one of the two months can never reach its coverage denominator — which is the failure
Section 10 refuses mid-month changes to avoid, reached through the boundary that was
supposed to be safe.

A row is written by the first submission. There is none before it, and that is what keeps
the three statuses exactly three — a row generated ahead would need a fourth state for
"not yet reported", and the ambiguity between *did not happen* and *not yet told us* is
what the three exist to remove. It is also what makes the coverage line mean something:
the recorded count is a count of rows, while the scheduled count is derived from the
Cell's schedule against the calendar, so `4 of 5 meetings recorded` compares two figures
arrived at two ways.

The API addresses a meeting by that date — `POST /api/v1/cells/{id}/meetings/{meeting_id}/submit`
takes a `YYYY-MM-DD` Manila date as `{meeting_id}` (Section 22). It is derivable from the
Cell's schedule before the row exists, which is what a client listing meetings awaiting a
record needs, and a retry therefore names the same meeting. It discloses nothing: the Cell
in the path is still addressed by its UUID, and a date is a date.

**A closed Cell still takes a record for a meeting it held, until that meeting's week closes.**
Section 10 says a Cell closed part-way through a month "simply has fewer recorded
meetings that month" — fewer, not none — and a leader has until the week closes
whether or not the Cell survived. So a Cell closed on Wednesday 18 November 2026 accepts a
submission for its meeting of Monday 16 November until 12:00 on Monday 14 December, from the
leader that meeting names.

**The bound is the meeting's own week, not the closure.** A meeting of Tuesday 3 November in
a Cell closed on 2 December cannot be recorded after 12:00 on Monday 30 November, because its
week closed then — the closure changes nothing about that. Section 7, Section 15 and Section 19 all state the
same bound, and it is the window rather than the closure everywhere.

A meeting **dated after** the closure is refused: the Cell did not exist to meet. Stated
on the meeting's date rather than on its week, because a Cell closing on Wednesday 18 March
whose meetings fall on Saturdays has 21 March inside the closure's own week and after the
Cell ceased to exist — a week-granular rule would permit it, and Section 12 derives no
scheduled meeting there at all.

**And a closed Cell's meetings cannot be rescheduled.** A reschedule moves a meeting to another
date, and a closed Cell has no other dates to move into — every one of them is after the
closure and refused by the rule above.

**That is a rule about rescheduling a Cell that is already closed, and it does not make
`actual_date` equal `scheduled_date` on every meeting a closed Cell holds.** This paragraph
said it did until 2026-09-02, and the inference is false of a meeting moved while the Cell
was `ACTIVE` and closed afterwards: both of its dates are before the closure, nothing
refuses it, and it sits on a closed Cell with the two differing. Section 7 rested its
authorizing date on the withdrawn sentence, and now resolves such a meeting through its
frozen `responsible_leader_id` instead.

**A first submission cannot carry `RESCHEDULED`.** The three statuses are what a leader
reports about a meeting, and a reschedule is a *change* to a record that already exists —
it is what `cell_meeting_changes` records, it needs a `from_date` to record, and there is
no record to change until one is written. So the first submission says `HELD` or
`NOT_HELD`, and a meeting that had already moved when it was first reported is recorded and
then rescheduled, in that order.

That is not only a shape argument, and Section 7 depends on the other half: `actual_date`
is chosen by an actor, and `responsible_leader_id` is frozen from the meeting's own instant
at the first submission. If a first submission could declare an actual date, an actor could
freeze themselves as a meeting's responsible leader and hold authority over it past the
Cell's closure. Because it cannot, the frozen instant is always the scheduled date, derived
from the Cell's own schedule — which is what keeps the authorizing date out of the actor's
hands, as Section 7 requires of this path.

**That refusal binds new submissions and is not a constraint on the table.** Section 10
lets Admin backdate a closure, which can move the closure date behind meetings already
recorded — and Section 10 guarantees those "remain exactly as recorded". A `CHECK` or a
trigger would refuse the backdating instead, or refuse the rows that already exist, so
this is enforced in the domain layer on the way in, and said here because the Definition
of Done otherwise expects an invariant to exist as a constraint.

Without this the refusal would manufacture evidence. A Cell that met three times and then
closed would report `0 of 4 meetings recorded` — which Section 7 names as "the evidence
that its leader reported nothing", arguing there about a backdated closure, which erases
it. Refusing here would manufacture that same evidence against a leader who did meet.

**DCC is deliberately the other way, and the reason is not symmetry.** A DCC event must
exist before anyone submits because its *absence* carries a meaning somebody decided
(Section 9), and its coverage is measured against a denominator that has to exist first. A
Cell meeting's denominator comes from the Cell's schedule, which is already stored and
already effective-dated, so nothing needs a row to count against.

```text
cell_meetings
- id
- cell_id                 unique with scheduled_date
- week_starting           the Monday of the week this meeting belongs to (Section 20)
- reporting_month         the month this meeting reports in, fixed at creation
- scheduled_date
- status                  HELD | RESCHEDULED | NOT_HELD
- scheduled_time
- actual_date             nullable, set where the meeting was rescheduled
- actual_time             nullable
- not_held_reason         nullable, required where status is NOT_HELD
- not_held_note           nullable, required where the reason is OTHER
- facilitated_by          nullable, defaults to the meeting's responsible leader
- responsible_leader_id
- submitted_by            nullable
- submitted_at            nullable
- version                 for conflict detection (Section 14)
```

```text
cell_meeting_changes
- id
- cell_meeting_id
- from_status
- to_status
- from_date               nullable
- from_time               nullable
- to_date                 nullable
- to_time                 nullable
- reason                  nullable
- note                    nullable
- actor_id
- occurred_at
```

A meeting's changes live in their own rows, not in columns on the meeting. A meeting rescheduled twice would overwrite the first reschedule in a single set of columns, and Section 13 requires a `RESCHEDULED` meeting later declared `NOT_HELD` to preserve both records. The same argument that made attendance append-only applies here: the record must carry its own history (Section 1, Principle 12).

`reporting_month` is stored rather than derived. A rescheduled meeting keeps its original reporting month even when its actual date falls in the next one (below), so deriving the month from a date would move the meeting between periods the moment it is rescheduled.

```text
cell_attendance
- id
- cell_meeting_id
- person_id
- present
- recorded_by
- recorded_at
- superseded_at        nullable
- superseded_by        nullable
- correction_reason    nullable
- version
```

At most one non-superseded row may exist per `(cell_meeting_id, person_id)`. Enforce it with a partial unique index where `superseded_at` is null (Section 5, Database enforcement); two live rows for one person at one meeting inflate their monthly bucket and break the reconciliation in Section 20.

`superseded_by` holds the id of the row that replaced this one, not an actor. The actor is `recorded_by` on the successor.

**A record closed with nothing replacing it names itself**, and this section is where that case arises: a `RESCHEDULED` meeting later declared `NOT_HELD` keeps both records, and a `NOT_HELD` meeting carries no attendance — so its attendance rows are closed and nothing succeeds them. `superseded_at` is set and `superseded_by` is the row's own id.

That is the idiom rather than a workaround, and it is the only shape permitted here (ruling of 2026-09-01). A null `superseded_by` would mean relaxing `cell_attendance_supersession_is_whole` from an equivalence to a one-way implication, and that equivalence is what three other things lean on — the deferred foreign key's guarantee that a successor exists, the contiguity trigger's right to assume a row it can look up, and Section 9's argument that a live row exists for a person once one ever has. It would also leave a nullable column with two null cases, *not superseded* and *superseded by nothing*, told apart only by a second column, which is a shape no constraint can stop a query getting wrong.

Both constraints that meet it carry the exemption by name, and on this table only: the contiguity trigger returns early for a self-reference, and `cell_attendance_one_successor` excludes it with `superseded_by <> id`. Without that second clause the index refuses this path for any record already corrected once — the predecessor's pointer and the successor's self-reference are then the same value — which is a distinction this section does not draw. `dcc_attendance` refuses the shape outright, because Section 9 has no operation that produces it.

A correction never overwrites in place. The prior row is marked superseded and a new row written; `version` detects a concurrent write (Section 14) and is not a history mechanism. An `UPDATE` plus an audit row does not satisfy Principle 12 — the record must carry its own history, and a shape offering only one mutable row per person per meeting cannot.

For a rescheduled meeting, preserve:

- original scheduled date/time
- new scheduled date/time
- optional note/context
- who rescheduled it
- timestamp

**The note lives in `cell_meeting_changes.note`, and it stands there without a `reason`** (ruling of 2026-09-04). Four of those five were written from the day that table gained its first rows; the note had nowhere to go. `reason` on that table is the closed enum of `NOT_HELD` reasons above, and migration 0011 constrained a note to require one beside it — a reason a move can never have, because the meeting was moved rather than abandoned. So this clause was unimplementable rather than merely unimplemented, and the submission's `correction_reason` was accepted on a move and written to no row at all: it reaches only the successor `cell_attendance` rows, and the ordinary reschedule leaves the roster alone and produces none.

The constraint was stricter than this section, rather than derived from it — the schema block above lists `reason` and `note` as independent nullable columns and couples them nowhere. Migration 0014 drops the coupling.

**A note that is blank is a note nobody wrote, and is stored as absent — on both fields that reach the column.** `correction_reason` on a move and `not_held_note` on a declaration are normalised together, at the route's door rather than at either write. Stated for both because the first version of this rule was applied to one: whitespace sent as a `not_held_note` alongside a reason other than `OTHER` met no refusal and was stored as given, which is the one-rule-one-path shape this section keeps having to close.

A rescheduled meeting remains one logical meeting, not two separate meetings, and does not create an additional applicable meeting for that calendar week.

A `RESCHEDULED` Cell meeting remains associated with its original logical weekly meeting and its original reporting month, even when the new date falls in a different calendar month. Rescheduling changes the meeting's actual date/time, never its identity or which reporting period it belongs to. For example, a January 31 Cell meeting rescheduled to February 2 remains part of January's Cell meeting report and does not create an additional February meeting.

A `RESCHEDULED` meeting that ultimately does not take place may be changed to `NOT_HELD`, preserving both records.

**A reschedule carries the roster of the day it moved to, and the two are one operation** (ruling of 2026-09-04). The submission that moves a meeting also records its attendance for the new actual date: `status: 'RESCHEDULED'` with `actual_date`, the meeting's `version`, and the complete roster as of that date. It requires `cell.correct_subtree` in addition to `cell.take_attendance` — a reschedule changes a record that already exists, which is what Section 7 owes the amendment capability for.

The two rules that force this are each clear alone. A first submission cannot carry `RESCHEDULED` (above), so a meeting is recorded and *then* moved; and a rescheduled meeting's roster comes from the actual date (Section 12), because that is who could have been there. Performed as two operations, the ordinary flow records attendance against the scheduled-date roster and then moves the roster out from under it — leaving a member who joined between the dates with no record, and one who left with a record for a meeting they were not a member of. That is a meeting failing the "every member exactly once" rule this section states, held silently: coverage counts recorded meetings rather than complete ones, so nothing surfaces it and every figure looks ordinary. *This said the month "reconciles wrongly (Section 20)". It does not: both bucket views are computed from the attendees, so a roster with holes reconciles exactly as a complete one does. What the holes break is the rule above, which is why nothing detects them.*

**A person on the old roster and not the new one has their record closed with nothing replacing it** — `superseded_at` set and `superseded_by` the row's own id, which is the idiom above. Section 12 makes them a non-member of that meeting rather than somebody whose attendance was misrecorded: they could not have been there. *This is a second occasion for that shape, and the paragraph stating it names only the `NOT_HELD` one; both constraints that meet it carry the exemption by name and neither is specific to that path.*

**The legal moves are exactly four**, and every other move is refused as an `INVARIANT_VIOLATION`: a first submission is `HELD` or `NOT_HELD`; `HELD` → `RESCHEDULED`; `RESCHEDULED` → `RESCHEDULED`, since a meeting may move twice; and `RESCHEDULED` → `NOT_HELD`. Moving a `NOT_HELD` meeting is refused, because `NOT_HELD` means the meeting did not take place and is not being made up, and rescheduling contradicts the fact just recorded. `RESCHEDULED` → `HELD` is not a transition and needs none — `RESCHEDULED` already means the meeting took place on another date, and Section 12 counts both in N.

**A status recorded in error is corrected with a reason** (ruling of 2026-09-22, decision 0273). `HELD` → `NOT_HELD` and `NOT_HELD` → `HELD` are corrections rather than moves: the meeting did not change, the first report was wrong. Each requires a `correction_reason`, and is otherwise made as a move is — the same route, `cell.correct_subtree`, the meeting's `version`, and the window or an Admin amendment. It writes a `cell_meeting_changes` row carrying the reason as its note, and a `cell_meeting.status_corrected` audit entry, so the first report stays legible. A correction to `NOT_HELD` closes every mark with nothing replacing it and carries a `NOT_HELD` reason; a correction to `HELD` carries the whole roster of the scheduled date, as a first submission does. A `RESCHEDULED` meeting has none of these: it already has its own move to `NOT_HELD`.

**"No attendance is recorded" is a property of the status, not of the path that reached it** (ruling of 2026-09-04). A `NOT_HELD` meeting carries none whether it is declared by a first submission or arrived at by the one transition that reaches it, and a submission carrying attendance is refused on both. It is written here because it was enforced on one and not the other: the roster check ran on the reschedule branch alone, so a transition to `NOT_HELD` accepted a full roster — or a line naming somebody who is not in the church at all, since the membership and duplicate checks sit behind the same refusal — and answered success having discarded it. A body accepted and ignored is the one shape Section 22 says can never be given meaning later.

### Meeting summary, and the ranking prohibition

The pastor-facing meeting summary reports, at any scope:

- Met (`HELD`)
- Moved (`RESCHEDULED`)
- Did not meet (`NOT_HELD`), with its reason breakdown
- Coverage, as a single line: recorded out of scheduled

```text
Total Meetings = Held + Rescheduled + Not Held
Coverage       = Total Meetings / Scheduled
```

Sorting and filtering are permitted. A leader may sort or filter any column within their authorized scope, and the system may offer attention lists such as Cells with meetings awaiting a record. Finding the Cells that need help is pastoral work.

Ranking is prohibited. Never present:

- rank positions of leaders or Cells, such as `#1 of 140` or `37th`
- any composite score summarising a leader — faithfulness rate, consistency score, compliance percentage
- an ordered leaderboard as a default or landing view
- value-laden encoding of meeting status, such as red/amber/green, cross marks, or `underperforming`
- side-by-side comparison of leaders who do not oversee one another, offered as a feature

**A reader's own direct disciples may be shown side by side, and so may those of a leader the reader opened** (ruling of 2026-09-25, decision 0293), because the reader oversees every row: in first-name order (decision 0359) and never sorted by a figure, with no row numbers, colour, percentages or bars, each name opening that leader's own report, except on a Full view leader's `Reports`, where it is plain text (decision 0380). A whole-church reader's rows are the two Network roots, each named by the pastor with their Network beside and in Network order, because that reader disciples neither. That is the My 12 table (Section 20), and nothing else here is loosened by it, decision 0325's two root tables on the Senior Pastors' *Recording Progress*, and on their `Reports` and in their `Trends` *Show* list (decision 0326), aside, and decision 0334's percentages and pale-red *Completed* on a Full view leader's *Recording Progress*, and decision 0340's shaded rows on a Full view leader's attendance tables, and the table of a Full view leader's disciples, shaded the same way, on *# of People* (decisions 0364 and 0376), all in Section 19.

The reason is practical as well as pastoral. `NOT_HELD` exists to obtain honest reporting of Cells that are not meeting. If declaring it places a leader at the bottom of a visible ranking, leaders will record `HELD` instead, and the signal the status was created to capture is lost. Ranking the measure destroys the measure.

**A count may carry a proportion bar; a coverage figure may not** (ruling of 2026-09-20). A list of counts that sums to a total of its own — classification and the monthly-attendance buckets, which Sections 9 and 12 each define for their own domain — may draw each row's share of that total beside the count. Four conditions bound it: the bar never reorders the rows, it carries no meaning in colour, the count is always beside it and the mark is hidden from assistive technology, and it is never drawn against coverage. The fourth is the load-bearing one. Coverage is two figures this section forbids dividing, and a bar is a division, so a coverage bar is the prohibited ratio drawn rather than written. A share of a reconciled total compares a scope with itself; coverage compares a leader with an expectation.

This mirrors the existing treatment of `Cell Leaders with 12+ Members` (Section 16): show the number, never label the person.

"Scheduled" is a calendar concept (derived from a Cell's configured Day and Time against the calendar when needed, e.g. to calculate applicable meetings for Section 12), not a meeting status. Do not introduce `SCHEDULED` or any other value as a Cell meeting status.

---

## 14. Attendance Override / Report on Behalf

**Only an Admin, and a Network Admin within their own Network (decision 0469), records Cell meetings, DCC and SUYNL on behalf of another leader by default** (ruling of 2026-10-07, decision 0322); Training and Conquest are unchanged (Sections 27 and 28). Each Leader records and corrects only the Cell meetings, DCC records and SUYNL lessons they owe — the meetings of a Cell that resolves through them, and the DCC records of the people on their own checklist and, as Section 28 allows, their SUYNL lessons (Sections 9 and 28) — and sees whether the leaders below them have done theirs. A Senior Pastor records only the Cell meetings and DCC records they owe, and an administrator corrects or moves them (decision 0326). An Admin may grant an on-behalf capability beyond that default (Section 7).

**That requires `cell.submit_on_behalf`, and it is measured against the leader the meeting resolves through** (ruling of 2026-09-03). An actor who is that leader is filing their own Cell's meeting and needs only `cell.take_attendance`; an actor who reaches it through their subtree is recording somebody else's and needs both. It is owed for a correction and a reschedule as well as for a first submission, in both domains. The DCC counterpart is `dcc.submit_on_behalf`, measured against whether the person is on the actor's own checklist (Section 9), and the two are the same rule against the thing each domain hangs attendance on.

**A DCC checklist is recorded on a leader's behalf from that leader's Sunday screen** (ruling of 2026-10-05, decision 0313). It shows the people on that leader's checklist for the Sunday (Section 9), narrowed as of now to those the actor holds under `dcc.take_attendance`, in the sections decision 0312 gives: their 12, then any leader beneath them with no account, then the Network roots where their checklist holds them. It is read by `GET /api/v1/dcc/events/{id}/leaders/{leaderId}/roster`, which requires both `dcc.take_attendance` and `dcc.submit_on_behalf` against that leader (Section 7). It is open to anyone holding both over the leader: by default an administrator, over anyone in the church (decision 0322), and a Network Admin, over their own Network (decision 0469); the Record button that leads to it appears only on *Leaders Under Me* and *DCC Records Due* (Section 19, decision 0336), and a Full view leader reaches it from *DCC Records Due* alone (decision 0382). Under the date a box says *"Recording for {leader}. These are the people {leader} records. It is saved under your name, and {leader} sees it on their own checklist,"* with a link back to the actor's own checklist; for a leader whose account is not active, pending or disabled, the last clause reads *"and {leader} will see it once their account is active."* **A row for a leader holding no account opens the screen of the nearest leader above them on the tree as of the Sunday who held one on that Sunday** (owner's rulings of 2026-10-05 and 2026-10-13, decision 0336; read as of the Sunday since decision 0403, and now where nobody did then): the leader whose checklist holds that leader's people for that Sunday, in a section of their own (Section 9, decision 0312). The row stays listed under the leader the record is missing for, and carries Record only where the actor may record for the leader so found, now; otherwise it keeps See checklist alone. **Where the walk finds nobody**, then and now, and the chain ends at a Network root, an administrator may record it and the row says so (decision 0418). Saving is the existing submit route, which checks every line; the record carries the actor as `recorded_by`, stays that leader's obligation in every report (Section 20), and a mark already recorded still needs `dcc.correct_subtree` to change. **This is the second shape of the measure above**: the submission measures `dcc.submit_on_behalf` per line, against whether the person is on the actor's own checklist, and this read measures it against the leader whose checklist it shows.

**"The leader it resolves through" rather than "the responsible leader", and the difference is one case.** Section 7 resolves a Cell meeting through the Cell's *current* leader while the Cell is `ACTIVE`, and Section 13 freezes the *responsible* leader as of the meeting's date — so on a Cell that has changed hands they are two people. Measuring the capability against the frozen leader would refuse the current leader a meeting Section 7 says in terms that they file: "On an `ACTIVE` Cell handed from A to B… B files it." So it is measured against the resolution, and a successor filing their predecessor's meeting is not acting on behalf of anybody.

**Section 21's `on_behalf` is measured differently, and deliberately.** The audit entry records whether the *record* was somebody else's, which is the responsible leader; the capability governs whether the *meeting* was somebody else's to reach. Two questions about one act, each answered about the thing it asks after.

**They diverge in both directions, and an earlier version of this passage described one.** A *successor* filing a predecessor's meeting is logged `on_behalf` and owes no on-behalf capability, because the meeting resolves through them. A *predecessor* still upline of the current leader, filing their own past meeting, is the converse: the meeting resolves through the successor, so they owe the capability — and no `on_behalf` is logged, because the record is theirs. Since decision 0322 that capability is an administrator's by default, so this refuses a leader their own past meeting unless an administrator grants it, which is the cost of measuring authority by who holds the Cell now, and is the same cost Section 7 accepts when it says authority "is acted on now".

Conducting a meeting and reporting a meeting are separate facts, and this section governs only the second.

- **Conducting** on behalf is recorded as `facilitated_by` on the Cell meeting (Section 13). It describes who ran the meeting.
- **Reporting** on behalf is recorded as the submitter below. It describes who entered the record.

Neither concept extends to pastoral assignment. A reassignment records the actor only, and this is deliberate. Attendance carries a responsible leader because attendance rolls up to whose meeting it was, and that leader is a reporting dimension. A pastoral assignment has no equivalent: the assignment row is itself the fact, no report aggregates by "whose assignment this was", and a responsible-leader field would be written on every reassignment and read by nothing. The actor is recorded in the audit log (Section 21) and the movement is surfaced in Network Summary (Section 16), which is sufficient.

Either may happen without the other. A disciple may conduct a meeting that the Cell leader then reports; an upline leader may report a meeting the Cell leader conducted. Neither changes who the responsible leader is, and neither changes any leadership assignment.

Before submission, use language such as:

- `Take Attendance on Behalf`

For already-submitted attendance that requires correction, use:

- `Correct Attendance`

Preserve:

- responsible leader
- actual submitter/actor
- submission type
- original values
- corrected values
- optional/required correction reason as appropriate
- audit history

Never silently overwrite submitted attendance.

### Concurrent writes from different devices

Because the same record can be reached from several surfaces at once (Section 2), the rule above needs a mechanism rather than only an instruction.

Every attendance and meeting record carries a version. A client submits the version it read. If the stored version has since moved, the server rejects the write with a conflict and does not apply it.

**What a version covers depends on what one submission is, and the two domains differ.**

- **A Cell submission carries the meeting's version.** One submission is one leader's account of one meeting, so the meeting is the unit: the client sends `cell_meetings.version` and the server compares it. That is what the example below is about — nine against eight is a disagreement about the whole roster rather than about any one person, and several of the people in it may not differ at all. It is also what the conflict payload needs, since Section 22 fixes that body as one `submitted` and one `current` pair.
- **A DCC submission compares per `(dcc_event_id, person_id)`.** A DCC event is church-wide and many leaders record against it, so two leaders recording different people must never conflict — and any unit wider than the person would make them. There is no per-leader row to version, and inventing one would make the submitting leader structural in a domain where coverage "measures whether the record exists, never who entered it" (Section 9).

  **A person with no record for the event yet carries a null version**, because there is nothing to have read. Two writers can still reach that person's first record at once — their own submitter and an administrator recording on behalf — and the loser meets the partial unique index over `(dcc_event_id, person_id)` rather than a stale version. It is one of the two cases Section 22 lists as carrying a null `submitted_version`. **It is not always a conflict**: what the loser is answered depends on what it finds when it re-reads, which is not the same question as what the winner wrote. Section 22 states the outcomes.
- **`cell_attendance.version` orders one person's chain and is not compared** (ruling of 2026-09-03). Every correction writes it, one higher than the row it supersedes, so a person's record carries the depth of its own history. Nothing reads it to decide a conflict.

  **The Cell domain offers one write operation, and this section named two.** It said `cell_attendance.version` "guards a correction to one person's record, which is the second operation this section names" — and the argument four sentences above refutes it: the meeting is the unit *because* "a Cell meeting belongs to one leader, so it has a unit", and because Section 22 fixes the conflict body as one `submitted` and one `current` pair. A per-person operation would need a second unit and a second body for a domain that has one leader per meeting.

  So a correction is an account of the whole meeting, sent as a roster and guarded by `cell_meetings.version`. Only the lines that differ are superseded, so the *effect* of correcting one person is one pair of rows; what the meeting unit costs is that two people correcting different names at once conflict, which for a record belonging to one leader is the rare case rather than the ordinary one. DCC is the other way, and Section 9 gives the reason: an event is church-wide, so the finest thing belonging to one leader is the person.

  If a per-person Cell operation is ever added, this is the column it compares.

**A DCC submission carries many people, so it can conflict on several at once. It applies none of them and names the first.** The response carries that one person's two values, two actors and two timestamps, which is the shape Section 22 fixes and the whole of what a human needs to decide. The client resolves that person, resubmits under a new key, and meets the next if there is one.

All or nothing, rather than applying the people who did not conflict: a partial result is a third outcome, and a leader reading the response could not tell what had been recorded without fetching the roster again. Section 14's rule is that a conflict is resolved by a person and never by the system, and applying half of a submission is the system deciding about the half it applied.

The asymmetry is the domains rather than an inconsistency, and it is the one Section 12 already records for monthly-attendance buckets, one layer down: a Cell meeting belongs to one leader and therefore has a unit, while a DCC event belongs to the church, so the finest thing belonging to one leader is the person.

A conflict is resolved by a person, never by the system. Present both values, with who recorded each and when, and let an authorized user decide; the Cell Group meeting screen and the DCC checklist show both values and name neither the other person nor the time (decision 0394, below). This is the same principle Person Merge applies to conflicting relationships (Section 3): where two legitimately different facts are in play, the system must not silently pick one.

For example: a leader records nine present on a phone, loses signal, and an administrator records eight on behalf from a laptop in the meantime. When the phone reconnects, its submission is based on a version that no longer exists. Last write wins would discard the second record without trace, in breach of the rule above. The correct behaviour is to reject, surface both figures, and ask.

**On the Cell Group meeting screen and the DCC checklist, a correction is checked against the version the edit began from, and a refused one offers Reload** (decision 0394). The screens re-read their records in the background, so the version pinned at the edit's first change is what a Save sends. A refusal says that someone else changed the record and offers Reload. Reload keeps the reader's marks and names every line somebody else changed while the edit was open; where the reader had marked such a line differently, the saved mark shows and the note names the reader's own. Both values are shown; these two screens name neither the other person nor the time. A reader who may record and may not correct, beaten to a first record, is answered `ALREADY_RECORDED`, carrying the versions and nothing of the record, and is told somebody else recorded it; so too where the two disagree on whether the Cell met.

---

## 15. Cell Leaders Module

Sidebar label: `Cells` (Section 19, ruling of 2026-09-14).

Purpose:

- show Cell Leaders in the current user's authorized scope
- show how many Cells each leader leads
- show Cell IDs, categories, schedules, and unique people
- show a Cell's category and schedule history, with effective dates
- show a Cell's roster for a month: every current member and their attendance (Section 12, The roster view)
- drill into a leader and then into each Cell
- show classification and monthly attendance reports
- show Met / Moved / Did not meet counts and trends factually, with the reason breakdown and the coverage line (Section 13)
- show meetings conducted by someone other than the Cell leader, as a factual support signal, never as a score

**A leader lists the Cells of their scope** (ruling of 2026-09-09). `GET /api/v1/cells` returns the Cells whose leader falls within the actor's pastoral scope **at the instant Section 7 gives a collection naming a period** (ruling of 2026-09-10), guarded by `cell.view_subtree` and paginated by cursor (Section 22); `?led_by=me` narrows it to the Cells the actor personally leads. **The running Cells come with the actor's own first** (ruling of 2026-10-28, decision 0400), then the rest, each part in Cell ID order, so a leader's own Cells head the first page however many they oversee; putting the reader's own first ranks nobody, as the Cell ID does not (decision 0009). The *No meeting in 3 months* list and the closed view keep Cell ID order alone. **The closed view leaves out a Cell closed as created in error unless asked for** (ruling of 2026-11-05, decision 0440): it never ran and counts for nothing (decisions 0283, 0286 and 0330), so it is kept rather than deleted, offered by `?include_created_in_error=true`, and counted by `GET /api/v1/cells/counts` as `created_in_error` over the reader's scope, a collection returning no total (Section 22); where a closure's note only repeats its reason, the screen says the reason once. **`?state=CLOSED` is a view of its own** (ruling of 2026-09-21): the default is `ACTIVE`, because every count of Cells means active Cells unless it says otherwise, and the two are never mixed: a closed Cell offers a restart rather than a meeting, and its coverage denominator stops at its closure where a running Cell’s is the month’s whole schedule (Section 12). A closed Cell is in scope through its **last** leader, which is what Section 7 resolves a closed Cell through, and each row carries the day it closed, the reason, the explanation the closure carries (decision 0355), the Cell that has since resumed it where one has, and `may_restart` — whether this actor may ask for its restart (Section 10), answered by the server rather than derived by a client. It is the scope half of what the request checks, with the Cell being neither closed as created in error nor already restarted; a request already pending for that leader is not consulted, so a second one is refused by the request route. Section 19 wants both readings — its Cell-leader dashboard leads with "the user's own Cells" and its upline dashboard with "within their scope" — so the narrower one is a **filter over one authorized set** rather than a second route or a second rule. A Cell the actor leads is inside the actor's own subtree by definition, so the filter grants nothing and only removes rows the caller may already see.

**The Cells page's tabs** (ruling of 2026-10-18, decision 0366). The Admin's are *Active Cells*, *Under 3 Members*, *Inactive 3+ Months*, *Closed Cells* and *Cells to Approve*: the running Cells, the two attention lists below (decisions 0353 and 0355), each the list its filter showed before, the closed view, where a restart is asked for, and the approval queue (Section 10). A Full view leader's are *Active Cells* alone, and *Cells to Approve* beside it when they are ticked *Approves Cells* (decision 0352). **Both have *No CG Yet* after *Active Cells*** (ruling of 2026-10-21, decision 0381), moved from `Record`. The three lists between them are offered to an account holding `cell.manage_lifecycle` at Whole Church, or a Network Admin across their own Network (decision 0469), which is who closes a Cell (decision 0355) and the server's own answer to `may_close`; a Full view leader holds it over their own branch and is offered none of them, so a restart goes through the Admin. The screen follows that capability's reach and never a role (decision 0323, point 5), and nothing about the routes changes: each list is the same request it was, answered to any holder of `cell.view_subtree`. **One total heads *Active Cells*, as the title of the list it counts, and filters nothing** (ruling of 2026-10-28, decision 0400, replacing decision 0289's two cards that were each a filter): how many Cells the reader oversees as of today, with how many of them they lead. The reader's own Cells are first in the list, tinted and marked *You lead* in words, and *Show only Cells I led* stays on *Closed Cells* alone. The table gives each column a fixed share, with *Members* and *Recorded* right-aligned; *Under 3 Members* keeps its month, its *Recorded* column being the month's. On a narrow phone the tab row wraps rather than running off the edge. **The lists that ask for action share one tab, *Needs Attention*, wherever more than one of them is offered** (ruling of 2026-11-02, decision 0420): *No CG Yet*, *Under 3 Members*, *Inactive 3+ Months* and *Time Clashes*, chosen by a switch inside the tab, each keeping its address and its count where it has one, the tab standing where the first of them stood. The Admin's tabs are therefore *Active Cells*, *Needs Attention*, *Closed Cells* and *Cells to Approve*, and an account offered one of these lists alone, a Full view leader's *No CG Yet*, keeps it as its own tab.

**That list is searched and paged** (ruling of 2026-09-20, decision 0261). `q` narrows it to Cells whose identifier contains the term, where the term carries a digit — every identifier begins `CELL-`, so a letter prefix would match the whole scope and the digits a leader reads off a row are not at its start — or whose leader's name contains it, normalized. Two characters minimum, counted on the term as it is searched, and it never reorders the list: a list of Cells ordered by anything readable as a score is what decision 0009 refuses. Each row carries the Cell's name, its identifier and its current member count. The church runs roughly 800 Cells, so a screen that reads one page and offers no second is a list that lies about its own length.

No new capability: `cell.view_subtree` is a Read capability, is grantable `read_only`, and already guards `GET /api/v1/cells/{id}/members` after the ruling of 2026-09-04, which moved that read for exactly this reason. A list of Cells is the same kind of read as the roster of one, a level up.

Each row carries the Cell's identifier, category, schedule, the leader in force at the period's instant (Section 7, ruling of 2026-09-10), and the month's coverage line as **two figures** — recorded out of scheduled, never divided (Section 12, Section 13). **The list is never ordered by coverage and no row is colour-graded**: a list of Cells ordered worst-first is a leaderboard whatever it is called, and Sections 13, 17 and 19 forbid it.

### Cells needing attention

Surface Cells that have gone quiet or grown small, as a working list for the leader who oversees them:

- **Cells with fewer than 3 members** (ruling of 2026-10-15, decision 0353): an `ACTIVE` Cell holding fewer than three current memberships, the leader not counted, shown on the Cells page as the Admin's tab *Under 3 Members* (decision 0366). Nothing happens to the Cell because of it — no closure, no mark on its record and no change to any figure — and a Cell that was already small when this was ruled is listed the same way.
- Cells with no meeting held for a set number of months, three by default. The threshold is a single church-wide Admin setting, changed under `settings.manage` (Section 7) and audit logged, never per leader: an attention list that differs by viewer makes two people discussing the same Cell talk past each other, one seeing it flagged and the other not. **It is the Admin's tab *Inactive 3+ Months* on the Cells page** (ruling of 2026-10-16, decision 0355, a tab since decision 0366, when it was the filter *No meeting in 3 months*), beside *Under 3 Members*, carrying no count, the number in its label being the setting's. A Cell is on it when it is `ACTIVE`, was created before the first day of the window, and has no meeting held in the window: the last finished Manila months, as many as the setting says. A meeting is held when it is recorded `HELD`, or `RESCHEDULED` with its actual date come, and it belongs to the month it reports in (Section 13). **A Cell is not listed while any meeting of the window has no record and its week is still open to recording** (decision 0335): that meeting is not counted among the row's *Not recorded*, and nobody is shown on the list while they still have time (owner, 2026-10-16). This *held* is the filter's own and differs from Section 12's N, which counts a move still planned. Each row shows each month of the window with how many meetings were recorded as **Did not meet** and how many are **Not recorded** (Section 13's labels), so a Cell that is quiet is told from one nobody reports on. It is read under `cell.view_subtree`, and the Cells page offers it only to an account holding `cell.manage_lifecycle` at Whole Church (decision 0366); each row says whether the reader may close, decided by the server, and the list is read-only for anybody who may not. Nothing is sent to anybody, and nothing closes on its own (Section 10).
- Cells with meetings still awaiting a record (Section 13), **including a closed Cell, for meetings whose week is still open** (decision 0335). Every other count of Cells means active Cells (Section 10); this one does not, because Section 13 gives the leader until the week closes whether or not the Cell survived, and a meeting nobody can see is a meeting nobody records. Bounded by the window rather than by how recently the Cell closed, so the list never shows a meeting only Admin could act on. **It is read at `GET /api/v1/cells/meetings/pending`** (ruling of 2026-10-18, decision 0368), which carries a closed Cell's meetings itself, as the recording queue does; it had been read from the Cells listing, a closed Cell through `?state=CLOSED` (ruling of 2026-09-21), every page of each view for each month (decision 0340). **One row per Cell and the leader who files its meetings**, so a Cell handed over and then closed is a row for each leader. **Each meeting appears for the leader it names**, matching the dashboard (Section 19) and Section 7's answer for who may file it — a Cell handed over before it closed has meetings belonging to each leader, and showing them all to the last one would name somebody who cannot write them
- People with no active Cell membership within the viewer's scope (Section 10), at `GET /api/v1/cells/people-without-a-cell` (ruling of 2026-09-10). It is guarded by `cell.view_subtree` **against the actor**, with the scope narrowed in the module that runs the query — the shape the Cells index above already uses, though **which module that should be is recorded as open** rather than settled here, and a Cell capability rather than a People one because the act that resolves an entry is adding somebody to a Cell. It names no period and asks about now. **A person who leads an `ACTIVE` Cell is excluded**: a leader holds no membership row, so the literal reading would place every Cell Leader on a list of people needing a Cell. An archived Person and a merged-away one are excluded on the same ground as the sibling list in Section 5 — no act resolves their entry. So is a Person outside the pastoral tree (Section 5), whom nobody places in a Cell (decision 0339). Ordered by name, never by how long somebody has been without a Cell

Each entry offers the actions that resolve it — recording the missing meeting, which is its own leader's or an administrator's (decision 0322), confirming the Cell is still running, adding a member, or closing it with a reason. **The list *No meeting in 3 months* is the exception** (decision 0355): for a reader who may not close a Cell it offers no action. Since decision 0366 the Cells page offers it only to an account that may close, as *Inactive 3+ Months*, so a Full view leader hears of a quiet Cell in their branch from the Admin. The list detects; a person decides. Nothing on it changes any record on its own.

This is an attention list, not a ranking. It is filtered by a threshold, never sorted into an order of merit, and carries no score or colour grading (Section 13, Meeting summary and the ranking prohibition).

Because the threshold triggers a prompt rather than a state change, it can be tuned freely. Nothing irreversible depends on where it is set.

Schedule and category history are shown because both are effective-dated, and both change what a past month's figures mean (Section 10). A Cell that has moved day three times in a year is worth a leader knowing about; it usually means a venue problem or a leader under strain.

Both are shown as history, never as a count or a rate. Do not derive a stability score, do not surface frequent changes on the attention list, and do not order leaders by them. A leader who changes day often is not thereby a worse leader, and Section 13's prohibition on derived scores applies here exactly as it does to meeting status.

Because one leader can have multiple Cells, always distinguish:

- Cell Leaders
- Cell Groups
- Unique Cell People

Do not assume these counts are equal.

---

## 16. Network Summary Module

No sidebar item of its own: it is reached under `Reports` (Section 19, ruling of 2026-09-14).

Do not add a separate sidebar link for leadership-development metrics. Put them inside Network Summary.

Recommended tabs:

- Overview
- Development
- Generations
- Tree

### Overview

Show, for the selected scope:

- Total People — distinct people in the pastoral subtree
- Direct Leaders
- Cell Leaders
- Cell Groups
- Cell Group categories:
  - J12 Kids
  - Youth
  - Young Pro
  - Couple

### Development

Show:

1. DCC VIPs
2. Cell VIPs
3. Current Cell Leaders
4. New Cell Leaders for selected period
5. Cell Leaders with 12+ Members
6. Leaders with 12+ Direct Leaders

Every metric must support drill-down to the underlying people/leaders.

### DCC VIPs and Cell VIPs are reported separately

DCC and Cell are independent classification journeys (Section 12). A person may be a DCC VIP and a Cell Regular, or the reverse. Development therefore reports two distinct figures and never a single merged `VIPs` number:

- **DCC VIPs** — people whose first DCC attendance falls in the selected period
- **Cell VIPs** — people whose first Cell attendance falls in the selected period

A person may appear in both, and that is correct. Each figure counts unique people within its own domain (Section 20).

The two are kept apart because the pastoral follow-up differs. Someone who has attended a Cell but not yet a Sunday service needs an invitation to DCC; someone who has attended DCC but belongs to no Cell needs a Cell assignment. A merged total supports neither action without drilling down first, and choosing only one domain makes the other domain's newcomers invisible in Development.

Where a combined figure is genuinely wanted, present it in addition to the two, labelled `VIPs (DCC or Cell)`, and compute it as `COUNT(DISTINCT person_id)` across both. Never present it instead of the two.

### New Cell Leaders

Definition:

A person whose first qualifying Cell leadership started within the selected reporting period.

Do not use account creation date as the source of truth.

Store leadership start date/history.

### Cell Leaders with 12+ Members

Definition:

A current Cell Leader qualifies for `Cell Leaders with 12+ Members` when at least 12 distinct people belong (per Section 10, Cell Membership) to one or more Cell Groups led by that leader, **as of the end of the period being reported** — which for the current period means now. Section 3 already classes this as a current-state metric reflecting state as of the period reported; naming the as-of date here keeps it agreeing with the membership figures for the same month, and stops a closed period's answer moving as people join and leave.

This metric is based on current Cell membership, not DCC attendance and not Cell attendance for a selected month.

If a leader has multiple Cells, deduplicate people across those Cells — count each person only once per leader, even if they belong to more than one Cell led by the same leader.

Use positive/factual wording such as:

- `Cell Leaders with 12+ Members`
- progress display such as `8 / 12`, `12 / 12`

Do not label leaders negatively for being below 12.

### Leaders with 12+ Direct Leaders

Definition:

A leader with at least 12 direct pastoral children who qualify as leaders (Section 11, What "qualifies as a leader" means) — that is, twelve immediate children who are each themselves a current Cell Leader.

Count direct leaders only. Do not include deeper descendants.

### Generations

Calculate actual hierarchy depth/counts dynamically.

Example:

- Direct Leaders
- Generation 2
- Generation 3
- Generation 4

Do not hard-code actual counts to 12, 144, 1728. Targets/capacity may be shown separately if explicitly requested.

### Tree

Provide interactive/collapsible pastoral hierarchy.

Desktop may use a visual tree. Mobile should prefer collapsible hierarchical navigation rather than an excessively wide graph.

### Participation

Add a Participation section under Network Summary (do not add a separate sidebar link). Participation reporting is based on actual attendance history:

- No DCC attendance in the last 3 months
- No Cell attendance in the last 3 months
- No DCC and no Cell attendance in the last 3 months
- The same three views for the last 6 months

Participation reporting looks back over a rolling window ending at the report's date (or a selected historical date), not a calendar-month bucket — this is a distinct meaning of "month" from DCC/Cell Monthly Attendance (Sections 9, 12), which is bucketed by calendar month. Document and label this distinction clearly wherever both appear.

Archived people and Person records absorbed into another via Merge are excluded from Participation reporting — they are not part of current counts (Section 3).

Use neutral/factual language throughout. Do not label people as ghost, inactive, failed, lost, bad, or other judgmental terminology (Section 1, Principle 7).

**People's *Absent 3+ Months* tab is not Participation** (decision 0397, Section 17). It uses the last three finished calendar months, not a rolling window, and lists somebody only where each month carries an Absent mark for them, so it is a list to act on rather than an attendance report. Each page that shows either says which it is.

Reports must support authorized drill-down from Whole Church / Network / Leader to the actual people, consistent with every other Network Summary metric.

### Explaining changes in current totals

Network Summary must make material changes in current People totals explainable through historical movements and corrections, not silent number changes. Examples:

- New people
- Pastoral/Network transfers
- Archived records
- Restored records
- Duplicate merges/corrections
- Pastoral assignments performed by a Senior Pastor acting in the other Network

Senior Pastors may reassign within either Network (Section 5). When a Senior Pastor acts in a Network other than their own, the movement must be attributed to them by name, rather than appearing as an unexplained change in that Network's totals. The leader whose branch changed must be able to see who made the change and when. Reach that is visible is reach that can be reviewed.

---

## 17. Senior Pastor Reporting

Both Bishop Oriel Ballano and Pastora Geraldine Ballano can select:

- Whole Church
- Men's Network
- Women's Network
- Specific leader / subtree

They can drill down recursively:

```text
Whole Church
  -> Network
      -> Leader
          -> Downline Leader
              -> Cell
                  -> Person
```

**The Branch screen shows one person's branch of the pastoral tree as it stands now** (ruling of 2026-09-18), guarded by `people.view_subtree`: a breadcrumb, a focus block giving the person's member ID and where they sit, and their direct reports twenty at a time. **The focus block does not repeat who pastors the person**, which the breadcrumb shows (ruling of 2026-10-15, decision 0354); where nobody pastors them, it still says why (decision 0270). It carries headcounts of that tree — Cell Leaders beneath counting current Cell Leaders (Section 11) under `cell.view_subtree` — and, on each row, DCC records behind and Cell meetings behind for the current month, never added together: each a sum over that row's branch now of each leader's own unmet obligations (Section 20), DCC on events that have happened and a Cell on meetings whose day has begun, each only while its week is open (decision 0335), read under `dcc.view_subtree` and `cell.view_subtree` respectively, with the month named and marked open. Rows are ordered by name, and a filter may show only rows where either figure is above zero. A row's name and its Open control focus that person; Move is offered on each row to a reader holding `people.manage_pastoral_assignment`; search finds people by name. Its Still to record figures are plain numbers (ruling of 2026-10-13, decision 0340), and it hands Reports nothing. **It opens on the reader's own branch, and a reader holding no pastoral assignment opens instead on the Network roots their `people.view_subtree` reaches** (ruling of 2026-09-21), by name, each with its branch's headcounts and figures; a root is never moved (Section 5), so those rows offer Open alone.

**A Full view leader and an Admin have `Family Tree` as a tab of People, after People** (ruling of 2026-10-13, decision 0341; *No Leader Yet* between them since the ruling of 2026-10-21, decision 0381, moved from `Record`; *# of People*, between them from decision 0364, is under `Reports` since decision 0376); the Senior Pastors' screens and a Leader account without Full view do not. It is an outline of the reader's branch as it stands now: the reader first, opened on their direct disciples, each line opening that person's direct disciples in place, to any depth. Everyone is listed by name, whether or not they lead anybody; each line reads its direct disciples and everyone beneath (Section 5), or "leads nobody yet", and a name opens the person's page. It reads the Branch screen's routes under `people.view_subtree` and carries two of Branch's headcounts and no other figure or action. A reader holding no pastoral assignment starts at the Network roots their scope reaches, as Branch does. **A *Tree* / *List* switch shows the same people as a plain list** (ruling of 2026-11-02, decision 0422): the reader's people two levels down (decision 0437), laid out as the plain list below lays them out, offered to a reader holding a pastoral assignment.

**A leader's people are one plain list** (ruling of 2026-11-02, decision 0422; every level by the ruling of 2026-11-04, decision 0437): for a leader without Full view, on *My People*, everyone in their branch at every level, the people they disciple directly and everyone beneath them; for a Full view leader, inside Family Tree, two levels, the people they disciple directly and the people those disciple, the Tree beside it showing every level. The server decides which from the account's screens. Every account but one with the Full view screens, a Full view leader's or the Admin's, is given every level, a Senior Pastor's or one holding no role included. Each is read as the tree stands now (Section 5), under how many in all and a line saying how deep it goes: *Your 12, their 12 and everyone after them*, or *Your 12 and their 12 · Tree shows every level*. A row gives the name, the *Leader* who disciples them by full name (*You* for the reader's own) and the Cell Group they belong to or lead with who leads it by first name (*led by you* for the reader), or *No Cell yet*, in first-name order, and nothing in it is a link or an action. A leader without Full view reads it on *My People*, a tab of People after *Add People* and *Edit People* (decision 0526); a Full view leader inside Family Tree, above. It is read at `GET /api/v1/cells/people/mine` and its counts at `/mine/counts`, under `people.view_subtree` against the reader, a person's Cell, and who leads it, given only where the reader also holds `cell.view_subtree` over them. It is not kept on the phone; the app holds it in memory for ten minutes, and reads it again after a save made on that device.

**A Full view leader and an Admin have `Absent 3+ Months` as a fourth tab of People, after Family Tree, with no count** (ruling of 2026-10-27, decision 0397). It lists, at `GET /api/v1/people/absent` under `people.view_subtree` against the actor, resolved now, in first-name order, the current people of the reader's scope (neither archived, merged, nor outside the pastoral tree, decision 0339) for whom **each** of the last three finished calendar months, in Asia/Manila: was one they were in a Cell, or under a pastoral leader, for the whole month; carries at least one Absent mark for them at a Cell meeting or DCC Sunday, on each record's current line; carries no Present mark for them at either; and holds no meeting, held or moved to a date in that month, of a Cell they lead, leading a Cell that met counting as being there. Its columns are the name, opening the person's page, their pastoral leader, their Cell or the Cell they lead, and *Last at Cell* and *Last at DCC*, each their latest Present mark or *Never*. The page names the three months. A Full view leader reads their whole branch with no action. For the Admin each row carries Archive (Section 3), except a row for somebody who leads a Cell, which carries none and reads "Leads CELL-000012 (3 members): hand it over or close it first", the Cell ID opening the Cell, and a row for somebody who pastors anyone, which reads "Pastors 2 people: move them to another leader first". **Its attendance dates are read under `people.view_subtree`** (owner, 2026-10-28): every role holds it with `cell.view_subtree` and `dcc.view_subtree`, which decisions 0246 and 0247 read such facts under, and the list is People's. **The Admin alone has an *Absent 3+ Months | Archived* switch on it**: *Archived*, at `GET /api/v1/people/archived` under `people.manage_lifecycle`, lists everyone archived, newest first, with their last pastoral leader and Cell, the date and the reason, each with Restore. A person's page carries Archive for the Admin, and for an archived person the read-only archived line, with Restore beside it for the Admin (Section 3).

**Reports listed coverage by leader** (ruling of 2026-09-18), on Filed Reports, which is withdrawn (ruling of 2026-10-13, decision 0340); its routes remain and no screen reads them. As it stood: every leader who owns an obligation within the report's scope and period is a row, the reader first where they own one and the rest by name, and each row counts that leader's own obligations — the leader-events Section 9 counts for DCC and the scheduled meetings Section 12 counts for a Cell, each owned by one leader (Section 20), except a scheduled meeting whose Cell had no leader that day, which `CLAUDE.md` records as open — so the rows add up to the report's coverage. A row opens that leader's report, which counts their whole branch and so can show a larger figure than the row. A row is named only where the guard would admit that leader as a `LEADER` scope selector at the period's final millisecond, decided outside the report's snapshot (Section 24); the rest are counted in one line that names nobody, does not open, and is not shown when it counts nobody.

Nothing on either surface is ranked or coloured (Section 13).

**`Reports`' *Last 12 months* (its switch reading *Yearly*, with a small graph, decision 0443, which replaced decision 0416's *12 Months*) draws one figure month by month for the two Senior Pastors**, and for the Admin on all five of its figures (decision 0443 for *Attendance*, the ruling of 2026-11-08, decision 0459, for the three on *Counts*), Whole Church and each root's branch as the Senior Pastors' is (ruling of 2026-10-09, decision 0326, where it was a sidebar item of its own, `Trends`; a view of `Reports` since the ruling of 2026-10-20, decision 0377, at its address `/trends`, the tab kept; since the ruling of 2026-10-28, decision 0398, it is the last choice of one switch with the tab's lengths, in place of a *By period* row): Whole Church and each root's branch, or one leader's branch chosen by name. One leader is drawn at a time and never two, so that the graph cannot rank them. It may be drawn as a line or as bars, and colour marks the Whole Church and the two Network branches, never as the only difference (decision 0327, Section 23). **A Full view leader's *Last 12 months* draws their own branch alone, as a line** (ruling of 2026-10-21, decision 0380): no *Show* list, no bars, and no other line, read at `GET /api/v1/reports/trends/branch` under `reports.view_subtree` against a `LEADER` selector, each month authorized at its own final millisecond as that month's report would be, a month the reader could not have read, or that cannot be read at all, being a gap, and a period that has not begun refused (decision 0216); the figures stay one click away under *Show the figures*. Its line takes the colour the Senior Pastors' graph gives the leader's Network branch, blue for the Men's and pink, dashed, for the Women's, read from the leader's Network now and sent by the route, ink for a leader with none (ruling of 2026-10-25, decision 0388).

### My 12 / Direct Leaders report

For any leader, support a Direct Leaders report. Do not build an Oriel-only special report; use the same recursive report engine scoped to the current selected leader.

For Senior Pastors this can present their direct 12.

Useful views include:

- DCC classification
- DCC monthly attendance
- Cell classification
- Cell coverage — monthly-attendance buckets are a Cell-scope view only (Section 12)
- Current Cell Leaders
- New Cell Leaders
- Cell Leaders with 12+ Members
- Leaders with 12+ Direct Leaders
- Cell Groups
- Unique people
- Met / Moved / Did not meet trends, with reason breakdown and coverage

Do not create competitive or judgmental rankings. Show factual comparisons and trends.

This applies to meeting status by name. Senior Pastor reporting is the widest scope in the system and therefore the place where a leaderboard is most tempting and most damaging. Leaders must never be ranked, scored, or colour-coded by `NOT_HELD`, by coverage, or by any figure derived from them, decision 0325's *Completed* label aside (Section 19). Sorting and filtering within an authorized scope remain permitted; see Section 13, Meeting summary and the ranking prohibition.

A month is provisional until it closes, when its last week closes (Section 13). Reports must indicate whether the period shown is open or closed, because an open month's coverage figure is still changing. **Under `Reports` an open period says *As of today* and a closed one says nothing** (ruling of 2026-11-06, decision 0451, the owner's choice), so there the absence of that note is what says a period is closed; Record keeps its *Closed* tag (Section 19). **That note names the day, *As of today, 12 Nov*** (ruling of 2026-11-12, decision 0478), the year left out and the day read again when the app comes back to the front, so a screen left open past midnight or sent on as a screenshot says which day its figures are as of; wherever this section and Section 19 quote *As of today*, the dated form is meant.

---

## 18. Monthly and Yearly Reporting

Senior Pastors can view January through December for a selected year.

Reports must support:

- Whole Church
- Men's Network
- Women's Network
- Specific leader/subtree

Monthly reports must be generated from underlying individual attendance and relationship data, not manually entered aggregate totals.

Historical reports must respect historical pastoral assignments and Cell category history where applicable.

**The year view is its months** (ruling of 2026-09-19, decision 0257). *No screen shows this view since the ruling of 2026-11-05, decision 0443, which withdrew the calendar Year from every reader's Reports; the rule stands for any screen that offers a year again.* The Reports screen showed a year as one row per month that has begun, each row being that month's own report, requested and authorized as the monthly report is: Owed and Filed, never divided, the unique people it counts, and whether the month is open. The year row adds up Owed and Filed and nothing else, because those two count obligations, each of which falls in one month; unique people and classification do not add across months. A month the screen cannot read is said so on its row and left out of the year row. The two Senior Pastors' Year showed no such table (decision 0327). The yearly routes in Section 22 stay unbuilt.

---

## 19. Dashboard / Sidebar Guidance

### The sidebar is navigation

The sidebar carries links, never counts. Metrics belong on the Dashboard and inside the reporting modules, where they can carry the scope and period that make them meaningful. Adding live numbers to navigation means computing scoped queries on every page load and displaying figures stripped of the context needed to read them. **The Branch screen carries figures with their branch and month stated** (ruling of 2026-09-18, Section 17), and since decision 0364 is linked from nowhere; since decision 0379 it opens for no account. ***# of People* under `Reports` carries one leader's branch, or for a whole-church reader the church, for a month** (ruling of 2026-10-18, decision 0364, moved under `Reports` by the ruling of 2026-10-20, decision 0376). **A person's page carries that person's DCC figures** (decisions 0247 and 0260, Section 9). **The Cells page carries two totals, the Cells a person leads and the Cells in their scope, each dated as of today and each the filter that shows those Cells** (ruling of 2026-09-25, decision 0289), above the list they count. **Both are read from `GET /api/v1/cells/counts`** (decision 0309), which counts the running Cells `GET /api/v1/cells` lists for the reader, and those it lists with `led_by=me`, because a collection returns no total (Section 22); it also counts the closed Cells in the reader's scope closed as created in error, which the closed view leaves out (decision 0440).

This is the same rule already applied to leadership-development metrics and Participation, both of which live inside Network Summary rather than earning their own sidebar link (Section 16).

### Dashboard

Every tile carries four things: what it counts, the value, the scope it covers, and the period it covers.

```text
People                          DCC — October 2026
11,480                          4,120 people attended
Whole Church · as of today      Whole Church · open until 30 Nov
```

Scope must appear on the tile. The same tile reads 12 for a Cell leader and 11,480 for a Senior Pastor, and a figure without its scope cannot be discussed, screenshotted, or compared.

**Separate current-state tiles from period-based tiles.** Total People, Cell Leaders, Cell Groups and Direct Leaders are current-state and carry no period, except that the two Senior Pastors' # of Cell Groups, # of Cell Leaders and # of People count them for each month, a month that has ended at its final millisecond and the current month as of now (decisions 0326 and 0327). Attendance figures are period-based and are meaningless without one. Group them separately; never interleave them in one row. Section 3 depends on this distinction being clear, and a dashboard is where it is most easily lost.

**An open period must say so.** A month still open for submission is still changing. The same tile on the 5th and the 31st of a month shows very different numbers with nothing having happened.

**Attendance tiles count unique people, never occurrences.** A tile reading `DCC` shows the number of distinct people who attended at least once in the period, per Section 9, and drills through to the classification and monthly attendance views. Never surface an occurrence total as a headline figure (Section 1, Principle 10).

### Lead with what needs doing

A dashboard of counts tells a leader nothing to act on. The Dashboard is the sidebar's `Record` item and the screen a leader lands on (Sidebar, below), so it carries outstanding work (decision 0343). Two of these, the people with no Cell and the people needing a leader, are not recording work and are listed on `Cells` and `People` instead (ruling of 2026-10-21, decision 0381):

- meetings awaiting a record, for the user's own Cells (Section 13), and for their branch when they choose it (decision 0258, below) — **and for a closed Cell, each meeting shown to the leader it names, while its week is open**. **Each row says when it is due** ("Due Mon 9 Nov, 12NN") **or, once late, when it closes** ("Late · closes Mon 30 Nov, 12NN"), Late being a word and never only a colour; a row from before 26 October 2026 says when it closes, the end of 7 November; and a meeting or Sunday whose week has closed drops off (decision 0335). The due date is the reminder: nothing else interrupts a leader before it. It shows each one to the same person Section 7 authorizes to file it
- Cells needing attention within their scope (Section 15)
- people with no active Cell membership within their scope (Section 10), as `Cells`' *No CG Yet* (decision 0381)
- the outcome of a Cell leadership request the user submitted, of either kind (Section 10): each one they sent, pending or decided within the last 30 days, with its state in words, the reason where it was declined, and the Cell where one was approved (ruling of 2026-09-21, Section 7)
- people within their scope whose own pastoral leader holds no assignment, so a leader must be found for them (Sections 5 and 20), as `People`' *No Leader Yet* (decision 0381)

Each entry carries the action that resolves it, except that a person on *No CG Yet* is added to a Cell from their own page, which their name opens (owner, 2026-10-14, decision 0343), and that a person on *No Leader Yet* carries no move for a reader who may not move them, and says that a new leader is chosen by their Primary (ruling of 2026-10-16, decision 0356).

**The screen opens on three of these lists, one at a time** (ruling of 2026-09-25, decision 0290; the third by decision 0336): *Update Records*, *CG Records Due* and *DCC Records Due* (named *Pending CG Records* and *Pending DCC Records* until the ruling of 2026-11-05, decision 0446; *No Leader Yet* and *No CG Yet* were Record's fourth and fifth until the ruling of 2026-10-21, decision 0381, which made the first a tab of `People`, after *Add People* and, since decision 0526, *Edit People*, and the second a tab of `Cells`, after *Active Cells*, each with its count, for the Full view screens, a Full view leader's and the Admin's; an address naming either on `Record` opens it there) (the two Pending lists named *Reports* until the ruling of 2026-10-17, decision 0358, because they belong to Record), chosen by buttons of one size, as wide as the longest label, each carrying its count in a box (ruling of 2026-10-11, decision 0332) and none where the count is 0 (ruling of 2026-10-14, decision 0349), a list read a page at a time counting what it has read and saying there is more (*CG Records Due* read every page, with an exact count, from decision 0340 until decision 0368, the owner choosing the shared count on 2026-10-18). Update Records is split into Cell Group and DCC by two buttons of equal width, as are its two Whose choices (decisions 0332 and 0333). The Cell Group and DCC buttons carry their counts in a box, and none where the count is 0, as the tabs do (ruling of 2026-10-14, decision 0350). Each list is a table, a card per row on a narrower screen; the two lists of people, on `People` and `Cells` since decision 0381, show everybody, fifty at a time. The reader's requests follow the lists. **Record carries no month figures** (ruling of 2026-10-14, decision 0343): Reports' CG Attendance and DCC Attendance carry them. **CG Records Due is Section 15's list of Cells behind, laid out as DCC Records Due is** (ruling of 2026-10-18, decision 0368), at `GET /api/v1/cells/meetings/pending` under `cell.view_subtree` against the actor, over the reader's whole scope now, as DCC Records Due reads its own: one row per Cell and the leader who files its meetings, with a meeting that has come, has no record and whose week is still open (decision 0335), each earlier month's included while its weeks are open, which can be two months back (decisions 0315 and 0434), a closed Cell's included while its weeks are open. The row names the leader who files it, by first name, then the Cell; each such meeting is a line of its own, oldest first, labelled as Update Records labels a row; the row carries See meeting, and Record where the API says the reader may record the oldest, their own or on the leader's behalf (Section 14). Fifty at a time by cursor, with a search by Cell ID, leader or Member ID and, for a whole-church reader, a Network filter. It has no Whose switch, which belongs to Update Records. **Both Pending lists carry *Late only*** (decision 0368): the items past their deadline whose week is still open, decided on the server, never a colour and never an order (decision 0009). **DCC Records Due lists the leaders whose 12 are unrecorded for a Sunday whose week is still open** (ruling of 2026-10-13, decision 0336), at `GET /api/v1/dcc/pending-leaders` under `dcc.view_subtree` against the actor, over the reader's whole scope now: a Full view leader's whole branch, not stopping two levels down as *Leaders Under Me* does, and an Admin's whole church. A leader is listed for a Sunday they owe in coverage's unit (decision 0224), so a checklist with anybody marked is not. One row per leader, the reader's own included as *You*, except that a leader whose open Sundays have different recorders is one row per recorder, as when a leader is given an account between two of them (decision 0403); the tab counts leaders, not rows; by first name, then surname, then Member ID (decision 0359), fifty at a time by cursor, with a search by name or Member ID and, for a whole-church reader, a Network filter. A leader holding no account is shown as such, and the row names who records it (Section 9) only where the reader's `dcc.view_subtree` covers that person now (owner, 2026-10-13), an exception to decision 0313 point 14 below. Each Sunday is a line of its own, oldest first, labelled as Update Records labels a row (decision 0335). The row carries See checklist, and Record where decision 0313 offers it, decided by the API per row and opening the oldest Sunday, except that the reader's own row, and one whose records fall to the reader, carry Record alone; an Admin's rows carry Record wherever a recorder exists, which is where an Admin steps in on DCC, and also where the walk up a chain ending at a Network root finds nobody with an account, then or now, which opens that root's checklist (decision 0418). **Wherever a screen names the reader's whole scope it says *People you oversee*, or *Whole Church* for a reader holding it there** (ruling of 2026-10-06, decision 0317). **The sentences decision 0436 names, telling a leader about their own people, are reworded warmly, most of them saying *in your care*** (ruling of 2026-11-04): My People's count says it for every reader, being the reader's own people; in the others a reader holding the list's capability church-wide reads *in the church*, and the Cells page keeps its whole-church words; the scope's name on a switch, a picker or a report heading stays as decision 0317 has it. **Record's three tabs say what to do in words a leader need not work out** (ruling of 2026-11-12, decision 0477): *Update Records* states the week holding today and its due date as dates, from Section 13's rule, rather than the rule itself, and its empty list says whether the reader's Cell Group meetings, their DCC Sundays or their leaders' Cell Group meetings are what is recorded; *CG Records Due* and *DCC Records Due* point at the *Record* button and the leader each row names rather than asking which rows are the reader's. **The lines under *No Leader Yet*, *Absent 3+ Months*, *Cells to Approve* and *SUYNL*, and a Growth row's note, use everyday words rather than this application's own** (ruling of 2026-11-12, decision 0479): no *pastoral tree*, *handover* or *restart* in them, SUYNL said before its count, and a row the reader may not file for saying who records it rather than who does not. **No screen says *branch*** (ruling of 2026-11-12, decision 0482), the church not using the word for a leader's people: a screen names them *Your Disciples* as a heading, *in your care* in a sentence (decision 0436), or *[name]'s Disciples* and *in [name]'s care* for a leader opened; the page that was *Branch* is headed *Family Tree*; and the API's refusals a screen shows say the same. This section's own *branch*, in a figure's definition, an argument or a ruling's name, is the specification's word and is not shown. **Every tab row in the application writes its labels in title case rather than capitals** (decision 0332). **A Full view leader's Record has a further tab, *Recording Progress*, last** (ruling of 2026-10-12, decision 0334, the sixth until decision 0381 left four), so the leader records first and then sees the status. It is the Senior Pastors' *Recording Progress* (below) for the reader's own branch: two boxes counting everyone beneath the reader, each with the period before, then one row per leader of their 12 counting that leader and everyone beneath them, on Section 20's placement graph for the week or month, so the rows, with any *Others* line, add up to the boxes. A row is named only where the reader may open that leader (decision 0254); any other is counted in an *Others* line that names nobody. Its boxes carry the percentage, and its *Completed* the pale red, that the Senior Pastors' screen has (owner, 2026-10-12). **Where nobody beneath the reader owed a record in the period, one card replaces the boxes and the table** (ruling of 2026-11-12, decision 0476): *No leaders to follow up this week* (or *month*), saying none of the leaders under them had a Cell group or a DCC Sunday to record and that their own records are on *Update Records*; and the line under the tab is not shown on a phone. **On both Recording Progress screens an open week says when it is due and when it closes in one plain line**, "Due 9 Nov, 12NN · closes 30 Nov, 12NN", breaking only between the two and with no weekday, every deadline being a Monday; a month, or a week before the weekly rule, says only when it closes, and a closed period keeps its *Closed* tag (decision 0476, replacing the *Open until* tag). It is offered to an account holding `reports.view_subtree` over its own subtree, and the first tab stays *Update Records*. **The two tabs are named *Update Records* and *Recording Progress*** (ruling of 2026-10-17, decision 0362), having been *Update Record* and *Recording Status*; where the tabs name *Update Records*, its pane carries no heading repeating the name, and an account with no tab row keeps that heading, renamed. **Each figure on a Recording Progress row links to its Pending list** (ruling of 2026-10-19, decision 0370): the Cell group figure to *CG Records Due* and the DCC figure to *DCC Records Due*, narrowed to that row's leader and everyone beneath them now, within the reader's own scope, where the period is still open, somebody in it has not recorded, and that leader is within the list's scope now (a leader moved out of the reader's branch since the period stays plain text). The narrowed list names whose branch it shows, with *Show everyone*, and its search, Network filter and *Late only* still apply within it. A row counts on the placement graph for its period, a Cell meeting against the leader who led it that day (decision 0187), and closed weeks inside a month, while the Pending lists hold only what is still open now under the leader who files it, so the two need not match; the link shows what can still be done there. The Senior Pastors' Recording Progress has no Pending lists beside it and carries no links.

**The meetings half is one route of its own** (ruling of 2026-09-17). `GET /api/v1/cells/meetings/awaiting` is guarded by `cell.take_attendance` against the **actor**, the capability following the act that resolves an entry — submitting a meeting's record — rather than the rows the answer contains. **In its default view it returns the meetings the actor is the one authorized to file, and no others**: every scheduled meeting with no record, whose Manila day has begun and whose reporting month is still open, **whether its Cell is `ACTIVE` or `CLOSED`**, which is what makes the closed-Cell half of the bullet above reachable at all. The day bound is the one this section's own bullet needs — a meeting whose day has not begun takes no record (Section 13), so without it the queue would hold every remaining date of the month and offer no act that resolves them. The capability admits the caller and the restriction to the actor's own meetings, in this default view, is a check in the owning module, as it is for the DCC checklist.

**Who that is follows Section 7 and is two rules rather than one**, which is what the bullet above means by "the same person Section 7 authorizes to file it". On an **`ACTIVE`** Cell it is the current leader, whatever any record says: a Cell handed from A to B has B filing a meeting held under A. On a **closed** Cell whose window is open it is whoever led the Cell on the scheduled date, under Section 7's closed-Cell exception and only within it — such a meeting has no row and so carries no frozen responsible leader to read instead. Keying the whole population to the scheduled date would show one leader a task the submission route refuses them, and hide it from the leader who owes it.

**Two enumerations of a leader's Cells now exist and do not agree, deliberately.** The index is `ACTIVE`-only and this queue is not, so a reader comparing them finds a Cell in one and not the other; they answer different questions. The submission window is read here too, Section 13 owning the rule and this route being one more caller of it — the fifth, counted rather than estimated.

**The queue has a branch view beside the leader's own** (ruling of 2026-09-19, decision 0258). **A Full view leader is not offered it** (ruling of 2026-10-21, decision 0382): their Update Records is their own work alone, with no *Whose* switch, and their branch's work is on *CG Records Due* and *DCC Records Due*. It is hidden and not withdrawn, the owner keeping it for a later feature. The Admin keeps it, and a Leader account without Full view sees it as decision 0323 says (below). *Own Cell* under Cell Group and *Own 12* under DCC (named *Mine* until decision 0333, and *My own Cells* before decision 0311) is the population above and is the default, offered first, before *Leaders Under Me*, being a leader's first responsibility (ruling of 2026-11-07, decision 0454). *Leaders Under Me* (named *People I oversee* until decision 0333) adds the same outstanding work for everyone beneath the actor in the pastoral tree as it stands now, never the actor's grant, so a Whole Church grant does not make it the whole church. **For a Leader account it stops two levels down** (ruling of 2026-10-08, decision 0324): the actor's direct leaders and theirs with Full view, the direct leaders alone without it (decision 0323), each row as deep as the leader who owes its record — who files the meeting, or Section 9's submitter for a DCC line — and the API returns no row deeper, nor a DCC row whose submitter, found on the tree as of the Sunday, was nobody or is outside the pastoral tree beneath the reader as it stands now. A deeper leader still counts in every figure, and the reader may still read them wherever else they could. A Cell meeting is listed there when the leader who files it is the actor or beneath them **and `cell.view_subtree` covers that leader**; each row names that leader and carries Record where the actor may record it, under `cell.take_attendance` and `cell.submit_on_behalf` measured against that leader (decision 0192), and See meeting, read only, where the actor may read that meeting's roster (decision 0322), which the API decides per row. See meeting opens the roster with any marks already recorded (Section 7). **The branch view lists DCC too** (ruling of 2026-09-28, decision 0301, reversing decision 0258's point 4): one row per Sunday that takes a record now and per leader in the same branch, narrowed by `dcc.view_subtree`, with no DCC record for it — coverage's unit (decision 0224), so a leader part-way through their checklist is not listed. The actor's own row carries Record, and so does the row of a leader holding no account whose records fall to the actor (Section 9), because that leader's people are on the actor's own checklist. **Any other leader's row carries Record beside See checklist wherever the actor may record for that leader** (ruling of 2026-10-05, decision 0313), that is where they hold `dcc.take_attendance` and `dcc.submit_on_behalf` over them, or, for a leader holding no account, over the leader whose screen Record opens (below), which ends decision 0301 point 3's exception for those rows. By default only an administrator may, so another leader's row carries See checklist alone (decision 0322), as another leader's Cell meeting carries See meeting alone, an exception to "each entry carries the action that resolves it" above. Record opens the Sunday recording screen for that leader, or for a leader holding no account, for the nearest leader above them on the tree as of the Sunday who held one on that Sunday (owner, 2026-10-13, decision 0336; as of the Sunday since decision 0403), and is offered only where the actor may record for the leader whose screen it opens (Section 14). **The API decides it per row**, as it does for a Cell meeting, and a row without Record does not name the leader whose screen it would open (decision 0313, point 14). See checklist opens that leader's checklist for the month, read only: the people whose record they owe that the actor may see now, and each Sunday's mark. **The branch view is grouped by leader** (ruling of 2026-10-04, decision 0311): one line per leader with something outstanding, showing their name and nothing else, opened to show that leader's rows, each with its action and its own month label. The line is a heading over entries, not an entry. Leaders are listed by first name, then surname, then Member ID (decision 0359); no count or date stands on the line (Sections 5 and 13). The close of each earlier month's open work is also stated once above the list (decision 0434). The leader's own view stays one row per meeting, and its switch reads *Own Cell* or *Own 12*. Decision 0311 changed the screen's arrangement only, and the two routes add each leader's surname, first name and Member ID so that the order can be kept.

**`Record` carries no line above or below its welcome, the Senior Pastors' apart** (ruling of 2026-11-07, decision 0454, the owner's choice from screenshots of the installed app, an iPad and a laptop). The month above it and the Recording-only account's sentence under it, saying what the page is for and when each week is due, are not drawn. On a phone that space is the list's; from `sm` up an ⓘ beside the welcome opens them on a tap or a click, and closes on a second one, on Escape or on a tap elsewhere, a tooltip waiting on a hover being one no phone or iPad can open. Each row still says its own deadline. The *Whose* switch's heading is read by a screen reader and not drawn, its two choices saying what it is, and on a phone each choice spans the row. The verse under the welcome (decision 0425) is as wide as the page, lined up with the frame below it, and on a phone is justified with no word broken across a line. The Senior Pastors' heading keeps its month and its line.

**A recording screen's heading names what is recorded: *DCC · Sunday 8 November* on a DCC checklist, *Cell Group · Sunday 8 November* on a Cell meeting** (ruling of 2026-11-08, decision 0456, the owner's choice from screenshots of the installed app), a leader having taken one for the other when both read only the date. Neither screen writes a line under it that only explains the screen: the DCC checklist's count of who is listed and left to mark, and the Cell meeting's *Record what happened* and its note on what a correction does, are said elsewhere, by the counts, the bar at the foot, and the locked box. A line that says something about this meeting, such as that its week has closed or that the Cell's leader records it, stays. **What is already recorded is one line, *N of M recorded · Locked* or *Already recorded · Locked*, with an ⓘ** that opens why on a tap, on a phone too, its note under the line rather than floating beside it: a stray tap cannot change a recorded mark, and changing one needs permission to correct records, or *Edit* where the reader holds it. A meeting whose week has closed still says so in words under the line, not only behind the ⓘ.

**On the recording screens, asking for a new Cell is the tab *Request New Cell* beside *My Cell*, under the title *Cells*** (ruling of 2026-11-08, decision 0457, the owner's choice from screenshots of the installed app). It has an address of its own and its form fills the pane rather than a dialog, so a long form is a screen with a way back on a phone; sent, it returns to *My Cell*, and the tab is the way out, asking *Discard this request?* first when something is filled in. The form's labels are *Leader*, *Members*, *Category*, *Day* and *Time*; a hint stays in view only where it is a rule that stops a request (*not you*, *the leader's Network*), and what happens to somebody already in a Cell, and where somebody new is added, is behind an ⓘ beside *Members*, on a phone too.

**On that page, *My Cell* says what each Cell still has to record** (ruling of 2026-11-08, decision 0458, the owner's choice from screenshots). It reads the Cell Groups in the reader's care, then *You lead*, then *Led by your leaders* where there is one, then *Your requests*. Each Cell's card carries this month's coverage line as Section 12's two figures, *3 of 4 recorded this month*, followed by *· 1 to record* when the Cell is behind, as decision 0267 defines it and the server counts it, and *0 of 0* shown as it stands (decision 0225); while the month is open, *You lead* carries Section 17's open tag. Its *Meetings* and *Members* sit side by side at every width, and *Meetings* is filled on every Cell alike, so a Cell behind is told by the words and never by colour (Section 13). *Your requests* there is a plain list naming the leader and what was asked, its explanation behind an ⓘ, on a phone too. **Under *You lead*, *Led by your leaders* lists every running Cell in the reader's care that they do not lead** (ruling of 2026-11-10, decision 0463, the owner's choice from screenshots), at every level of their branch so the rows answer the count above them, ten at a time with *Show more*. **Each is a row that opens in place** (ruling of 2026-11-11, decision 0468, the owner's choice from screenshots, replacing decision 0463's cards): the leader's name, the Cell's size and short name, and this month's coverage line, opening with a **+** to its schedule and Cell ID, every member's name, and *See this Cell's meetings*. A Cell is recorded by its own leader (decision 0322), so a row carries no buttons and the reader's own Cells keep theirs. A Cell's members are read only when its row is first opened, under `cell.view_subtree`, and its link is not prefetched, so a row nobody opens costs the server nothing. It reads the Cells page's list under `cell.view_subtree` and adds no figure. My Cell keeps what it has read for five minutes; every accepted save still marks it stale at once.

**The two Senior Pastors have no `Record` since the ruling of 2026-11-14 (decision 0488)**, the Admin keeping the records for both Networks; what follows is the screen as it stood, which an Admin's `Record` still carries church-wide. **The two Senior Pastors' `Record` was *Recording Progress* alone, under that heading** (ruling of 2026-10-08, decision 0325, which gave it a second tab, *Update Records*, their own work, until the ruling of 2026-11-12, decision 0480), and none of the other lists. **The Admin, or the Senior Pastor's Network Admin, records a Senior Pastor's records on their behalf** (decision 0480): the Senior Pastor stays the leader those records belong to, so no figure moves, and keeps the capability to record, the tab alone being withdrawn. *Recording Progress* counts leaders for a week or a month: a leader owes a record in the period when a Cell meeting whose scheduled date falls in it has begun and they led that Cell on that date (its frozen responsible leader where it has a record), a later handover never moving it, or when, as of a DCC event in it that has begun and is not removed (decision 0229), they submit a DCC line, whether or not their account is active, who held an account being read as of that event so that a later one moves no past period (owner, 2026-10-08); they have recorded their Cell group when every such meeting has a record, and their DCC checklist when each such event has a record for someone on it, whoever entered it. Each leader counts once, all or nothing, a shape decision 0224 rejected for coverage and chosen here alone. It shows the whole church as two boxes, Cell group and DCC, each "X of Y leaders" with the period before it, then one table for each root's direct leaders, the rows being the root's children on Section 20's placement graph at the period's final millisecond, each counting that leader and everyone beneath on that graph, in first-name order (decision 0359) and never sorted by a figure, then an *Others* line for every leader who owed and sits in neither table, the two roots included, so the rows and *Others* add up to the boxes; each with a status: *Completed*, *N leaders still to record*, a leader missing both counted once, or *Nothing owed* where nobody owed. Where Section 20 refuses the placement graph, the tables and *Others* refuse and the boxes stand; a handover on a meeting's own day leaves it with the earlier-starting leadership (decision 0187). **Three exceptions hold for this screen**, the first also on their `Reports` and in the *Show* list of their `Trends` (decision 0326): each Senior Pastor sees both root tables in full on one screen, beside each other; each box also shows X as a percentage of Y, rounded down, which no other recording figure does but the boxes of a Full view leader's *Recording Progress* (decision 0334); and *Completed* is a pale red label, there too, a status shown by colour, which Sections 13 and 17 and this section otherwise forbid, the word still carrying it without the colour. A period stays open while any week it touches is, then changes only as a closed period does (Section 20). It is read under `reports.view_subtree` at Whole Church. **Each box and row counts on time first and late beside it** (ruling of 2026-10-12, decision 0335): a leader is on time in a column when everything they owed in it was first made by its week's deadline, late when all of it was made and some after, so a box reads "3 of 5 leaders on time · 60%" with "1 more recorded late" under it, and a row "2 of 3 on time, 1 late"; a period with no deadline in it, before 26 October 2026, says recorded instead. It opens on the week whose deadline last passed. **An Admin's `Record` carries this church-wide tab too, last**, after its five lists, because an Admin is the one who amends a closed week, with the links to the Pending lists decision 0370 gives (above).

### Dashboards differ by role

One fixed set of tiles serves nobody. A Cell leader has no downline leaders to count; a Senior Pastor has no attendance of their own to record.

- **Senior Pastor** — scope selector for Whole Church, Men's, and Women's; church-wide totals and the Development metrics from Section 16. They have no `Record` (decision 0488); their reports, *Last 12 months* included, are decisions 0326's and 0377's, below, under *People*, *Cells* and *Services*.
- **Admin** — platform operations, per the Admin dashboard below, not pastoral metrics.
- **Network Admin** — the same for one Network, with fewer powers (Section 7, decision 0469).

No dashboard ranks leaders, scores them, or colour-grades them (Section 13, Meeting summary and the ranking prohibition), decision 0325's *Completed* label aside.

### Sidebar

The sidebar has six items for the Admin, `Conquest` the sixth (ruling of 2026-10-29, decision 0407), five for a Leader account with Full view, the fifth labelled `SUYNL` (decision 0383), four for a Leader account without Full view and four for a Senior Pastor, People, Cells, Services and Conquest (ruling of 2026-11-14, decision 0488, which replaced their Record, Reports and Conquest of decision 0407; decision 0377 folding their `Trends` into `Reports`; ruling of 2026-09-14, extended by the first ruling of 2026-09-16 which added `Conquest`, and renamed by the second, which made Conquest one tab of `Growth` alongside SUYNL and Training; `Network` became a tab of `People` by the ruling of 2026-09-24, and was renamed `Branch` by the ruling of 2026-10-06). What a person fills in is under `Record`, and what they read is under `Reports`. Each module keeps its section and its name; the label is what reaches it.

```text
Record     the Dashboard, and recording DCC and Cell attendance (Sections 9, 12, 13)
Reports    Cell Groups, DCC, Encounter Readiness (the SUYNL report, decision 0378), Training and # of People (a Full view leader: the Senior Pastors' five for their own branch, each by period or over its last 12 months, decision 0380; a Senior Pastor: the same five under *People*, *Cells* and *Services* instead, decision 0488, each by period or over its last 12 months, decisions 0326 and 0377, chosen on one switch, decision 0398), and Network Summary when it is built (Section 16)
People     My People and Search (Sections 3 and 8), No Leader Yet on the Full view screens (decision 0381), Family Tree, the pastoral tree (Section 5), and Absent 3+ Months (decision 0397)
Cells      the Cell Leaders module (Section 15): Active Cells; No CG Yet on the Full view screens (decision 0381); for the Admin, Under 3 Members, Inactive 3+ Months, Time Clashes and Closed Cells (decision 0366); and Cells to Approve for an account holding cell.approve_leadership (decision 0352); the lists asking for action under one Needs Attention tab where more than one is offered (decision 0420)
Growth     SUYNL and Training (Section 28)
Conquest   the four G12 goals, for holders of `conquest.view_subtree` at Whole Church, by default the Admin and the two Senior Pastors (Section 27, decision 0407), and for a Network Admin (decision 0469)
Cells      a Leader account without Full view: its own Cells and those its leaders lead (decision 0463), on the page titled Cells, its tabs My Cell and Request New Cell (Section 15, decisions 0323, 0371 and 0457; it opens on how many Cell Groups are in the reader's care as of today, at every level of their branch, as My People lists its people, decision 0438)
SUYNL      a Leader account, with Full view or without, in Growth's place: the Growth SUYNL tab (Section 28, decisions 0323, 0360 and 0383)
```

**`Growth` is its own item rather than a screen under `Record`**, even though a leader files lessons, graduations and confirmations there. `Record` is the recording of attendance against a dated event — a Sunday, a meeting — with a submission window closing behind it (Sections 9 and 13). A lesson is done, a school is graduated and a goal is reached on days nobody scheduled, and none of them shuts. Putting Growth under `Record` would put screens with no window inside the one place a window always applies.

**`Growth` carries two tabs, `SUYNL` and `Training`**, which keeps the sidebar short. They are also what one leader asks one person about in one sitting. **`Conquest` is an item of the sidebar of its own, after `Growth`** (ruling of 2026-10-29, decision 0407, replacing decision 0406's link above the tabs, which replaced the third tab), at `/conquest`, for any account holding `conquest.view_subtree` at Whole Church, which by the roles' defaults is the Admin and the two Senior Pastors, and for a Network Admin (decision 0469): the item and the page follow that capability rather than a role or the reach of Reports (decision 0407); `/growth/conquest` forwards there. **A Full view leader's `Growth` has the `SUYNL` tab alone** (ruling of 2026-10-17, decision 0360), and a person's page shows them SUYNL and no Training; Training is hidden rather than withdrawn, so it returns beside it, and they hold no `conquest.view_subtree` at Whole Church, so Conquest is not on their screens. **Their item is labelled `SUYNL`, and so is the page's heading** (ruling of 2026-10-22, decision 0383), as a Leader account without Full view's is, since the item holds nothing else; the tab row stays. **A person's page heads the frame `SUYNL` for every reader who is never shown Training**, a Leader account with Full view or without, and names SUYNL once rather than again in its row; a reader shown Training keeps `Growth`, the two halves under it. If Training returns to a Full view leader, so does `Growth`. The Encounter seasons page marks SUYNL and links back to it for such a reader.

**`Reports` carries five tabs — `Cell Groups`, `DCC`, *Encounter Readiness*, `Training` and *# of People*** (ruling of 2026-09-25, decision 0292; *# of People* from `People` by the ruling of 2026-10-20, decision 0376; *Encounter Readiness* the SUYNL report, so named by decision 0378), each its own address, three across on a phone. **`Cell Groups` and `DCC` are one tab, *Attendance*** (ruling of 2026-11-02, decision 0420, the owner's own layout), a *Cell Group* / *DCC* switch inside it choosing which, each keeping its address: the Admin's tabs are *Attendance*, *Counts*, *Encounter Readiness* and *Training*, **the three # figures one tab, *Counts*** (ruling of 2026-11-03, decision 0433), its *Cell Groups* / *Cell Leaders* / *People* switch beside *Monthly* / *Yearly* and the month in one control bar and each figure keeping its address, the switch staying on the graph from count to count (decision 0459), and a Full view leader's *Attendance*, *# of Cell Groups*, *# of Cell Leaders* and *# of People*. **The two Senior Pastors' were five tabs, *CG Attendance*, *DCC Attendance*, *# of Cell Groups*, *# of Cell Leaders* and *# of People*, with no *Cell Group* / *DCC* switch** (ruling of 2026-11-12, decision 0481), one row from `lg` up, a tab within a tab being one step too many for them, **until decision 0488 put them under three items of their own, *People*, *Cells* and *Services* (above)**, **and so are a Full view leader's** (ruling of 2026-11-12, decision 0483), whose *Weekly* / *Monthly* / *Yearly* switch sits in the control bar beside the month rather than on a line of its own above it, so the period is one control. **A Sunday removed from the DCC calendar is said to be *not counted*, never *no service*** (decision 0483): DCC is held every Sunday, and the removal is a decision about counting, so the note reads *Sunday 14 June not counted*, *How often people came* says *N Sundays counted this month*, and Record's DCC list *Not counted* with its reason. Where this section counts five tabs below, it counts the reports, which are unchanged; *CG Attendance* and *DCC Attendance* are the two sides of that switch, and the Senior Pastors' two tabs. **`Conquest` is not under `Reports`** (ruling of 2026-10-29, decision 0407): it is an item of the sidebar of its own, and `/reports/conquest` forwards there. Filed Reports, a sixth, is withdrawn for every account: who is behind is on `Record`'s Recording Progress and its Pending lists (ruling of 2026-10-13, decision 0340). Cell Groups and DCC keep their recording coverage first (Section 12). Cell Groups carries Weekly and Monthly, each opening on My 12, with coverage as one line above it (decision 0293), and DCC carries the same, with the Sundays counted under its coverage line, "How often people came" on Monthly only, and the Men's and Women's Networks kept in Figures for, each showing its own total (decision 0294). **Every reader's *Attendance* offers Weekly, Monthly and *Yearly*, on one line beside *Cell Group* / *DCC*** (ruling of 2026-11-05, decision 0443, by owner ruling): the Admin, a Network Admin and a Full view leader alike. **The two Senior Pastors' CG Attendance and DCC Attendance offer *Monthly* and *Yearly* alone, with no *Weekly*** (ruling of 2026-11-13, decision 0485): they read the church by month and its trend, and a week is what a leader who records follows up; a week's address opens the month for them, as a quarter's does for everyone. **Their Network choice on those two tabs is three buttons with no list of names** (ruling of 2026-11-13, decision 0486): a Primary's figures open by the Primary's name in the table, which led to the same figures as the list did, and *Back to your report* returns, or, two levels down on CG Attendance, *Back to* the leader above (decision 0491); while a Primary is open no button is pressed. **The buttons read *Men* · *Women* · *Both*, the reader's own Network first and chosen on opening, with no *Figures for* label, side by side on a phone** (ruling of 2026-11-14, decision 0491, replacing 0486's *All*, *Men's* and *Women's*), and *Men* or *Women* is laid out as *Both* is, the Network's boxes and then its root's table of Primaries, on DCC Attendance too. *Men* and *Women* narrow CG Attendance by the Cell's Network (Section 20, decision 0469) and DCC Attendance by membership (decision 0219). **Every switch that chooses a Network reads *Men* · *Women* · *Both*** (decision 0491), the Admin's *Network* filter on Record's two Records Due lists included, which opens on *Both*. Every other reader with *Figures for* keeps the list. *Yearly* is the last 12 months, the graph below, its button carrying a small graph and no line explaining it (decision 0451, which removed "Yearly is a graph of the last 12 months, one point a month."). **Quarterly and the calendar Year are withdrawn from every reader's screens**, and with them the Year's month-by-month table (decision 0257) and decision 0310's finished quarters and years; an address naming a quarter or a year opens the month. The month and *Figures for* stay in the panel under the line. The screens apply this and the API does not: the report routes still answer a week, month, quarter or year that has begun (decisions 0293, 0294 and 0310). Training shows its Growth page's counts read only, as of now. The SUYNL report is labelled *Encounter Readiness* for every reader and shows the next Encounter season and who is getting ready for it (decisions 0296 and 0297), with no count cards of its own: Growth's SUYNL carries Not started and In progress, where lessons are ticked (ruling of 2026-10-20, decision 0378; Graduated hidden by decision 0386). Nothing under `Reports` files or changes a record. **A Full view leader's `Reports` has the Senior Pastors' five tabs, for their own branch** (ruling of 2026-10-21, decision 0380, replacing the four of decisions 0340, 0360 and 0376): *CG Attendance*, *DCC Attendance*, *# of Cell Groups*, *# of Cell Leaders* and *# of People*, each by period or over its last 12 months as the Senior Pastors' are (below), two by two on a phone and from `sm` sized to their words in one row on the left, in the tab style of People, Growth and Cells, rather than equal buttons (ruling of 2026-10-17, decision 0361). *Encounter Readiness* and Training are hidden from them and not withdrawn: the account keeps its capabilities, and the pages are kept for a later tier but do not open for a Full view leader by their address either (ruling of 2026-10-21, decision 0379), and only the Admin's tabs carry *Encounter Readiness*. **The names of the leader's disciples are plain text on all five and open nothing**, and there is no *Figures for*: the leader reads their own branch. The two Cell counts are the Senior Pastors' figures one level down, read at `GET /api/v1/reports/counts/branch` as *# of People* is (below). A reader holding `reports.view_subtree` short of Whole Church who is not a Senior Pastor is treated as a Full view leader here. Their two attendance tabs are laid out as the Senior Pastors' (next), for the leader's own branch: their 12 with Total first and their own row and no visible label above it, and decision 0293's two lines under the rows, the table's Total row giving the branch's figures. **There are no cards above the table** (ruling of 2026-10-18, decision 0365), since its Total row carries the same figures, and below `lg` it is the same table, every figure in view in equal columns, its headings and names shortened (decision 0451, replacing two short lines a leader). **There is no coverage line** (ruling of 2026-10-18, decision 0363): one switch holds Weekly, Monthly (decision 0380) and *Last 12 months*, read *Yearly*, unlabelled (decision 0398, replacing the *Show* label), on the line beside *Cell Group* / *DCC* since decision 0443, the period in the panel under it between its two arrows, and one plain note in that panel says *As of today* while the period's records are still open and, on DCC, names any Sunday with no service; once its records have closed, a period with every Sunday held has no note (decision 0451, which took out the Sundays counted, the closing time and *Closed*). As for the Senior Pastors (decision 0327), whether their people have recorded is read on Record's *Recording Progress*. **The two Senior Pastors' `Reports` has five tabs instead** (rulings of 2026-10-09, decisions 0326 and 0327): CG Attendance and DCC Attendance as the Cell Groups and DCC tabs above, # of Cell Groups, # of Cell Leaders and # of People, each giving Whole Church figures and then both roots' tables of their direct disciples, headed *Primaries*, which add up with an *Others* line, or for CG attendance with decision 0293's two lines, once under both tables. On all five, a table's rows are the root's direct disciples on Section 20's placement graph for the period, so, for example, a Primary whose assignment ended within it keeps their row for it (ruling of 2026-10-11, decision 0331). Each is read under `reports.view_subtree` at Whole Church or, for a Network Admin, across their own Network (decision 0469). The three counts are monthly, a month that has ended counted at its final millisecond and the current month as of now. A Cell closed `CREATED_IN_ERROR` is in no month's # of Cell Groups or # of Cell Leaders, here or in Trends, the months before its closure included (ruling of 2026-10-11, decision 0330). A Person outside the pastoral tree at a month's end (Section 5), judged at that instant, is in no month's # of People, here or in Trends (ruling of 2026-10-13, decision 0339). **# of People is split in three beside its Total, *Cell Members*, *Cell Leaders* and *Not in a Cell*** (owner ruling of 2026-11-17, decision 0498), in every box and row, on the Senior Pastors' *People*, a Full view leader's *# of People* and the Admin's and a Network Admin's *Counts* alike: of the people that month's # of People counts, those leading a Cell at its instant, those holding a Cell membership then who lead none, and the rest, so a person is in one of the three and the three add up to the Total; somebody who leads one Cell and is a member of another is a *Cell Leader*, and a Cell closed `CREATED_IN_ERROR` gives nobody a membership or a leadership at any instant. *Cell Leaders* there is # of Cell Leaders read over the people counted. The four boxes are side by side from `sm` up and two by two on a phone, each saying when it is as of, and *Yearly* stays the one line of the Total. **On the Senior Pastors' *People* and the Admin's and a Network Admin's *Counts*, *# of People* also carries *Cell Groups*** (owner ruling of 2026-11-30, decision 0520): that month's # of Cell Groups, from the same read and so at the same instant, as a fifth box and as a column after *Total* in every root's table and on *Others*, and on a root's own row and Total row where the Senior Pastors' tables carry them, set apart by a line because it counts Cells and is in no sum with the four. The five boxes are on one line from `sm` up and two by two on a phone, the fifth alone in its row; on a phone the column is headed *CGs*, the church's own short form, with *CGs = Cell Groups* under the table and the full name said to a screen reader (decision 0451). Each reader sees it over the scope they already read, the Admin the whole church, a Network Admin their own Network, the Senior Pastors *Men*, *Women* or *Both*. A Primary's 12 opened from *People* and a Full view leader's *# of People* do not carry it. On their attendance tabs there is no coverage line; they read whether the church has recorded on their `Record` (decision 0327). **On the Senior Pastors' and a Full view leader's five tabs, and the Admin's *Attendance* and *Counts* (decision 0459), one switch chooses how far back to look** (ruling of 2026-10-28, decision 0398, replacing decision 0377's *By period* / *Last 12 months* row): the tab's lengths and then *Last 12 months*, its button reading *Yearly* (decision 0443), which is Weekly and Monthly on an attendance tab, Monthly alone on the Senior Pastors' (decision 0485), and Monthly alone on a *#* tab. On a *#* tab the switch sits in the panel with the month stepper beside it; on *Attendance* it sits on the line beside *Cell Group* / *DCC*, for the Admin too (decision 0443). *Last 12 months* has no month stepper. Every button of the switch is one width, in one row from a small screen up and sharing the row on a phone; every month stepper on these tabs, an Admin's *# of People* included, is one joined box with one width for every month, and on a phone it takes its box's width, ‹ and › at the two ends and the period between them on one line, a week inside one month read *8–14 Jun 2026* (decision 0451). Choosing keeps the tab.

**On a phone, below `lg`, a Full view leader's and the Senior Pastors' tables under `Reports` are one table with every figure in view** (ruling of 2026-11-06, decision 0451, the owner's choice from screenshots of the installed app; it replaces decision 0365's two short lines a leader and the owner's of 2026-10-08 for the Senior Pastors' *#* tables). These are a Full view leader's 12 on *Attendance* and their three *#* tabs, and the Senior Pastors' Primaries tables on all five and the Admin's *Counts*; the Admin's own *Attendance* table and any leader opened through *Figures for* keep their form. The number columns are equal. (Every journey table heads its stages *VIP · 2nd · 3rd · 4th · Reg* at every width since the ruling of 2026-11-08, decision 0460, a screen reader hearing the full name.) A table with several figures heads them short — *Total · VIP · 2nd · 3rd · 4th · Reg*, and on *# of Cell Groups* *Total · J12 · Y · YP · C* with the line *Y = Youth · YP = Young Pro · C = Couple* under it — and names each leader short, in place of Section 3's composed name: the whole first-name field and the surname's first letter, the middle name left out, so *John Andrew Peter E. Santos* is *John Andrew Peter S.*, and the title left out except that a Pastor or Pastora is written *Ps* before the name, *Ps Lina O.* (owner, 2026-11-07); where two in one table would read the same, each takes more of the surname until they differ (*John Andrew Sa.*, *John Andrew So.*), a group in which one would need its whole surname takes every whole surname, and two alike to the whole surname keep their full names. The own row says *You*, *You · no Cell* or *You · 2 Cells*, and decision 0293's two lines read *Under 2+ leaders* and *Elsewhere in branch*. A table with one figure keeps full names. A screen reader hears every heading and name in full, and a name that is a link is named by its short form and then its full one, so speaking what it shows selects it. The short name is built from the stored fields, never by splitting a full name, so each report row naming a leader carries `first_name`, `last_name` and `title` beside `full_name`. A *#* tab's figures are tiles, the label above the figure, a tab with one figure giving it the whole row on a phone and a larger figure at every width; the first tile says *As of today* for the current month or *As of 31 October 2026* for one that has ended, where *as at today, so far* stood beside the month. On *Attendance*, under `Reports` only, an open period says *As of today* — beside the Senior Pastors' month in place of *so far*, under it on a phone, and beside the Admin's in place of the *Open until* tag — and a closed one says nothing in place of *Closed*; open there is the period's records still being open (Section 13), not the period still running. Record's *Recording Progress* keeps its closing time and *Closed* tag. The heading line beside *Reports* is not shown on a phone. From `lg` the tables keep their headings and names, their columns are fixed equal shares, and the tiles and the words change as above.

`My Account` sits in the sidebar's footer and is not one of the items: **one row, the whole of it the link** (ruling of 2026-11-05, decision 0445, replacing the person's name above an underlined *Account and session*), the person's first initial in a white circle, their first name, and *My Account* under it, marked when it is the current page as an item is. The account page is titled *My Account*, and the phone's account button keeps its icon, named *My Account*.

**A Cell's meeting screens are `Cells`'** (ruling of 2026-11-10, decision 0467) — a Cell's list of meetings and the screen a meeting is recorded on — for every account with a `Cells` item, which on the recording screens is the item that opens *My Cell*; **the Senior Pastors' are under their *Cells*** (decision 0488), which holds their Cell figures, their `Record` being hidden; until then they kept them under `Record`. *(Until decision 0467 they sat under `Record` for every account, as recording, wherever they were reached from.)* The list of meetings carries no section name or tab: it opens on a small arrow back naming where it goes — *Cells*, *My Cell*, or *Update Records* — then the Cell, its ID and leader, a pill to its members, and its meetings headed by the month they show. Its explanation is behind an ⓘ from a tablet up and not shown on a phone (decision 0454), and on a phone its dates read *June 13*. A Cell's page offers *Change when it meets* and *Change category* only to an account holding `cell.manage_configuration`, which the Senior Pastors do not (decisions 0326 and 0379).

**A Leader account without *Full view* sees the recording screens** (ruling of 2026-10-08, decision 0323, replacing decision 0277's one order for every account). Its sidebar is `Record · People · Cells · SUYNL`, and it lands on `Record`. `Record` shows Update Records and no other list; its *Leaders Under Me* switch shows only while a leader holding an account sits directly beneath the reader, and then lists the reader's direct leaders only. `People` is *Add People*, *Edit People* (decision 0526) and *My People* (decision 0422). Its `Cells` is the reader's own Cells — members, this month's meetings, and asking for a new Cell — on a page titled *Cells* whose tabs are *My Cell* and *Request New Cell* (decision 0457), the Cells its leaders lead beneath its own (decision 0463), and adds members without offering removal; the item read `My Cell` until the ruling of 2026-10-19 (decision 0371), and the page kept that title until decision 0457, and no account has both this item and the Cells module's. `SUYNL` is the Growth SUYNL tab as an item of its own. Section 7 refuses such an account the routes of the seven capabilities it withholds; what else these screens leave out, the reader may still be allowed to read, and it is left out to keep the screens short. The API tells the client which screens an account has, and the client never works it out from a role or the capabilities; the `Conquest` and `Admin` items are the two exceptions, each following one capability at Whole Church, or the Network Admin role (decisions 0407, 0419 and 0469). When this is built, the two Network roots and their direct leaders start with Full view and every other Leader account without it, taken once from the tree that day and ticked by hand by an administrator (decision 0323). **An account holding `SENIOR_PASTOR` sees `People · Cells · Services · Conquest`** (ruling of 2026-11-14, decision 0488, replacing the `Record · Reports · Conquest` of decisions 0326, 0377 and 0407), the same four along the bottom of a phone or tablet and in the sidebar of a laptop, with no `Record`, `Reports` or `Growth` item. Their reports sit under the three that hold them: *People* is *# of People*, with no tabs, and a *Men* · *Women* · *Both* switch, the reader's own Network first and chosen on opening, each Network its total and its root's table, which ends with the root's own row and a Total, *Others* then shown only for somebody beyond the roots, and a Primary's name opening that Primary's 12 on the page with *Back to People*, where a name with people beneath it opens that leader's 12 in turn, a level at a time (ruling of 2026-11-14, decision 0490); *Cells* is three tabs, *CG Attendance*, *# of Cell Groups* and *# of Cell Leaders*, one row at every width, the two counts with *People*'s switch, Primary's 12, root's own row and Total, their *Back to Cells* (ruling of 2026-11-14, decision 0491), the root's own figures read with the rows in one read, and *CG Attendance* with the Network buttons below; *Services* is *DCC Attendance* under one tab, *DCC*, a second, *Crossover*, being parked (decision 0491); two levels down the way back names the leader above, *Back to* and their name, on *People*, the two counts and *CG Attendance* (decision 0491); each page is headed by its item, and keeps its address, its *Last 12 months* and its Network choice, a report's twelve months staying under the item that holds it. `Record` is hidden, not removed: its address, and a Sunday's checklist under it, answer the note below. A person's page still opens from a name, which no longer opens a leader's branch (ruling of 2026-10-18, decision 0364); the one exception is a Primary's name on the Senior Pastors' *People*, *# of Cell Groups* and *# of Cell Leaders* tables and on each of their four *Conquest* tabs, which opens that Primary's 12 (decisions 0490, 0491 and 0494). A Cell's meetings and members, which open from no screen of theirs, lead back to *Cells*. **The Admin sees `Record · Reports · People · Cells · Growth · Conquest`** (rulings of 2026-09-22 and 2026-09-24; `Conquest` by decision 0407), and a Leader account with Full view sees `Record · Reports · People · Cells · SUYNL` over its own branch (decision 0383). **A page not on an account's screens does not open for it** (ruling of 2026-10-21, decision 0379): its address, typed or kept from an old link, shows a short note naming the account's screens and a way to its start screen. An account's pages are those its items and tabs reach and the pages those open, such as a Cell's meetings from Record and a person from a name, and a link to a page the account does not have is not drawn either. Nothing about this authorizes anything: the API still decides every request (Section 1, principle 4). **`Reports` carries *# of People* for every account whose screens have it** (ruling of 2026-10-18, decision 0364, *# of People* taking `Branch`'s place, moved from `People` to `Reports` by the ruling of 2026-10-20, decision 0376): the Senior Pastors' figure, on the screens a Full view leader and the Admin have, as the server names them, at `/reports/number-of-people`; the address it had under `People` forwards there. A Full view leader's counts their own branch for a month at `GET /api/v1/reports/people/branch`, under `reports.view_subtree` against a `LEADER` selector dated as every report's is, as the Senior Pastors' counts the church: the box, one row per direct disciple counting them and everyone beneath them on Section 20's placement graph, then their own row, adding up to the box; a name is plain text (decision 0380). *# of Cell Groups* and *# of Cell Leaders* for that branch are counted the same way at `GET /api/v1/reports/counts/branch`, a Cell towards the leader it had then (decision 0380). Which of the two a reader sees follows the reach of `reports.view_subtree`: a whole-church reader, the Admin, sees the Senior Pastors' figure itself. The `Branch` screen is linked from nowhere and opens for no account (decision 0379); a name that opened it, on the Admin's *Counts* and on *Recording Progress*, opens the person's page, and on the Senior Pastors' *People*, *# of Cell Groups*, *# of Cell Leaders* and *Conquest* it opens that Primary's 12 (decisions 0490, 0491 and 0494). **`People` carries `People`, its own address** (decision 0288). **The `People` tab is labelled *Add People*** (ruling of 2026-10-15, decision 0354), for what it is for; the sidebar item stays `People`. **Since the ruling of 2026-12-06 (decision 0526) *Add People* is the add form itself, and the search is a second tab, *Edit People*.** A Full view leader and an Admin also have `Family Tree` (decision 0341, Section 17). **A person's page links to their place in the tree as *Where they sit*** (ruling of 2026-10-06, decision 0318), so *Network* only ever names the Men's or the Women's Network (Section 4). **The screen a person lands on follows the screens the server names and never a role**, save the `Admin` item, which follows `accounts.manage` at Whole Church (decision 0419) (ruling of 2026-10-19, decision 0372): the Senior Pastors' screens land on *Services*, their DCC Attendance (decision 0488, which renamed the `Reports` they landed on), a holder of `accounts.manage` at Whole Church on the `Admin` item (decision 0419), a Network Admin on the `Admin` item too (decision 0469), and every other account on `Record`. It followed the reach of `reports.view_subtree` until then, which put the Admin on `Reports` beside the Senior Pastors, while the Admin's work, the Pending and Awaiting lists, is on `Record`. The client still derives nothing from a role: the API names an account's screens (decision 0323).

**The `Admin` item is for an account holding `accounts.manage` at Whole Church** (ruling of 2026-11-02, decision 0419), by default the `ADMIN` role alone, and is its landing screen. A Network Admin has it too (below). It is set apart from the items above: the last item of the sidebar, below a rule under the words *For the administrator*, and on a phone an *Admin* button in the top bar beside the account button rather than a button of the bottom bar.

**A Network Admin's screens are the Admin's, each showing their own Network** (ruling of 2026-11-11, decision 0469). Their sidebar carries the Admin's six items, every tab of `Reports` and of `Cells` included, and a control needing what they do not hold is not offered. Where the Admin's `Reports` lists both roots' Primaries, theirs lists their own root's alone. They have the `Admin` item too, with two tabs: *Home*, below, for their Network, and *Accounts*, the Leader accounts of their Network. They have no *Settings* and no *Audit Log*.

**The Admin's page for one person is three views under its actions** (ruling of 2026-11-09, decision 0462), chosen by a switch and each keeping its address: *Overview*, what is known of the person; *Account*, the account, its ticks, what can be done about signing in, and *Is this person recorded twice?* and *Archive*; and *Who opened*, the log of Section 8, read only when opened. An account offered only the first sees no switch and the page it always had.

**A page is as wide as what it shows, and starts beside the sidebar** (ruling of 2026-10-28, decision 0402). A list or a table is up to 1280px wide, one person's page up to 1024px, and from 1536px wide up to 1600px with its boxes three across (owner, 2026-11-03, decision 0426), and a form up to 1280px too, set out in sections with related fields side by side (owner, 2026-10-30, decision 0410), while Where they sit keeps 768px; Account is as wide as a list, its *Username*, *Your email* and *Your password* side by side, with no list of what the account may do and no tab row (ruling of 2026-11-02, decision 0421); on a wider screen the spare width falls to the right rather than being shared on both sides, so moving between pages moves only the right-hand edge. **A heading carries no line that only repeats its title, tabs, headline or the labels below it**; a line stays where it says something the page does not, such as a count, what a name stands for, or an instruction. The People tab's heading line named in decision 0385 is gone by this rule.

Do not add Birthday as a sidebar item.

Birthday remains person data and is used to calculate age.

### Admin dashboard

Admin focuses on platform operations:

- Pending Cell leadership requests, of either kind (Section 10). Both belong on the queue for the same reason: a request nobody can see is a request nobody acts on, and a pending one changes nothing until it is decided. A new Cell additionally holds up an account (Section 6), which a handover does only where the incoming leader does not already lead one
- People management
- Networks / pastoral assignments
- **The date the DCC calendar reaches** (Section 9). One line, factual: a schedule that stops advancing the horizon is otherwise invisible until a month's figures are already wrong, and this is what makes the command's failure something somebody sees
- DCC Attendance administration
- Cell Attendance administration
- Accounts — given, their activation email resent, a password reset sent to one in use, and disabled or re-enabled, from the person's page, where the section shows only to a holder of `accounts.manage` (decisions 0276, 0307 and 0393)
- Roles & Permissions
- Audit Logs
- System Settings

**It is the `Admin` item, with four tabs in this order: Home, Accounts, Settings, Audit Log** (ruling of 2026-11-02, decision 0419). *Home* lists what needs the administrator now across the whole church, each count opening its list: Cells to approve, No Leader Yet, accounts never activated and sign-ins paused, then CG Records Due and DCC Records Due, then counts of people, accounts and Cells. *Accounts* lists every account in first-name order, searched by name, username or email and filtered by *Active*, *Waiting for activation*, *Sign-ins paused*, *Second step not set up* or *Disabled*, each a chip with its count and one on at a time; a row's name opens the person's page, where the account is managed. There is no Security tab. *Settings* holds the church-wide settings (ruling of 2026-11-02, decision 0425): the verse every account sees under the welcome on `Record`, one verse and its reference, both empty for none, which any signed-in account reads; the attention threshold, changed from two to six months, three the usual, *Inactive N+ Months* carrying the number on every screen that names it; initial encoding, closed there once after a dialog saying it cannot be undone, and never reopened; the DCC calendar's reach and first Sunday, shown and never changed there; and the Encounter God Weekends, set there and nowhere else. *Audit Log* lists the whole log newest first, fifty a page (ruling of 2026-11-03, decision 0428): when, in Manila time; who did it, or *System*; what happened, in words, with its detail and reason; and what it was about, linked to that person or Cell. A search finds the entries whose subject is a person, or that a person made, by name or Member ID, and those whose subject is a Cell, by its Cell ID; an entry naming somebody only in its detail, such as the leaders a move went from and to, is found through its own subject. One of nine chips narrows it: *Everything*, *People*, *Moves*, *Cells*, *Attendance*, *Growth*, *Accounts*, *Settings* and *Lookups* (ruling of 2026-11-15, decision 0493). *Lookups* holds the church-wide searches and the duplicate checks that showed somebody outside the searcher's care (decision 0304), which record a reading rather than a change, and no other chip lists them; *Everything* is every other entry. Entries one account made with one action in one save, which share one instant, are shown as one row saying how many, which opens to list each, and so are church-wide searches one account made for the same words, compared trimmed and without regard to case, next to each other and each within ten minutes of the one before; each entry, every search included, is still stored and found on its own (decision 0303), and a run a page break splits shows as two rows. The DCC calendar's run of Sundays is shown the same way. A name search looks through at most 1,000 people and says so when more match, asking for more of the name or a Member ID, and its two-letter minimum is counted on the name as it is searched (ruling of 2026-11-03, decision 0429). It is the Admin's alone: it reads under `audit.view`, which is Whole Church only, and the account must hold the `ADMIN` role, because its entries keep birthdays, mobile numbers and search terms (decision 0430). Reading it is not itself logged. Home also carries the date the DCC calendar reaches (Section 9), one line under *The church* linking to Settings (decision 0425). The rest of the list above already has a home: roles and permissions are the ticks in a person's Account section (decisions 0323, 0352 and 0356), people, Networks and pastoral assignments are `People` and a person's page, and DCC and Cell Attendance administration are `Record`.

Senior Pastor and Admin are different responsibilities even when permissions overlap.

### Every control one size

**Each kind of control has one size and one look on every screen, for every account** (ruling of 2026-11-01, decision 0416, replacing decision 0329's tabs sized to their words; the look softened by the ruling of 2026-11-02, decision 0423):

- **The page is pale grey and what sits on it is a white card** with rounded corners, a light rule and a faint shadow: a tab's pane, a frame, a control bar, a table. Corners are 8px on a button or field and 12px on a card. Labels, buttons and sidebar items keep their words as written rather than in capitals, and a label is a pill, every label of one kind alike, so colour never tells one from another.

- **A tab** is 13rem from a small screen up (decision 0417), two equal tabs to a row on a phone, an odd last tab filling its row (decision 0420), the chosen one underlined in the accent rather than filled (decision 0423). A row holding one tab is not drawn (decision 0420): Growth with *SUYNL* alone shows its pane without one, while Record's one list for a recording account keeps its tab, which names the list (decision 0323). A list's tab takes a short name: *No Leader Yet*, *No CG Yet*, *Inactive 3+ Months*, *Time Clashes*, *Under 3 Members*.
- **On a phone the two bars are the application's own** (ruling of 2026-11-04, decision 0439): the top bar carries the DfC globe and *DREAMS* rather than the section's name, the page's own title saying where you are; the tab bar along the bottom is light, its items grey with 24px icons over 12px words, the current one an extra bold dark green word with its icon on a pale green pill (a light green word on a dark green pill in the dark theme), decision 0423's bar on the current item kept by the sidebar alone; and both keep clear of the phone's home line and, turned sideways, its corners. **The sidebar shows each item's icon too** (ruling of 2026-11-05, decision 0444): the tab bar's icon, 20px, before the item's words and in their colour, with no pill, the current row marked as before by its darker emerald and its bar. The account row under the person's name is drawn as decision 0445 sets out, above.
- **A choice inside a tab is a pill**: a grey rounded track, the chosen view a white pill with bold accent words, each segment 8rem, sharing the row equally on a phone, so a view never looks like another row of tabs. **The four lists under the Cells page's *Needs Attention* are wider** (ruling of 2026-11-09, decision 0461): from `md` they stand in one row, sharing it equally up to 46rem, each label on one line.
- **A stacked radio choice** is 11rem, wrapping where the column is narrow, and the full width on a phone. A roster's Present and Absent rows are unchanged.
- **A button** is at least 9rem wide, the full width on a phone, and named by its action in at most about three words in Title Case: *Cancel* to leave without changing anything, *Back* to go back a step, *Save* to save. A screen's main action is filled in the accent and the others are white with their words in the accent (decision 0423).
- **A table** has a light header row, bold grey headings in normal letters on the pale grey, and white body rows divided by a rule (decision 0423, replacing decision 0416's solid header and striped rows; the headings in normal letters rather than spaced capitals by the ruling of 2026-11-10, decision 0465). **No heading is cut off at any width the application is checked at**, and the Cells table's read *Cell*, *Leader*, *When*, *Members* and *Recorded* (decision 0465). *Recording Progress*'s tables alone have every other row shaded, show a grey dash, said as "None owed", for a figure where nobody owed, and show *Nothing owed* in grey and *N leaders still to record* in bold, the words still carrying the status (decision 0432). **Text columns come first and number columns last**, each number right-aligned with its heading, before any column holding only a button (decision 0425).
- **A search box** is one search bar: about thirty characters wide, the full width on a phone, a magnifying glass inside it, and its Search button joined to it, any other button apart.
- **A dialog** has a title bar with a close × at least 44px square, which stays at the top while its content scrolls, and keeps its buttons in a bar fixed at its bottom, so its main action is never below the fold (ruling of 2026-11-20, decision 0500). The × closes it as Escape does, and never takes the first focus, which goes to the control the dialog marks, else the first control below the title bar, else the title; the dialog keeps both bars' height clear when it scrolls a focused control into view (2.4.11). On a phone it is a sheet from the bottom edge that may reach the full height of the screen, its buttons in a column, each the full width; from `lg` it is centred and its buttons stand in a row. A *Cancel* beside a filled action is a white button like the others.
- **A list's filters** sit on one row under its search (ruling of 2026-11-01, decision 0417): a choice of one from a few, such as the Pending lists' *Network*, is the pill above, and a filter that is on or off, such as *Late only* or *Only my disciples*, is a rounded chip that keeps its name and shows a tick when on.

---

## 20. Reporting Semantics

### Time zone and period boundaries

All dates and reporting periods are computed in **Asia/Manila**, the church's local time zone. This is the single authority for every period boundary in the system, and determines:

- which calendar day a meeting or attendance record belongs to
- which Sunday a DCC event falls on (Section 9)
- which calendar week a Cell meeting belongs to (Section 13)
- which calendar month any period-based report covers (Sections 9, 12, 18)
- the moment a month closes for submission (Section 13)

Store timestamps in UTC. Convert to Asia/Manila whenever deriving a date, a week, or a month.

**The conversion runs the other way too, and it is fixed here rather than per endpoint.** A date-only field that has to become an instant — an effective date on any effective-dated relationship (Sections 4, 5, 10, 11) is the case that arises first — resolves to **00:00:00 on that day in Asia/Manila**. The day is the unit a person submitted, so the instant that represents it is the moment the day begins; anything else would place a record on a day nobody named. Both directions use the named zone, never a literal `+08:00`.

Never bucket a report directly by a raw UTC timestamp. A Cell meeting at 16:00 Saturday in Manila is 08:00 Saturday UTC and buckets correctly by accident, but a record written at 07:00 Monday in Manila is 23:00 Sunday UTC, and a report grouped in UTC places it in the wrong week and, at a month boundary, the wrong month. Historical reports would then disagree with what leaders actually recorded.

Asia/Manila observes no daylight saving time, so the offset is a constant +08:00. Do not hard-code `+8`. Use the named zone, so the system stays correct if that ever changes.

**A calendar week begins on Monday**, following ISO 8601, consistently with the date format used throughout. Sunday belongs to the week that began on the preceding Monday.

This is not a formatting preference. A Cell meeting belongs to the week its schedule placed it in, and `cell_meetings.week_starting` records which — so the week boundary decides which meetings fall in which week, and a rescheduled meeting's week is the week it was scheduled in, not the week it moved to. *An earlier version said Section 13 makes the week "the unit of a Cell's identity". It does not: the identity is the Cell and the scheduled date, because a week straddling a month boundary can hold two scheduled meetings. The week is what a meeting reports in, which is what this rule decides.* A Sunday-start convention is common locally and will be somebody's default, which is why the rule is fixed here rather than left to the calendar library.

### A period that has not begun is not reportable

**A report may not name a period that has not begun** (ruling of 2026-09-07). Where the
first instant of the period is later than now, the request is refused as
`VALIDATION_FAILED` naming the period field. The comparison is against the period's
**start**, so the current month reports and the next one does not.

Section 9 already refuses the write in the same words — "an event whose Manila day has not
begun takes no attendance record" — and a period that can hold no record is a period there
is nothing to report on.

The alternative is worse than a blank page rather than equivalent to one. The DCC calendar
runs thirteen months ahead (Section 9), so a future month carries a real `n` and a
populated coverage denominator: the report comes back complete, well-formed, and saying
that nobody in the church attended anything. Section 17's open-or-closed flag cannot
correct it, because that flag distinguishes a month still being recorded from one that has
shut, and says nothing about a month that has not started.

**The instant is read from the database**, as every other month boundary in this system is
(Section 24, decision 0160). A period's beginning is a month boundary, and the host clock is
not the authority for one.

**This is stated of a month, and a *yearly* report is settled separately** (ruling of
2026-09-08). Section 18 offers January through December for a selected year, so a yearly view
of the current year is a report whose period has begun and whose months may not all have
begun. *Stated as a possibility rather than a proportion: the proportion changes through the
year and is zero in December, and the question exists the moment any one month of the
selected year has not begun.*

**A yearly report returns the months of the selected year that have begun, and omits the
rest. The response names the months it covers.** Refusing the whole year was rejected: it
would make Section 18's view unavailable for eleven months of every twelve and available for
the twelfth, which is not what that section describes — and the rule above refuses a period
that has *not begun*, which a year in progress has. A third, not-yet-begun period state was
also rejected, because the paragraph above declined to invent one for a month and inventing it
one unit up would make that reasoning wrong about its own case.

**Naming the months covered is what keeps omission from becoming the failure this section
refuses.** The argument above is that a future month comes back "complete, well-formed, and
saying that nobody in the church attended anything"; a yearly report that silently returned
eleven months and a gap would reproduce exactly that one unit up, and a reader would see a
year that looks whole and is not. Section 17 already requires a report to say its period is
open, so this is that obligation over a longer period rather than a new mechanism.

**A year's classification is not the sum of its months' classifications**, and the yearly
slice owes its own reconciliation rather than inheriting the monthly one. Classification is a
lifetime count truncated at the end of the reporting month (Section 12), so the twelve monthly
reports cannot be added: somebody who was a VIP in March and a Regular by December belongs in
one bucket for the year, and summing would place them in two. **A year's classification is each
person's stage at the year's last day, and while the year is running, the stage so far**
(decision 0293). Naming December would state an answer the rule above forbids for a year in
progress, whose December is among the months that report omits. *The double-counting that summing produces is Principle 10's
rule against counting one person twice, reaching a unit this section's own wording — "across
multiple weeks or multiple Cells" — does not name, rather than anything peculiar to
classification.* The stage is settled above; what is named rather than settled is that `report_snapshots` below carries a `period`
documented as a reporting month and has no yearly one, so a stored yearly figure has nowhere
to go and cannot be composed from stored monthly ones either.

**My 12** (ruling of 2026-09-25, decision 0293) breaks a leader's Cell figure into one row per direct disciple at the period's end, each counting that disciple's placement subtree; then the leader's own Cell group, the people at meetings the leader led as responsible leader, across every Cell they led in the period; then the total. A whole-church reader's rows are the Network roots, each named by the pastor with their Network beside and in Network order. Each row is that leader's own figure, so a person at Cells in two branches is in both rows and once in the total, and the table takes off each count beyond a person’s first and adds those in the total who are in no row, so the rows reconcile to the total in plain sight. **DCC's My 12** (ruling of 2026-09-26, decision 0294) is the same table attributed by the person: each row counts the placement subtree the DCC report counts for that leader, and the leader's own row is the leader alone. A whole-church reader's rows name the pastor with their Network beside, because a Network's DCC figure is its membership (decision 0219) and can differ from its root's 12; choosing a Network shows that total and its root's 12 (decision 0491, which gave it the rows), the root and anybody under no root counted under the table.

### Which tree a report walks, and what attributes a figure to a scope

**Where a report resolves the pastoral tree, it resolves it as of the end of the period
being reported** (ruling of 2026-09-05). Section 18 requires historical reports to respect
historical pastoral assignments "where applicable"; Section 16 names the instant for
`Cell Leaders with 12+ Members` — "as of the end of the period being reported — which for
the current period means now" — and that instant governs wherever a report walks the tree
rather than that one metric. Section 17 already requires a report to say that the period is
open.

**The quoted gloss — "which for the current period means now" — does not come with it**
(ruling of 2026-09-07). Section 16 attaches it because Section 3 classes that metric as a
*current-state* one, and current state has no future: there is nothing at the end of an
unfinished month for a current-state figure to report, and Section 16's participation window
is itself rolling and ends at the report's date. Classification and monthly attendance are
period-based on Section 3's own terms, and a calendar month's end is a fixed instant whether
or not it has arrived. The instant crosses Section 3's line, as the aside below says this
ruling intends; the gloss belongs to the metric it was borrowed from and stays there.

**So an open period resolves at the same instant a closed one does.** This section said
otherwise, three lines above the sentence it contradicted, for as long as both stood.

**The instant is the last millisecond of the period's final day** (ruling of 2026-09-05),
**open or closed** (ruling of 2026-09-07), which is what `endOfManilaDay` already computes
for Section 13's closure boundary. Not the
next day's midnight: rows are in force over `[started_at, ended_at)`, so an assignment
beginning exactly at midnight belongs to the following day, and handing that instant back
would place a November edge in October's tree. A millisecond rather than a microsecond,
because that is the resolution a `timestamptz` and a JavaScript `Date` share. Reporting takes
the existing helper rather than deriving a second answer to a question Section 13 already
answered.

*Section 16 grounds its instant on that metric being a current-state one, and Section 3
puts current-state metrics on one side of a line and period-based classification and
monthly attendance on the other. Carrying the instant across that line is what this ruling
does, rather than something Section 16 already said.* Participation is measured over a
rolling window ending at the report's date rather than a calendar month (Section 16), so
"the end of the period" is that date for it.

Resolving against the **current** tree is refused because two guarantees stated elsewhere
depend on the historical one: Section 3's reproducibility, since a reassignment would
rewrite every closed month behind it, and the invalidation list below, whose backdating
clause says in terms that what a backdate changes is "which subtree a person belonged to
during those periods".

**Three different keys attribute a figure to a scope, one per domain plus coverage. They are
not interchangeable.** *An earlier version added "and the third is not a tree walk at all",
which the paragraph below it refutes: scoping a coverage denominator to a leader walks that
leader's subtree at the event or meeting date. The clause belonged to the Cell-bucket claim
in the second bullet and had been transplanted onto the headline.*

- **DCC unique people, classification and monthly-attendance buckets attribute by the
  person**, placed in the tree as of the period's end. Section 16's `Total People` — "distinct people
  in the pastoral subtree" — gives the shape of the key rather than this figure: it is a
  current-state inventory metric (Section 3), while a DCC monthly figure counts the people
  who attended in the period. *Cited as stating the figure "directly" for one commit, which
  over-claimed in the same way as the Section 9 citation it replaced.*
- **Cell unique people and classification attribute by the meeting's responsible leader**,
  frozen as of the meeting date. Section 13 states it and names this section: "Sections 12
  and 20 count a meeting under the leader it names." Section 12 states the same rule from
  the other side — a Cell report "is not resolved through the pastoral leader of each
  individual member, who may differ". Cell **monthly-attendance buckets** exist at Cell
  scope only (Section 12), so no tree walk arises for them at all.
- **Coverage attributes by the obligation rather than by the record**, because coverage
  exists to surface the records that are *missing* and a missing record has no responsible
  leader frozen on it. For DCC the denominator is the responsible leaders as of the event
  date, and the numerator is those holding a record (Section 9). For Cells the denominator
  is the Cell's scheduled meetings that are owed (a date it had no member is not, Section 12,
  decision 0409), each appearing for the leader who led the Cell on the
  scheduled date (Sections 13 and 15), and the numerator is those with a record — a meeting
  has no row until it is reported. *Both halves are now stated for both domains: an earlier
  version gave DCC its numerator and left the Cell one to be inferred.*

It follows that a monthly report resolves the tree at **more than one instant**: the
period's end for the person key, the same for the responsible-leader key, and each
event or meeting date for coverage. That is not an exception to the rule above but the scope
of it — the rule governs where a report places a *person*, and coverage places an
*obligation*. *This sentence named two of the three keys and omitted the middle one from the
day it was written, which is what made the ruling below necessary.*

**The responsible-leader key is placed by the placement graph below, over the period being
reported** (ruling of 2026-09-08) — the same graph, with the same fallbacks, that the person
key uses. The bullet above fixes *which* leader a Cell figure is attributed through, frozen as
of the meeting date; **placing** that leader in a subtree is a second question, and this is its
answer. Both fallbacks below are therefore stated about *a person being placed* rather than
about the person key, which is what makes this sentence true of the text.

**Coverage is not settled by that generalisation, and is deliberately left where it stands.**
Widening the fallbacks to *a person being placed* was done so they reach the responsible-leader
key; coverage places its own party at its own instant, and **both domains are named here rather
than one** — for DCC the responsible leaders **as of the event date**, and for Cells the leader
who led the Cell **on the scheduled date**, both as the coverage bullet above states them. This
ruling touches neither instant, nor those fallbacks' application to either. *Naming DCC alone
was the first version of this paragraph, which is the very shape the coverage bullet above
already carries a correction for.* Stated because the generalised wording would otherwise read onto coverage's
placement by its own terms, and the coverage slice is the next thing built: what it must not do
is derive a **third** answer from a key whose placement had none.

Placement once per period is what the rest of this section already assumes: the departed-leader
fallback reaches back before the period, and the additivity claim is stated over a period rather
than at an instant. *The alternative with the strongest symmetry — resolving at each meeting's
date, as coverage does — was rejected because it would place a leader at instants before their
own assignment began, and supplies no fallback for that. A Cell that changes hands mid-period is
**not** what separates the two answers: it splits its meetings between two leaders under either
reading, because the responsible leader is frozen per meeting (Section 13, decision 0163).
**No characterisation of what does separate the two readings is stated here.** Three have been
written and each was refuted: a Cell changing hands; a mid-period reassignment of the
responsible leader "and nothing else"; and, weaker, that the readings diverge wherever that
leader's own placement moves within the period — which is neither sufficient (a leader
reassigned mid-period whose meetings all fall after the move is placed identically by both) nor
necessary (a leader whose last assignment ended before the period, **and whom the departed tier
places**, separates them while her placement never moves within it — the qualifier matters,
because a departed leader the tier does *not* place is dropped under both readings and
separates nothing). The rule above does not rest on such a characterisation, and
one is not needed to apply it.*

A Network root shows the keys are genuinely different rather than three names for one:
Section 9 excludes roots from coverage denominators and keeps them in every unique-people
total.

**Where a person being placed holds no open assignment at the period's end, they are placed by the last open assignment they held at any instant within the period** (ruling of 2026-09-05). Section 5 makes zero open assignments legitimate for an archived Person, one encoded but not yet assigned, and an administrator, while Section 3 forbids filtering a period-based report by current lifecycle state — so without this such a person's real recorded attendance would sit in the Whole Church total and in no leader's, and Section 16's drill-down and Section 17's chain would lose people between two levels. The fallback keeps them in exactly one subtree, so both identities below still sum, and every level of a drill-down adds up to the level above **except for the residuals named below and the further omitted class recorded with them**. It is reproducible because assignment history is never deleted (Section 5). **The fallback applies up the chain**: where the leader it lands on is themselves unassigned at the period's end, theirs resolves the same way — which is what makes the additivity claim hold, rather than hold one level at a time. **It is resolved with cycle detection, as Section 5 requires of any walk of the pastoral tree**, and that is not a formality here: the graph it walks is *last open assignment held at any instant within the period*, which collapses rows from different instants into one edge set, and Section 5 invariant 2 constrains the **active** tree at write time rather than that collapsed map. Two people can each end a period unassigned having each been under the other earlier in it, from writes that were legal when made. A detected cycle is a data-integrity defect and the figure refuses rather than silently truncating the chain. **That detection is over the whole graph rather than over what a walk reached**, because a cycle in this map is a *closed component*: no member is the child of a non-member, so a walk seeded at a leader above never enters it, and scoping detection to the walk returns a figure that is silently short.

**Where any person holds more than one edge in that graph, every figure computed from it refuses, on the same terms as a cycle** (ruling of 2026-09-05). The closed-component argument above holds only while each person has one out-edge, and **two `pastoral_assignments` rows in force at the period's end** break it two ways: a cycle member with a second, grounded edge grounds the whole cycle and is not detected, and a person reached by two paths is returned twice, which Principle 10 forbids of any total of people. Detection is therefore a property of the edge set rather than of a walk, exactly as it is for a cycle. **Refusing only the walk that sees a duplicate was tried and is wrong**, and the case is recorded because it looks proportionate: where one person sits under two sibling leaders, each sibling's walk holds them once and neither refuses, while every total above holds them twice — so the narrow rule publishes two figures that look correct and cannot both be, breaking Section 25's eleventh rule — never count duplicate people twice when aggregating multiple Cells or branches — across the aggregation a drill-down performs. A duplicate is invisible from below and corrupting from above, where a cycle is the reverse; neither is contained by the walk that meets it. **Choosing between the two rows is refused rather than automated**, because it decides which of two leaders the person belongs to for that period, permanently, and nothing here decides that. **An overlap that opens and closes inside the period is not reached by this rule**, and that is stated rather than implied: the fallback selects one row per person, so such an overlap yields one edge, the graph stays functional and nothing refuses — while the row it selects is the later-*starting* one, which may not be the one the person was actually under for most of the period. What a report owes that case is recorded as open in `CLAUDE.md`. Whether two rows may overlap at all is a Section 5 question recorded as open there too, with a database constraint as its remedy — and both of these stop being reachable when that constraint exists.

**Where the chain reaches a leader who held no assignment within the period, it continues from that leader's last assignment, whenever it was** (ruling of 2026-09-05). Two rules rather than one: the fallback for the person *being placed* stays inside the period, as above; what extends past it is the resolution of a *leader who has already left*. Without it, somebody holding an open assignment under a leader archived before the period began sits in no subtree at all — and none of the residuals below covers them, since they held an assignment throughout — so the additivity claim above is false with nothing detecting it. The data holds the answer, and the chain is reproducible because assignment history is never deleted (Section 5).

**A person whose pastoral leader holds no open pastoral assignment appears on an attention list**, shown to the upline who can act, and since decision 0356 read-only to an upline who cannot, on Section 15's terms — filtered, never ranked. *This read "whose pastoral leader is **archived**" until 2026-09-10. Archival was then the commonest cause, and since decision 0397 is none, an archive being refused while the person pastors anyone; it was never the rule: the reconstruction above fires on a leader holding no assignment, which Section 5 gives three legitimate causes of, so the narrower wording surfaced one and hid two. Section 5 carries the list, its one exclusion, and the route.* **Who can actually see it is narrower than "the upline who can act" and is recorded as open**: the break that puts somebody on this list also removes them from every ancestor's subtree walk, so a subtree-scoped actor whose only path to the person runs **through the departed leader** is answered an empty list — which is every actor above the break, and so is exactly the upline this sentence names. It is not everybody: `subtreeOf` seeds at the actor, so the departed leader and the person themselves both see the row, and a `NETWORK` grant sees the rows of **its own Network**, because it enumerates by Network membership rather than by walking the tree — so a gap in the other Network stays invisible to it. The graph that would reach an upline is the placement graph above, which the ruling of 2026-09-06 forbids from authorizing anything. Required rather than advisable: a report that quietly reconstructs the chain removes the pressure to reassign anybody, so the transient state it accommodates would stop being transient.

Where a person held no open assignment at **any** instant of the period, and none before it either, they appear in **no leader's** figures — in the Whole Church total, and in their Network's (below), and in no subtree. No leader discipled them in that period, and attributing them to one would invent a pastoral relationship the tree never held. *This said "in the Whole Church total alone" until 2026-09-07, which was true while Whole Church and a leader were the only two scopes and became false the moment `NETWORK` arrived — a Network is a membership, and such a person holds one.*

**There is a second residual, and it is about a different party** (ruling of 2026-09-08). The sentence above concerns the person being *counted*. Because the responsible-leader key is placed by the same graph, a **responsible leader** in that state takes the attendees of their meetings out of every subtree **above** them, while the Whole Church total keeps them — their own `LEADER`-scoped figure still contains them, because the walk seeds at the leader named and they are in their own subtree at depth zero — the attendees may each be perfectly placeable, and what is unplaceable is the leader their meetings are attributed through. It is stated because the paragraph above reads as exhaustive and covers one of the two, which is the shape the ruling of 2026-09-05 was written to close and which reappeared the moment a second key acquired a placement rule.

**Neither residual is exhaustive, and a further class they omit is recorded as open in `CLAUDE.md`** — a responsible leader who held an assignment **before** the period, none within it, and **whom no edge of the placement graph names as leader**, whom the graph therefore drops from every subtree above while the Whole Church total keeps them. She falls outside the two residuals above because she held an assignment before the period. *The condition is stated as the graph's own rather than in English, after three paraphrases each failed differently. "Leads nobody" missed that the departed-leader fallback is **recursive**, admitting a leader who leads somebody already placed and then a leader who leads one of those. "None of whose disciples is itself placed" fails in both directions: a leader whose former disciple has since moved to another leader is dropped while that disciple is placed, and a leader whose disciple's own disciple holds an open row is placed while nobody sits under her within the period. The fallback admits exactly a leader some edge names as leader, so the class is that condition's complement and is best written as such.* *Stated as "a further class" rather than "the class": the definite article would be an exhaustiveness claim, which this section has already made twice.* *The marker is here because the paragraph above failed in exactly this way — a residual stated as though it were the whole of the gap — and because a reader building the coverage slice reads this section rather than the open list.*

**A `NETWORK` scope is the exception to all of this, because a Network is not a subtree** (ruling of 2026-09-07). For a figure attributed by the person, its population is the Network's **membership** — everyone whose `network_assignments` row names it at the instant the period resolves at — and never the walk from its root. Section 4 requires the relationship to be stored "rather than deriving it on every query", and deriving it from the pastoral tree is what the other reading does; Section 4 effective-dates it for this exact reason, saying that "every Network-scoped report for a closed period depends on that answer".

**The counted-person residual — the first of the two above, not the second — is what makes the two readings differ, and it is why this one is right.** *Named rather than left positional: it read "the residual above" while there was one, and the second residual was inserted between it and this sentence without moving it.* Somebody no leader discipled in the period still holds a Network row, because every encoded Person does from their encoding date. So a Network's membership contains them and no leader's subtree does, and the residual therefore appears between **Network and Leader** rather than between Whole Church and Network — which is what the sentence above now says, and did not before this ruling amended it. Under the other reading it would sit outside both Networks as well, and Section 17's Whole Church → Network → Leader drill-down would stop adding up a level higher.

**Men's + Women's equals the Whole Church total wherever every person in it holds exactly one Network row at the instant, and nothing yet enforces that.** `network_assignments_one_open` constrains only *open* rows, so two rows overlapping historically would count one person in both Networks, and closing a person's only open row without a replacement would drop them from both while Whole Church keeps them. Neither is reachable through any write path today — Section 4's change is a close-and-open pair sharing one instant — and both are recorded as open in `CLAUDE.md`, with a database constraint as the remedy. Until it exists this identity is a property of the data rather than of the schema, which is stated here rather than left for a reader to infer from its holding. It is claimed for a figure attributed by the person, and not for a Cell figure (below).

This narrows *which people* the person key runs over. It adds no fourth attribution key: a Network-scoped DCC figure is still attributed by the person, and a Cell figure still by the meeting's responsible leader, a `NETWORK`-scoped one included (below).

**For coverage it narrows the party coverage attributes by, and at coverage's own instant** (ruling of 2026-09-09). A `NETWORK`-scoped DCC coverage denominator is the leaders holding a pastoral edge at the event date whose `network_assignments` row names that Network **at that same instant**, and the numerator is those of them carrying a record. The narrowing is applied per event, because everything else about an obligation is resolved at the event — who was a responsible leader, and which subtree they sat in — and resolving the Network at the period's end instead would attribute a Sunday's obligation to whichever Network the leader finished the month in. Section 4 effective-dates membership so that "every Network-scoped report for a closed period depends on that answer", which is the same argument one key over. *This is stated because the paragraph above enumerates the person key and the responsible-leader key and omits coverage — the identical omission that made the ruling of 2026-09-08 necessary, one paragraph down. What a `NETWORK`-scoped Cell figure narrows is the next paragraph's.* This claims no Men's + Women's identity for coverage; the one claimed above is for the unique-people total and rests on a property nothing enforces, which a coverage figure partitioned this way would inherit rather than replace.

**A `NETWORK`-scoped Cell figure counts by the Cell's Network** (owner ruling of 2026-11-11, decision 0469). A meeting belongs to the Network of its responsible leader, read from that leader's `network_assignments` at the meeting's date, and the figure runs over that Network's meetings: its unique people are the people recorded at them, and its coverage line those meetings, a scheduled meeting with no record belonging to the leader of the Cell on that date. Each person's classification is computed as at any other scope. **So in the month somebody's sex is corrected, Men's + Women's unique people can exceed the Whole Church total by that person**, who attended in both Networks. That is expected and is not a reconciliation failure; within each scope the classification buckets still sum to that scope's unique people.

**A Network's # of Cell Groups and # of Cell Leaders count the Cells whose leader is in that Network, and its # of People the people in it** (owner ruling of 2026-11-11, decision 0469), each at the instant the church-wide figure takes (Section 19) and read from `network_assignments` at that instant. A Network's twelve-month graph is those figures month by month.

### Unique people

When a report says `Total People`, it means distinct people in the relevant scope and period.

Never inflate totals by summing the same person across multiple weeks or multiple Cells.

### Classification vs monthly attendance

These answer different questions:

Classification:

> Where is this person in their DCC or Cell attendance journey?

Monthly Attendance:

> How many applicable meetings/services did this person attend during this month?

Keep them separate in UI and data logic.

### Closed periods are stable

A month closes when its last week closes, Asia/Manila (Section 13, decision 0335). By then every week of it has closed, so no leader may add or correct a record, and only Admin may amend, with a reason and an audit entry.

A closed month's figures are therefore stable, and its reports **are** computed once and stored rather than recalculated on every request. Only the open month requires live computation. At the scale this church actually runs (Section 2), this is a requirement rather than an optimisation.

This matters at whole-church scope. A Network Summary for a single month aggregates a recursive walk of the pastoral tree against every DCC event and every Cell meeting in that month, deduplicated by person and bucketed twice, and each drill-down repeats it at a narrower scope. Recomputing years of closed history on every page view is avoidable work that the submission window has already made unnecessary.

Stored figures are invalidated and recomputed whenever the records they derive from change. Attendance amendment is not the only such change:

- **An Admin amends attendance in a closed month** (Sections 9 and 13). Invalidates that month and every later one.
- **A Person Merge** (Section 3). Invalidates **every** period, not one month. Identity resolution applies to all periods, and a merge deliberately lowers the unique-people total for periods already reported.
- **A backdated effective date** on any effective-dated relationship (Section 5). Invalidates every period the effective date reaches back into, because it changes which subtree a person belonged to during those periods.

Prefer not to enumerate these in code at all. Key each stored figure to a version of the source records it derives from, and treat any change to those records as invalidating.

**That sentence is an obligation on the snapshot, not on the write paths above, and the ruling of 2026-09-01 settled it that way.** The closed-month amendment therefore invalidates nothing itself and needs no code for the clause Sections 9 and 13 state — the amendment was built in Stage 4, before `report_snapshots` existed, and satisfies that clause permanently rather than vacuously because there is nothing for a write path to do. What this requires instead is that a snapshot built here derives its key from its source records. A snapshot that enumerated its invalidators would have to be found and edited every time a new write path touched attendance, which is the failure the sentence above exists to prevent.

```text
report_snapshots
- id
- report_kind
- scope_type              CELL | LEADER | NETWORK | WHOLE_CHURCH
- scope_id                nullable for Whole Church
- period                  the reporting month
- source_version          see below
- payload
- computed_at

report_month_versions
- month                   Asia/Manila
- version
```

**What is stored is `GET /api/v1/reports/dcc/monthly` and `GET /api/v1/reports/cells/monthly` for a closed month, and nothing else** (ruling of 2026-10-06, decision 0320) — not their by-leader lists. A report on an open month is computed every time. Another report kind is stored only by a ruling that names what it reads as it stands now, such as the names some reports carry.

`source_version` is the stored month's version in `report_month_versions`, read with the figures. **A change moves the version of its month and of every later stored month**, because a DCC stage counts attendance up to the month's end (Section 12), so a change in March is a change to April's classification. The month is an Asia/Manila month, read from the change: an attendance record, a Cell meeting or its change, the month it reports in; a DCC event, its Sunday's month; an effective-dated row, the month of the earliest instant the write moves, old value or new; a count of attendance before the system, the month its effective week begins in (decision 0521), which is open when it is saved. **A Person Merge moves every month** (Section 3).

**What is guaranteed, and what has to fail if it stops being true** (decision 0320):

- **A stored month is never served once a committed change has moved it**, including a change in flight while the month was being computed or stored.
- **A write into the open month never waits on this.**
- The versions are moved in the database, by one migration, and never by the routes that write, which keeps the obligation on the stored figure as the paragraph above requires. How the migration does it is the migration's, reviewed there against the tests below rather than described here.

The tests: every table is either moved by the migration or listed as one the stored reports do not read, with its reason, and a table in neither list fails; changing each moved table makes the stored month recompute; a change and a report run at once on two connections never leave a stale month served, including a write that began while its month was open and committed after the month closed; and a write into the open month does not wait on stored months.

A snapshot whose `source_version` no longer matches is recomputed rather than served. A stale stored figure fails silently — it returns a number that looks right — which is why the table list is checked rather than trusted.

The calendar is on the list of tables the migration moves because N comes from it (Section 9), so a Sunday added or removed moves every monthly-attendance bucket in that month without touching a single attendance row. It was added on 2026-08-31, and it is an instance of the warning immediately above: the list did not name it, and the figure it would have served looked right.

Stored figures are a cache, never a source. They are always derivable from the underlying records (Section 18), and a stored figure that cannot be reproduced from source data is a defect.

### Reconciliation

Both views of a domain cover the same population, and both must sum to it.

**A report is computed inside one transaction, opened `READ ONLY` and at `REPEATABLE READ`** (ruling of 2026-09-05), and that is what makes the sentence above a property of the read rather than an accident of timing. Section 24 runs the application at `READ COMMITTED`, where every statement takes its own snapshot even inside one transaction, so two figures read separately can cover two populations and the identity fails with nothing raised. The first DCC report held the identity by taking every figure in **one statement**, which is sound at any isolation level and does not reach across modules: Section 2 requires the owning module to compute, so a leader-scoped report reads the tree from `hierarchy` and the figures from `attendance`, and coverage adds a third. Each module's own read stays one statement; the transaction is what carries the identity **between** them, and `REPEATABLE READ` is the half of it that does the work.

**This is a per-transaction override and never a change to `default_transaction_isolation`.** Section 24 records four mechanisms that depend on `READ COMMITTED` — the Section 5 person lock, the Section 7 grant-limit triggers, the Section 6 bootstrap, and the Section 3 last-name lock on an add — each of which locks and *then* decides, and each of which would decide on a pre-lock snapshot if the default moved. A reporting transaction takes **no row or advisory lock** — the kind all four of those use — writes nothing, and authorizes nothing, so the two levels coexist. Nothing about the default changes. Section 24 states both of those clauses exactly, including what would falsify the second; this sentence defers to it rather than restating it, because the same claim written twice is the shape that leaves one copy uncorrected.

A stored figure for a closed month is computed once (below), so this governs the open month and any recomputation.

For DCC, the population is the unique people who attended at least once in the scope and period (Section 9):

```text
VIP + 2nd + 3rd + 4th + Regular              = Total Unique People
Once + Twice + Thrice + ... + Completed      = Total Unique People
```

For Cells, the population is the unique people who attended a Cell in the scope and period (Section 12):

```text
VIP + 2nd + 3rd + 4th + Regular              = Total Unique People
Once + Twice + Thrice + ... + Completed      = Total Unique People
```

Both domains report on attendees, so both reconcile the same way. Cell monthly-attendance buckets exist at Cell scope only, so the second identity is checked per Cell; classification reconciles at every scope, because it carries no denominator (Section 12).

A Cell's members who did not attend are shown in the roster view (Section 12), which is an operational list rather than a statistical report and reconciles with nothing. Attempts to make one report do both jobs failed twice, in both cases by breaking one of the two identities above.

If reconciliation fails, treat it as a data and reporting integrity issue.

---

## 21. Audit Logging

*Who opened or looked up a person's record is kept in a log of its own rather than here, since it is removed after a year and this log never is (Section 8, decision 0414).*

Audit important actions, including:

- Person creation/update
- Pastoral leader transfer
- Network change
- Sex correction, and any Network change it causes
- Backdated effective date on any historical relationship, with reason
- A count of attendance before the system set or changed, with the old and new counts and the reason (Section 9, decision 0521)
- Cell leadership assignment left with account provisioning pending
- Account creation/activation/disablement
- Correcting an account's email address before activation
- An account's email address changed by its holder, or replaced by an administrator so the account starts over, with the old and the new (decision 0415)
- A password reset sent to an account in use by an administrator (decision 0393)
- A username set or changed, with the old and the new (decision 0337)
- A password changed by its holder while signed in (decision 0351)
- Second sign-in step set up or reset, and a recovery code used
- Sign-in for an account's address or username paused after ten wrong passwords, as a system action (Section 6, decision 0413)
- Sign-in for an account's address paused by wrong current passwords on My Account, with the signed-in account as actor (Section 6, decision 0448)
- An account's second sign-in step paused after ten wrong codes, as a system action (Section 6, decision 0441)
- Role/permission changes
- Attendance submission on behalf
- Attendance corrections
  - **A correction made for somebody else is one entry that says so**, rather than one of each. The action performed is a correction; whether it was somebody else's record to correct is an attribute of it, carried on the entry with the responsible leader. Two entries would double-count one act, and writing only the correction — which an earlier version did — loses every amendment an upline made to a downline's records from the list that exists to find them
  - **A leader recording their own checklist writes no entry at all.** The list above names these actions and names no ordinary first submission, which reads as an omission until the append-only shape is taken into account: an attendance record *is* an entry, carrying its actor, its timestamp and its own history (Sections 9 and 13). An entry per line would double every submission for no fact nobody already has. "On behalf" is measured against the responsible leader rather than against the checklist: a covering upline is on their own checklist and is still recording somebody else's obligation (Section 9)
  - **The target is the Person for DCC and the Cell for a Cell meeting** (ruling of 2026-09-03). Section 7 resolves an entry's scope through its target, so the target has to be something the reader's scope can reach. A **DCC event** "resolves through nothing", which is why those two entries name the Person instead — an entry against the event would be readable by nobody. A **Cell meeting** resolves through the Cell's leader, so an entry against the Cell is readable by a scope that reaches the Cell, and it names the Cell for the reason the Cell leadership entries do (2026-08-31). *Readable by a scope that reaches the Cell, rather than "exactly where the meeting is": Section 7 resolves a **Cell** through its leader as of the period viewed and a **meeting** per record, so on a closed Cell the two name different people, and once the submission window shuts the meeting resolves through nobody while the entry stays readable by the last leader. That gap is the closed-Cell fallback question `CLAUDE.md` records as open, and this ruling neither settles nor depends on it.*
  - *This said "Both target the Person" and gave the DCC reason as the general one, which held while the only two attendance actions were DCC's. The Cell pair diverged from it the day it was written and the divergence lived in a code comment for three days, which is a rule the specification does not state — what `CLAUDE.md` calls unfinished work. Nothing in the code moved; what moved is where the rule is written down.*
- Cell leadership request submitted, with the kind, and the members a new-Cell request names (decision 0353)
- Cell leadership request approved, with the kind
- Cell leadership request declined, with the kind and the reason
- Cell leadership opened, ended, or changed, carrying the outgoing and the incoming leader where each exists — a reader asking who led a Cell before a handover must find it here, which is the same requirement Section 5 makes of a pastoral transfer
- Cell created directly by Admin, or by a Network Admin for their own Network (decision 0492), during initial encoding
- Initial encoding closed
- Cell created
- Cell category change
- Cell schedule change, day or time, with effective date
- Cell meeting rescheduled
- Cell meeting declared Not Held, with reason
- Attendance amended after its week closed, with reason, in either domain. **It is written whoever the actor is**, unlike the on-behalf pair: an Admin amending their own Cell's meeting has still reached past a closed window. Without it an amendment that *records* a meeting nobody had reported would leave the month rewritten with nothing in the log, because a first submission writes no entry of its own. It is owed by an amending **correction** as much as by an amending first submission — a closed month usually already holds records, so the correction is the ordinary case rather than the exotic one
  - **Its granularity follows the domain's unit, and the two differ.** A Cell amendment is one entry targeting the Cell, which the bullet above already settles for every Cell attendance entry. A DCC amendment is one entry **per person written**, each targeting that person: a submission may name people belonging to many different leaders, and a single entry resolves through one target and would be invisible to every other leader whose people's figures moved. Section 14 makes the meeting the unit in one domain and the person in the other, and this follows the same seam. *A first implementation wrote one DCC entry targeting the amender's own Person, which put it in the amender's upline scope and out of reach of exactly the leaders it concerns.*
  - **Per person *written*, not per person named.** A line whose value already equals the stored one writes nothing and is not an amendment (Section 9), and this list asks for one entry per action performed — so an unchanged line earns no entry, and a resubmitted identical body earns none at all. The same holds of a Cell correction that corrects nothing. *Both wrote one anyway until 2026-09-04, so resubmitting told every named person's leader that a frozen figure had moved, once per resubmission.*
- Cell meeting facilitator recorded
- Cell membership added, moved, or ended
- Cell closed, with reason and the decision taken about its members
- DCC event removed from the calendar, with reason
- Person archive
- Person restore
- Person merge
- Account access decision at archive (Disable or Keep)
- Account reactivation
- Church-wide people search, with the term as searched and how many people it returned, targeting the searching account (Section 8)
- Duplicate check that shows a Person outside the searcher's scope, with the names typed and the Persons shown, targeting the searching account (Section 3)
- System setting changed, with previous and new values
- Encounter season recorded, or its dates changed, with previous and new values (Section 28)
- SUYNL lesson confirmed, and a confirmation corrected with its reason; school graduation confirmed, and a confirmation corrected with its reason — each naming the Person the record is about (Section 28), and each carrying the confirming leader beside the actor where it was filed for a downline leader, on the terms the entry below states
- Conquest goal confirmed, and a confirmation corrected with its reason, each naming the Person the goal is about (Section 27). **A confirmation filed for a downline leader is one entry that says so**, carrying the confirming leader as well as the actor — the same treatment this list gives an attendance correction made for somebody else, and for the same reason: two entries would double-count one act, and recording only the confirmation loses every one an upline filed from the list that exists to find them

```text
audit_log
- id
- actor_id            nullable only for a system action
- action              an identifier from the list above
- target_type
- target_id           required; text, because not every target is keyed by a UUID
- before              nullable
- after               nullable
- reason              nullable, required where the action demands one
- batch_id            nullable, groups the records of one bulk import
- occurred_at
```

Record actor, target, action, timestamp, and relevant before/after values.

**`action` is `<noun>.<past-tense verb>`**, lower snake case on both halves: `person.created`, `network.changed`, `pastoral_assignment.transferred`, `effective_date.backdated`, `setting.changed`. The noun is the thing the action happened to, which is usually the table or the relationship rather than the module performing it. The list above stays open — it opens with "including" — so this is a naming convention rather than an enumeration, and it is written down because without it `pastoral_assignment.transferred` and `pastoral.transfer` are equally defensible and a log that mixes them cannot be queried.

**One operation writes one entry per action it performed, not one entry per request.** The list above names several actions that occur together: a sex correction is a sex correction *and* the Network change it causes *and*, where one is forced, a pastoral leader transfer *and*, where the date was set in the past, a backdated effective date. Each is separately listed, so each is separately recorded, in the same transaction as the write. They are related by carrying the same actor, the same target and the same `occurred_at`; `batch_id` is not used for this, because it means one bulk import (Section 2) and overloading it would make an import indistinguishable from a compound correction.

The alternative — one entry describing everything — was rejected because the entries answer different questions and are read by different searches. Section 5 requires every reassignment to be logged as a pastoral leader transfer with its previous and new leader; a reader looking for transfers must find that one whether it arose from a reassignment or from a correction.

`target_id` is text rather than a UUID, and is required. Almost every target above is identified by a UUID, but not all: a setting is keyed by its `key` (Section 7), and a setting change is on the list. It carries no foreign key, because this log is append-only and an entry outlives the row it describes — a constraint that could refuse or cascade would make the trail depend on the survival of what it exists to remember.

**All three Cell leadership actions name the Cell as their target.** `cell_leadership.opened`, `cell_leadership.ended` and `cell_leadership.changed` each carry `target_type` of the Cell and the Cell's UUID as `target_id`; the outgoing and the incoming leader are carried in `before` and `after`, as the list above already requires.

The reason is Section 7 rather than symmetry. Scope resolves an audit entry through its target, and Section 7 already names how a leadership resolves — through the Cell — so a Cell target is read by the rule written for the thing the entry is about, and a person target is read by a different one. The reader-question this list states is Cell-shaped too: somebody asking who led a Cell before a handover starts from the Cell.

This settles a divergence rather than describing one: `opened` named the person and the other two named the Cell, and nothing had decided that they should differ. Three entries about one thing are now read by one rule, which is the whole of what this fixes.

**What the divergence would have cost is deliberately not stated.** Section 7 resolves a Cell through "the Cell's leader as of the period being viewed", and settles what that phrase means: the period a request under a **viewing** capability is asking about, everything else being acted on now. *It said "the period a read is asking about" until 2026-09-02, when Section 7 stopped defining the split by HTTP method; `audit.view` is one of the three capabilities Section 7 now names, so the phrase reaches this log by capability rather than by method.* What it does not settle is what period a read of *this log* asks about — one entry is an instant, and a filtered range is a range — and the answers put the divergence between a Cell target and a person target in different places. Only a read serving a grant narrower than Whole Church could reach it, and what is written is the same either way. Since decision 0430 `audit.view` is Whole Church only and the log the Admin's, so no read of it can, and the owner retired the question on 2026-11-03 (decision 0430).

*Two drafts of this paragraph asserted a mechanism instead, and a third called the phrase's meaning for an audit entry undecided without engaging the place Section 7 defines it — under An effective date does not move the scope decision.*

Section 16's New Cell Leaders is not affected and never was: it counts from `cell_leaderships`, and this log is never a source for as-of state.

**A fourth action carries this noun and is deliberately outside the rule.** `cell_leadership.account_pending` records "Cell leadership assignment left with account provisioning pending", which is a fact about somebody's Account (Section 6) rather than about who leads a Cell, and it names the Person whose account it is. Named here rather than left to inference, because "all three" over a noun with four actions reads as an omission.

The audit log is append-only. Nothing updates or deletes a row, and it is never a source for as-of state — a report answering "who was `CURRENT` in March" reads the effective-dated table, not this (Section 3).

Audit logs should preserve facts without judgmental labels.

---

## 22. API Guidance

Recommended REST areas:

```text
/api/v1/auth
/api/v1/accounts
/api/v1/people
/api/v1/networks
/api/v1/leaders
/api/v1/cells
/api/v1/dcc
/api/v1/reports
/api/v1/search
/api/v1/conquest                          Section 27
/api/v1/suynl                             Section 28
/api/v1/training                          Section 28
/api/v1/encounter-seasons                 Section 28 (decision 0296)
/api/v1/equipping                         Section 29 (decision 0499)
/api/v1/settings                          Section 7 (decision 0425)
```

Examples:

```text
POST /api/v1/auth/login                  email or username, and the password (decision 0337)
POST /api/v1/auth/forgot-password
POST /api/v1/auth/reset-password
POST /api/v1/auth/activate               sets the first password, and a username (Section 6)
POST /api/v1/auth/activate/username-suggestion  the suggested username for an activation token (decision 0337)
GET  /api/v1/auth/username-suggestion    the caller's suggested username (decision 0337)
POST /api/v1/auth/username               sets or changes the caller's own username (decision 0337)
POST /api/v1/auth/password               changes the caller's own password (decision 0351)
POST /api/v1/auth/email                  asks to change the caller's own email; a link goes to the new address (decision 0415)
POST /api/v1/auth/email/confirm          confirms it from that link (decision 0415)
GET  /api/v1/auth/me

GET  /api/v1/accounts/for-person/{person_id}   whether a Person has an account, its status, roles, email and username; `accounts.manage` (decisions 0276 and 0337)
GET  /api/v1/accounts                         every account, first-name order, `q` and one `filter`; `accounts.manage` at Whole Church (decision 0419), or a Network Admin, who reads the Leader accounts of their own Network (decision 0469)
GET  /api/v1/accounts/counts                  how many accounts each filter of the list above holds; `accounts.manage` at Whole Church (decision 0419), or a Network Admin, over the same accounts (decision 0469)
GET  /api/v1/audit-log                        the whole audit log, newest first, `q` and one `kind`, `truncated` when a name matched more people than are searched; `audit.view` at Whole Church and the `ADMIN` role (decisions 0428 to 0430)
POST /api/v1/accounts                    provisioning, `accounts.manage`
POST /api/v1/accounts/network-admin      creates a Person and a `NETWORK_ADMIN` account together; `accounts.manage` at Whole Church (decision 0469)
POST /api/v1/accounts/{id}/activation-email   re-send (Section 6)
POST /api/v1/accounts/{id}/password-reset-email   a reset link to an account in use, at its own address; `accounts.manage` (decision 0393)
POST /api/v1/accounts/{id}/email         corrects a pending account's address, or with `restart` starts an account in use over at a new one; `accounts.manage` (decisions 0300 and 0415)
POST /api/v1/accounts/{id}/disable       disables another account; `accounts.manage` (decision 0307)
POST /api/v1/accounts/{id}/reactivate    re-enables a disabled account; `accounts.manage` (decision 0307)

GET  /api/v1/settings                         the church-wide settings and the DCC calendar's reach; `settings.manage` at Whole Church (decision 0425)
PATCH /api/v1/settings/cell-attention-months  two to six months; `settings.manage` at Whole Church (decision 0425)
POST /api/v1/settings/initial-encoding/close  closes initial encoding, once (Section 2); `settings.manage` at Whole Church (decision 0425)
GET  /api/v1/settings/record-verse            the verse on `Record`, read by every signed-in account (Section 7, decision 0425)
PUT  /api/v1/settings/record-verse            sets or clears it; `settings.manage` at Whole Church (decision 0425)

GET  /api/v1/people                       the actor's own scope, listed or searched; `church_wide=true` for the directory, term required, a Whole Church scope only; `upline=true` adds the actor's leaders above (Section 8, decision 0389)
GET  /api/v1/people/duplicate-candidates  declared before /{id}, or it is one
GET  /api/v1/people/{id}
GET  /api/v1/people/{id}/pastoral-path
PUT  /api/v1/people/{id}/sex             the audited correction of Section 4
PUT  /api/v1/people/{id}/pastoral-leader  the reassignment of Section 5

GET  /api/v1/network/my-tree
GET  /api/v1/leaders/{id}/children
GET  /api/v1/leaders/{id}/descendants
GET  /api/v1/leaders/{id}/dcc-behind       the Branch screen's DCC figure, decision 0252
GET  /api/v1/leaders/{id}/cell-figures     the Branch screen's Cell figures, decision 0252

GET  /api/v1/dcc/events?month=YYYY-MM-01  the month's events, with coverage per event; `coverage=false` answers each line's coverage `null`
GET  /api/v1/dcc/events/{id}/roster
GET  /api/v1/dcc/events/{id}/coverage-gaps  who owes a record, within the actor's scope
POST /api/v1/dcc/events/{id}/submit       an Admin amendment is a flag on this, not a route
GET  /api/v1/dcc/people/{id}/attendance   one person's records and the classification they give (Section 9)
GET  /api/v1/dcc/owed?month=YYYY-MM-01    the DCC records still owed in the actor's branch (decision 0301)
GET  /api/v1/dcc/pending-leaders          the leaders in scope whose 12 are unrecorded for an open week, one row per leader and recorder (recorded_by_administrator where nobody above holds an account and the chain ends at a Network root, decision 0418), and a page holds every row of the leaders it reaches, so it may carry more rows than limit (decisions 0336 and 0403); ?late=true keeps the Sundays past their deadline (decision 0368); ?leader_id= keeps that leader's branch now, within the reader's scope; SCOPE_DENIED outside it, then NOT_FOUND naming nobody (decision 0370)
GET  /api/v1/dcc/leaders/{id}/checklist?month=YYYY-MM-01  one leader's checklist for the month, read only (decision 0301)
GET  /api/v1/dcc/events/{id}/leaders/{leaderId}/roster  one leader's checklist for a Sunday, to record on their behalf (decision 0313)

GET  /api/v1/cells                       the Cells of the actor's scope; ?led_by=me narrows, ?q= searches, ?state=CLOSED is the closed view (Section 15), ?fewer_than_three=true and ?no_meeting=true are Section 15's two filters on the running Cells (decisions 0353, 0355), ?include_created_in_error=true adds to the closed view the Cells closed as created in error (decision 0440)
POST /api/v1/cells                       direct creation, initial encoding only (Admin; a Network Admin for their Network, decision 0492)
GET  /api/v1/cells/meetings/awaiting     Section 19's recording queue, the actor's own or their branch (decision 0258)
GET  /api/v1/cells/meetings/pending      Record's CG Records Due: the Cells in scope with a meeting to record whose week is open, one row per Cell and filing leader; ?late=true as above (decision 0368); ?leader_id= as above (decision 0370)

POST /api/v1/cells/leadership-requests     step one: a new Cell, or a handover
GET  /api/v1/cells/leadership-requests     the approval queue: pending, either kind, those the actor may decide (decision 0352)
GET  /api/v1/cells/leadership-requests/sent  the requests the caller's account sent, decision 0269
POST /api/v1/cells/leadership-requests/{request_id}/approve
POST /api/v1/cells/leadership-requests/{request_id}/decline  with a reason from the fixed list

GET  /api/v1/cells/{id}
PUT  /api/v1/cells/{id}/category           effective the day it is made
PUT  /api/v1/cells/{id}/schedule           effective the first of next month
POST /api/v1/cells/{id}/closure            with a decision about every member (at most 500 members) and an explanation; Whole Church only (decision 0355), or a Network Admin across their own Network (decision 0469)
GET  /api/v1/cells/{id}/members
POST /api/v1/cells/{id}/members            add, or move from another Cell
DELETE /api/v1/cells/{id}/members/{person_id}  ends the membership
GET  /api/v1/cells/people/{id}/membership   the person's current Cell and its leader, or none, and the Cells they lead (Sections 10, 11)
GET  /api/v1/cells/people/mine           the reader's people two levels down, first-name order, each with their leader and Cell; `people.view_subtree` against the reader (decision 0422)
GET  /api/v1/cells/people/mine/counts    how many people that list holds, directly and beneath (decision 0422)
GET  /api/v1/cells/people/membership?person_id=…   the same for up to 50 people at once, leaving out anyone outside the reader's `cell.view_subtree` scope and any identifier naming nobody (decisions 0248 and 0308)
GET  /api/v1/cells/{id}/meetings
GET  /api/v1/cells/{id}/meetings/{meeting_id}/roster   who to record, for this meeting
POST /api/v1/cells/{id}/meetings/{meeting_id}/submit   {meeting_id} is the scheduled date;
                                                       an Admin amendment is a flag on this

GET  /api/v1/reports/dcc/monthly
GET  /api/v1/reports/dcc/yearly
GET  /api/v1/reports/dcc/monthly/by-leader    the coverage line, one row per leader (decision 0254)
GET  /api/v1/reports/cells/monthly
GET  /api/v1/reports/cells/monthly/by-leader  the coverage line, one row per leader (decision 0254)
GET  /api/v1/reports/cells/twelve            My 12 over a week, month, quarter or year (decision 0293)
GET  /api/v1/reports/dcc/twelve              DCC's My 12 over a week, month, quarter or year (decision 0294); a `NETWORK` selector's rows are its root's 12 (decision 0491)
GET  /api/v1/reports/recording-status        the Senior Pastors' Recording Progress (decision 0325)
GET  /api/v1/reports/recording-status/leader a Full view leader's Recording Progress (decision 0334)
GET  /api/v1/reports/church-counts           # of Cell Groups, # of Cell Leaders, # of People for the church (decision 0326), or a Network Admin's own Network (decision 0469), or the Network a Whole Church reader names as `network` (decision 0490); # of People's split in three beside each (decision 0498)
GET  /api/v1/reports/people/branch           # of People for one leader's branch (decision 0364), each figure with its split in three (decision 0498)
GET  /api/v1/reports/counts/branch           # of Cell Groups and # of Cell Leaders for one leader's branch (decision 0380), with # of People's split in three beside them, as church-counts answers (decision 0498)
GET  /api/v1/reports/trends                  Last 12 months for the church and each root's branch, or one leader's branch (decisions 0326 and 0377), or a Network Admin's own Network (decision 0469)
GET  /api/v1/reports/trends/branch           Last 12 months for one leader's branch (decision 0380)
GET  /api/v1/reports/cells/yearly
GET  /api/v1/reports/network-summary
```

### Conventions

Every client, on a laptop or a phone, consumes this API concurrently (Section 2), so these conventions are part of the contract rather than house style. Settle them before the third controller is written.

All requests and responses are JSON. No redirects, no HTML error pages, no form encoding — the API answers data, and the web application draws it.

**`/api/v1/accounts` is separate from `/api/v1/auth` deliberately.** Everything
under `/auth` is either on Section 7's closed unauthenticated list or acts solely
on the caller's own session, which is what makes that prefix's exemption from the
capability guard readable in one place. Provisioning is neither: it is an
administrative action on somebody else's Account, it carries `accounts.manage`, and
putting it under `/auth` would mean the prefix no longer describes one thing.

#### Dates and times

Timestamps are ISO 8601 with an offset. Date-only fields — an attendance date, an effective date, a Cell meeting date — are plain `YYYY-MM-DD` and are always Asia/Manila dates (Section 20). Never send a date-only field as a timestamp; the conversion is where months silently shift.

**A date-only value that is well-shaped and is not a day is refused with `VALIDATION_FAILED`, at the edge.** `2026-02-30`, `2026-09-31` and `2026-13-05` all match `YYYY-MM-DD` and none of them is a date. The format rule above does not decide them, and until the ruling of 2026-09-02 nothing did.

**One predicate makes that refusal, everywhere a date-only value enters the API** — the DTO for a body or a query field, and the capability guard for a path parameter it authorizes against. One rather than several, because the alternative is what this system actually had: three conventions for a single rule, and a new field acquiring whichever one its author's nearest neighbour happened to carry.

The three ways it failed are different from each other, and the rule closes all three at once.

- **A refusal that never happened.** A Cell closure's effective date carried a shape check alone, so `2026-02-30` passed it, was normalised into **2026-03-02** by the conversion below, and was written to an effective-dated history table — with the response and the audit entry both reporting the invented day back as though it had been asked for. Nothing on the path errored, because every step after the shape check was handed a value that had already become plausible.
- **A refusal that happened too late.** The same value as a `{meeting_id}` reached a `::date` cast in SQL and answered `INTERNAL_ERROR` on a documented path parameter — a refusal the client cannot act on, arriving from the wrong layer.
- **A plausible answer for the wrong period.** The same value as a `month` was truncated to a reporting month and returned a listing, before it was a 500 and before it was a refusal.

**The conversion to an instant refuses as well, and that is a backstop rather than the rule.** Turning `YYYY-MM-DD` into a Manila instant (Section 20) is the step where an impossible day becomes a plausible one, so it refuses rather than normalising. But a refusal there is a refusal *after* the request has been accepted and a transaction may have opened, which is why the rule lives at the edge and this is only what catches the next caller who forgets.

This says nothing about a date's **range**. A day in 1900 or in 2200 is a day; whether a particular field should accept one is that field's own rule — Section 3 for a birthday, Section 5's floor for an effective date — and not this one.

#### Text a request may carry

**A field that accepts arbitrary text refuses text the database cannot store as written, and it refuses it at the edge** (ruling of 2026-09-04). Two characters a JSON string may legally contain fail differently, and the difference is why this is a rule rather than a guard on whichever field last broke:

- **U+0000.** PostgreSQL rejects a null byte in `text` outright, so it surfaces as `INTERNAL_ERROR` on a well-formed request — the failure mode named above, reached from a value rather than from a date.
- **An unpaired surrogate.** Accepted, and silently rewritten to U+FFFD. The request answers success and the record then says a person wrote something they did not write, which Section 3's reproducibility guarantee and Section 21's audit both rest on not happening.

Refused rather than stripped or substituted: no section of this specification gives either character a meaning, so there is nothing for a domain layer to decide and nothing a leader meant by it. A refusal at the edge names the field, which is what a client needs in order to fix it; accepting the substitution stores text nobody typed. **An element of a typed array must be an object before it is validated as one.** A nested validator recurses into an array-valued element, finds no declared property on it and passes, so a malformed element reaches the domain layer — where it is refused for breaking a rule the request never broke, or reaches the database and answers `INTERNAL_ERROR`. Both were live: the Cell roster took the first and the DCC checklist the second, from the identical body.

**A refusal names where it is, and says what is wrong** (ruling of 2026-09-22, decision 0275). Each entry of `details.fields` carries `field`, the top-level property as it always has, `path`, which reaches inside it — `records[1].correction_reason`, `amendment.reason` — and `problems`, that member's messages. `path` and a filled `problems` are additions, so a client reading `field` alone is unaffected. A screen that sent a roster names the person on the refused line.

**Every such field, rather than the one that broke.** This rule was first written as a guard on one route, applied from memory, and shipped covering two of that route's three free-text fields while claiming all of them — then corrected in one direction and left wrong in the other, because a shared DTO class carried it into a second route nobody had checked. The scope is therefore stated here and enforced by a check that derives the field list rather than repeating it: any property accepting a harmless string must refuse these two, and a field is exempt only where the value never reaches a column as written — an opaque cursor, or a credential compared against a hash.

A valid surrogate **pair** is unaffected. An emoji is two code units and is well formed, so a note typed on a phone passes. What this refuses is a value no keyboard produces.

**A field constrained to a *format* is bound too, and by the same reasoning one step further along** (ruling of 2026-09-04). Such a field does not accept arbitrary text, so the rule above does not reach it — but it stores a `text` column like any other, and a format check that cannot be *evaluated* on a value is a worse failure than one that rejects it. **A validator that constrains a format must be able to evaluate every value it is given, and must refuse rather than throw.** Where the library behind it cannot, the guard belongs inside that same validator, ahead of the call that throws — not in a decorator beside it, because a validation framework may run every check on a field rather than stopping at the first refusal. This was written because an email address answered `INTERNAL_ERROR` on an unpaired surrogate: the check threw inside itself, on the two routes reachable without an account.

#### Field naming

One concept carries one field name across every endpoint. **Names are `snake_case`**, and an identifier's name is either a bare `id` or `ids`, or ends in `_id` or `_ids`.

That is not tidiness: it is what the boundary in Section 7 keys on when deciding whether a value may be canonicalized, so a field carrying an identifier under any other name is outside the rule and is compared in whatever case the client sent it.

**The bare forms are in the set because a path parameter binds under one.** A route declaring `{id}` hands the boundary the key `id`, so a convention admitting only the suffixed forms would exclude every path parameter in the API — which is the case the boundary exists for. The plural is admitted with it, at both positions, so that `ids` and `acknowledged_duplicate_ids` are one rule rather than two.

**`camelCase` is not used at this boundary**, and the convention is stated rather than assumed because the boundary cannot enforce what it is not told. A field named `meetingId` carries an identifier and is not canonicalized, which is a defect that shows up as an authorization comparison quietly answering on a spelling.

**`{meeting_id}` is named that way by this rule and is not an example of it working.** A Cell meeting is addressed by its scheduled date (Section 13), and Section 7 canonicalizes a value only where the field's name says it is an identifier **and** the value is UUID-shaped — so a date passes through untouched. The name is still right, because the day this route ever takes a UUID the rule must already reach it; what it is not is a demonstration. `{id}` on the Cell in the same path is the demonstration, and it is a UUID.

A pastoral leader is `pastoral_leader_id` wherever a request names one — Section 11 makes Cell leadership a first-class concept, so a bare `leader_id` does not say which kind of leader is meant. A **Cell's** leader is `cell_leader_id`, and the filter sketched under Filtering and sorting below carries that name rather than the bare one.

Naming the Cell filter now, before Stage 3 builds it, is the rule applied to itself: this section's own argument is that the only moment to fix a field name is before a client depends on one, and an example a specification documents is what the implementer copies.

Database columns are not bound by this: `pastoral_assignments.leader_id` needs no qualifier because its table supplies one.

A field name that differs between two endpoints for one concept is a cost on every screen that reads both, and the cheapest moment to fix one is before any screen depends on it.

#### One list in this API is bounded in length

**A Cell closure's `members` array carries at most 500 entries, and one longer is refused with `VALIDATION_FAILED` naming the field.** It is the only list this API accepts whose length a client chooses and the server cannot derive, and every entry becomes an advisory lock and an audit entry inside one transaction — so it is bounded for the reason Section 24 bounds a lock wait, not because 500 is a limit anyone should meet. Section 2 puts the church at roughly 800 Cells across three to four thousand people, so a Cell approaching it is a data problem rather than a large Cell.

It refuses rather than truncating, on the same reasoning as the depth bound below: a closure decided about the first 500 of 600 members is a closure that silently left 100 people in a Cell that no longer exists, which is precisely what Section 10 requires a decision about every member to prevent.

#### Request bodies are bounded in depth

**A request whose JSON nests more than twenty levels is refused with
`VALIDATION_FAILED`, carrying `max_depth` in `details`, wherever anything in this API
reads that body.** No DTO describes it and no controller checks it: it is a property
of the request, refused at the boundary.

**The qualifier is exact rather than cautious.** The hazard is a recursive walk, so
a body nothing walks cannot produce one; the *rule* is therefore never violated by a
route that does not read its body, only unenforced there. That is stated because
a client branches on this section and would otherwise read the rule as absolute.

**What enforces it is a walk over a bound argument**, which is where the rule can be
escaped. The identifier boundary walks whatever a route binds; the idempotency
fingerprint walks the body of every authenticated state-changing request. A route
therefore escapes exactly where **the body is not among the bound arguments and the
request is not an authenticated state-changing one**. Both halves are needed:
`POST /api/v1/auth/logout-all` binds nothing a client sent and is still covered,
because the fingerprint reaches its body regardless of what the handler bound.

Five routes are in that position today, in three shapes, and all are harmless because
nothing reads those bodies:

- binding **nothing at all** — the liveness probe;
- binding only a value **this application constructed** — `GET /api/v1/auth/me`,
  which takes the authenticated actor;
- binding a client-sent **path parameter or query, and no body** — the three `GET`
  routes under `/api/v1/people`.

A request carrying a 25-deep body to any of them is answered normally rather than
refused.

A fourth shape does not exist and would matter: a handler binding a **sub-field**,
`@Body('token')` rather than `@Body()`. That one can coexist with a route which goes
on to read the whole body by other means, and nothing prevents it. One added later is
outside the rule silently — the shape Sections 2 and 7 refuse everywhere else, and
the reason the boundary was made global rather than per route. Such a route either
binds the whole body, or the check moves somewhere a binding cannot escape.

The bound exists because **`JSON.parse` accepts a depth that the code reading its
result cannot**. V8 parses iteratively and has no practical limit — two hundred
thousand levels parses — while this API walks a body recursively at least twice on
every authenticated write: once to canonicalize identifiers (Section 7), once to
fingerprint it for idempotency. A few thousand levels exhausts the stack, and an
unhandled `RangeError` is an `INTERNAL_ERROR`: a 500, logged as a defect, produced
by ordinary input, on every write endpoint at once.

A body-size limit does not cover it. Depth is cheap: a nested array costs two bytes
per level, one for each bracket, so the payload that overflows arrives in
single-digit kilobytes — far inside any size limit worth setting.

**Twenty, and the number is deliberately far from both edges.** Levels are counted
as containers, per the rule below, so the deepest structure this specification
describes — an array of identifiers inside a body — is **two**: the body and the
array. The string inside the array is a leaf and is not a level. Twenty leaves room
for anything a future endpoint plausibly needs and is orders of magnitude short of a
stack, so it never has to be tuned against either.

**Refused, not truncated.** Accepting the request and declining to walk past the
bound is the tempting reading of "bounded", and it is worse than refusing: the part
below the bound keeps whatever the client sent, so identifiers there are compared in
whatever case they arrived — which is exactly the defect Section 7's boundary exists
to remove, reintroduced by its own safety valve, silently and only for the requests
nobody looks at.

`VALIDATION_FAILED` because a body no endpoint in this system describes is malformed
input, which is what that code means. It is not one of the retryable conditions: the
refusal is deterministic, so a client that retries the same body gets the same
answer.

On an authenticated write the refusal lands **before the idempotency key is
claimed**, so no row is written and the store-a-4xx rule below never applies. That
is a consequence of evaluation order rather than a rule: the identifier walk is
passed to the fingerprint as an argument, so it runs first and throws first. Nothing
should be built on it — the answer is the same either way, which is the property
that matters.

**Every walk over a client's body shares this one bound, and applies it at the same
point** — immediately before descending into a container, never on a leaf. Sharing
the number is not sufficient on its own. Two walks that count differently give one
body two answers, and the first implementation did exactly that: one counted a
primitive leaf as a level and the other did not, so a body at the bound was refused
or accepted according to whether its innermost value happened to be a string.

#### Pagination

Cursor-based, on every collection endpoint:

```text
GET /api/v1/people?q=dela+cruz&limit=50
{
  "data": [ ... ],
  "next_cursor": "b3BhcXVlLWN1cnNvcg"
}
```

- `limit` defaults to 50, maximum 200. A church-wide people search defaults to 20 and allows no more (Section 8).
- The cursor is opaque. Clients pass it back unmodified and never construct one.
- `next_cursor` is absent or null on the last page.
- **A read of people the request names, at most 50, is not a collection and carries no cursor** (ruling of 2026-10-02). A person the reader may not see is left out, and so is an identifier naming nobody.
- **A cursor the server cannot resolve is refused** with `VALIDATION_FAILED`, carrying `field: "cursor"` in `details`. Unparseable, forged, or structurally wrong, all the same answer. An absent cursor is still absent and starts at the first page; this is about one that was sent.

Refusing rather than starting again is the same choice this section makes for a body nested past its depth bound and for a Cell closure naming more than 500 members, and it is made for the same reason. A client sends a cursor because it already holds a page; handed the first page again with a `200`, it appends what it already has and cannot tell that from a collection that grew. Silently doing something other than what was asked is the worse failure, and it is the requests nobody looks at that receive it. The recovery is a request the client can already make: drop the cursor and start over, which is exactly what the old behaviour did for it, with the difference that it now knows.

It also makes one rule of a path that had two. A `limit` above the maximum and an empty `cursor=` are already `VALIDATION_FAILED`, so a value one byte too long was refused while a value of the right length carrying nothing readable was a silent restart.

This does not require a cursor to be signed. A forged one that happens to parse discloses nothing: the worst it can do is start the page elsewhere in a collection the reader is authorized to see in full.

Offset pagination is not used. Rows inserted while a client is paging shift every subsequent offset, which duplicates and skips records — a real problem on a directory that grows during a Sunday service, and a worse one for mobile sync.

Collection endpoints do not return total counts. A count over a large scoped set is expensive on every page, and totals are a reporting concern with their own endpoints and their own rules (Section 20).

**A list of people ordered by name is ordered by first name, then surname, then Member ID** (ruling of 2026-10-17, decision 0359), or the record's identifier as that last tie-break where a cursor already carried it (the People search and the lists that page like it), the order a name is read in, wherever the list is assembled, in SQL or in application code, and a cursor over it carries the three in that order. A title is never compared (decision 0271). The list of duplicate candidates (Section 3) keeps its own order, and **the school's lists are the one exception** (Section 29, decision 0515), by last name and shown last name first; a page open across the change from surname order (decision 0359) may skip or repeat rows once, which the owner accepted, as decisions 0328 and 0424 do for narrowing the API.

#### Errors

One envelope, always:

```json
{
  "error": {
    "code": "SCOPE_DENIED",
    "message": "Human-readable, safe to display.",
    "details": {}
  }
}
```

`code` is stable and machine-readable; clients branch on it and never on `message`. At minimum:

| Code | HTTP | Meaning |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | No valid access token |
| `CAPABILITY_DENIED` | 403 | The actor lacks the capability (Section 7) |
| `SCOPE_DENIED` | 403 | The actor holds the capability but not over this target |
| `VALIDATION_FAILED` | 422 | Malformed or missing input |
| `VERSION_CONFLICT` | 409 | The record changed since it was read (below) |
| `ALREADY_RECORDED` | 409 | A first record met one somebody else made, sent by an actor who may record and may not correct. `details` carries `submitted_version: null` and `current_version`, and nothing of the record (Section 14, decision 0394) |
| `PERIOD_CLOSED` | 409 | The record's week is closed (Section 13) |
| `IDEMPOTENCY_KEY_REUSED` | 409 | The key was already used for a different request. Never retry |
| `REQUEST_IN_FLIGHT` | 409 | The original request with this key has not finished. Retry after a short delay |
| `INVARIANT_VIOLATION` | 409 | A domain rule rejects the write — cycle, cross-Network edge, two active assignments |
| `DUPLICATE_ACKNOWLEDGEMENT_REQUIRED` | 409 | A Tier 1 duplicate candidate must be acknowledged before the Person is created, or before an edit to a name, the birthday or the mobile number is saved (Section 3, decision 0396). The candidates are in `details` |
| `NOT_FOUND` | 404 | No such record, or its existence must not be disclosed |
| `RATE_LIMITED` | 429 | Too many requests within a minute (Section 24). Refused before any idempotency key is claimed: retry after a short delay, with the same key. **Sign-in paused after ten wrong passwords** (Section 6, decision 0413), and **My Account's current password paused with it** (decision 0448), carry `details.reason` `SIGN_IN_PAUSED` and, where a pause exists, `details.paused_until`, the instant it opens: retry no sooner. **A second step paused after ten wrong codes** (Section 6, decision 0441) carries `details.reason` `SECOND_STEP_PAUSED` and `details.paused_until`, and closes that sign-in. Sign-in takes no idempotency key; My Account's two forms do, and the key is released rather than the pause stored, so the same body works once it opens |
| `RESOURCE_BUSY` | 503 | The write could not be serialized against another operation and reached no decision: the wait timed out, the database chose this transaction as a deadlock victim (Section 5), or a premise read before a lock no longer held under it (below). Transient: retry after a short delay, **with the same key** |

**A stale premise is placed by one question: could this same body, resubmitted unchanged, succeed?** A write that reads a value, takes a lock, and finds the value different underneath it has taken its lock cleanly — so it is neither of the first two conditions above, and it needed a home.

Where the answer is **yes**, the refusal reached no decision about the request and answers `RESOURCE_BUSY`. Where the answer is **no** — where the body itself has to change before any attempt can succeed — the refusal is a decision about this body, answers `INVARIANT_VIOLATION`, and its message says what to change.

The message is not additionally required to say that a new key is needed. That follows from the key rule below — a key belongs to a body, so a client changing its body takes a new one — and a refusal restating it on every occasion would be one more sentence for every screen to render. What the message owes is the change; the key rule is the client's.

The question is the status rather than the wording, because the Idempotency rules below split on the status and nothing else: a 4xx is stored against the key and replayed for the retention (`RATE_LIMITED` alone is released, decision 0448), so a 409 whose own message says "retry" tells the client to do the one thing that cannot work. This is the same rule the Idempotency section states for a new code, applied to the codes that already exist.

Both answers are live. A closure whose member decisions no longer match the Cell's membership (Section 10) must be re-read and resubmitted with a different list, so it is `INVARIANT_VIOLATION`. An undated correction refused because a record for the same person carries the very instant it is taking is `RESOURCE_BUSY`, because the identical body succeeds a moment later. That second case is why Section 4 states the undated outcome as "succeeds in every case but one" rather than flatly. (The bare phrase "always succeeds" is Section 10's, and stands there unqualified for the reason that section gives.)

**Section 10 is not in that sentence, and the reason is the operator.** Its floor refuses a date strictly earlier than the bound, so a submission landing exactly on it is legal and no collision can refuse an undated closure; Section 4's and Section 5's refuse at or before, so a tie is a breach. A draft of this paragraph named both sections, and amending Section 10 to match was the false rule that draft produced.

A `VERSION_CONFLICT` is none of these. Section 14 requires it to carry both values, both actors and both timestamps so that a person can choose between them, so a refusal with no second value to show is not one, whatever went stale.

`CAPABILITY_DENIED` and `SCOPE_DENIED` are deliberately distinct, because capability and scope are independent grants (Section 7) and an administrator diagnosing a permission problem needs to know which one failed.

A domain check that rejects the **actor's authority over a target** answers `SCOPE_DENIED`, even though it runs in the domain layer rather than in the guard. Section 5's prohibition on acting on oneself or on anyone upline is the case in point: it concerns who may act on this record, which is what `SCOPE_DENIED` means. `INVARIANT_VIOLATION` is for a record the rules reject however it was submitted and whoever submitted it — a cycle, a cross-Network edge, a second active assignment. Keeping the two apart is what lets a client, and an administrator reading a log, tell "you may not do this" from "this cannot be recorded".

Where revealing that a record exists would itself disclose something, return `NOT_FOUND` rather than a denial. People are not such a case: Section 8 already discloses minimal identity church-wide by design.

**A Cell is not such a case either, and this is stated because it looks like one.** Section 8 protects a person's Cell membership and their Cell IDs, which reads as though a Cell's existence were disclosure. It is not reachable as one: a Cell is addressed by an unguessable identifier, so an actor holding it obtained it legitimately, and there is no space to sweep.

**That premise is a rule rather than an observation, because a Cell has two identifiers and only one of them is unguessable.** A Cell is addressed in a request path by its UUID, never by the `CELL-000000` handle, which stays what Section 10 calls it — a human-readable name for staff, reports and conversation. The handle comes off a sequence and is trivially enumerable, so a route accepting it would make the argument above false, and would do so silently: nothing about such a route looks wrong, and the conclusion is recorded here as settled. It is stated so a route added later is refused by a rule rather than by somebody remembering this paragraph.

Returning the handle in a response is unaffected, and is what Section 8 already governs. What closes the oracle is not the code but the fact that an actor whose scope does not cover a Cell **cannot distinguish an absent Cell from one they may not see** — both answer `SCOPE_DENIED`, in one message carrying one details payload. `NOT_FOUND` is therefore reached only by an actor whose scope *would* have covered the Cell, for whom absence is genuinely absence.

Two codes for one fact is the appearance rather than the rule: each actor gets one consistent answer, and which one they get is decided by their own scope rather than by the record.

Answering `NOT_FOUND` to everyone was weighed and rejected on what it costs the ordinary case. A leader whose Cell was handed over yesterday would be told there is no such Cell — false, and it sends them hunting for a deleted record instead of telling them a handover moved it out of their scope. The rule generalises: where the identifier cannot be enumerated, indistinguishability is what protects the record, and a denial is the more truthful of the two indistinguishable answers.

#### Write conflicts

`VERSION_CONFLICT` carries what Section 14 requires a person to see. The client renders a resolution dialog directly from it, except on the Cell Group meeting screen and the DCC checklist, which offer Reload instead and show both values on the line itself (Section 14, decision 0394):

**Two cases carry a null `submitted_version`, and they are the only two.** Both are a record that does not exist yet being created twice at once, so neither writer holds a version to be stale, and in both the loser meets a unique index rather than a version comparison. Where the loser is answered a conflict, it carries `submitted_version: null` and the stored row as `current`, which is what Section 14 asks for — the person sees what was recorded, by whom and when, against their own figures. They are named because a uniqueness violation left to surface on its own is an `INTERNAL_ERROR` on an ordinary race.

- **A Cell meeting**, which has no row until it is reported (Section 13). Two first submissions of one meeting race, and the loser meets the uniqueness of `(cell_id, scheduled_date)`.
- **A person's first DCC record for an event.** `dcc_attendance` likewise has no row until somebody is recorded, and the loser meets the partial unique index over `(dcc_event_id, person_id)` (Section 9). Two writers reach it by an ordinary route: the person's own submitter files their record, and an administrator holding `dcc.submit_on_behalf` files it on behalf at the same moment (Sections 9 and 14).

**A lost race has two outcomes, and this governs every lost race rather than only the two cases above.** The loser re-reads the committed state and answers on what it finds — which is not the same question as what the winner wrote, because the loser holds no lock while it re-reads and any number of writes may have landed first.

- The line still **disagrees** with what is stored: `VERSION_CONFLICT`, on the ordinary terms. A correction race reaches this whenever an even number of further writes returns the value to the one the loser disagrees with, so it is not confined to a first submission.
- The line now **agrees**: `RESOURCE_BUSY`. It is unchanged against the committed state, so it takes no part in the version check and there is nothing to choose between — and the identical body resubmitted succeeds, writing nothing, which is what that code means and what the third condition in the table above names. Answering a conflict here would present two identical values.

**A Growth record carries no version at all**, and its conflict names rows in place of versions (Section 28, decision 0282).

Those are the two **outcomes**, and the count is over outcomes rather than over everything a lost race may answer. Three things stand in front of them as guards on the way in, and none is a third outcome:

- A uniqueness violation on any *other* index is not a lost race at all and keeps failing loudly — the handler narrows on the index by name, because letting one surface on its own would answer `INTERNAL_ERROR` on an ordinary race, which is what naming these cases is for.
- **On a Cell meeting**, a submission whose **status** differs from the committed one is decided before the comparison, because a `NOT_HELD` body carries no attendance: the comparison would find nothing to disagree with and answer `RESOURCE_BUSY`, whose meaning is that the identical body resubmitted succeeds. It would not. Where the change is a transition Section 13 does **not** permit, the loser is refused exactly as it is refused when nothing raced. Where it is one of the four Section 13 does permit, the loser is a `VERSION_CONFLICT`, built only after the same amendment-capability check as the disagreeing branch below (an actor without it, whose body carried no version, is answered `ALREADY_RECORDED` instead, decision 0394), and never `RESOURCE_BUSY` — a transition has no unchanged-submission path, so its version check is unconditional and the winner has already moved the version past what the body carries. DCC has no status and no counterpart to this guard. *This said "a status change is a separate operation", quoting a Section 13 rule that decision 0195 replaced with four legal transitions; the sentence outlived the rule by one branch, and the code answering with its wording outlived it too.*
- **On a Cell meeting**, the amendment capability is required of the disagreeing branch before its conflict is built, because that conflict carries the stored figures and the submitter's name. *The ground given here until 2026-09-09 was "which no read route hands an actor holding only the recording capability", and the roster ruling of that date made it false: `GET /api/v1/cells/{id}/meetings/{meeting_id}/roster` now carries each member's mark and already returned the submitting **account**, under `cell.take_attendance` alone. *The account rather than the name: the conflict resolves it to a person's name and the roster returns `submitted_by` as an identifier. The marks half is what falsifies the old ground; the submitter half is by identifier.* The gate stands on the rule rather than on being the only door — a refusal must not answer what the capability withholds, whatever another route publishes.* It is *not* required of the agreeing branch, which writes nothing and owes no amendment capability under the rule in Section 7 — asking for it there refuses a write this specification permits, and stores the refusal against the idempotency key. Where the actor lacks it and the body carried no version, it was a first record beaten by somebody else, and the answer is `ALREADY_RECORDED`, carrying the versions and nothing of the record (decision 0394), the same whether it lost the race or arrived after it. A first record saying the Cell did not meet against one recorded as met, or the reverse, is answered the same to that actor, ahead of the refusal for a status correction without a reason.

**The third binds the DCC path as well** (decision 0201): `DccAttendanceService` asks for `dcc.correct_subtree` before it builds a lost-race conflict, and a person's first record beaten by somebody else is answered as on the Cell path (decision 0394). *This paragraph said the DCC path did not implement the third, and recorded that as open in `CLAUDE.md`; decision 0201 implemented it and the paragraph was not swept.* Whether the gate is owed at all by a submission that wrote nothing is still recorded as open in `CLAUDE.md`.

*Each of the three was a live defect first and a sentence afterwards, on the Cell first-submission race in 2026-09-03: the uniqueness violation surfaced as a 500, the status disagreement answered `RESOURCE_BUSY` with a retry that could never succeed, and the amendment capability was first absent, then demanded of everyone, then stated over a domain that does not implement it. Each was introduced by the fix for the one before.*

It is said separately because this section states counts in order that they can be checked, and a count of outcomes that quietly included guards would not be checkable at all.

*This said "one case" and named only the Cell meeting until 2026-08-31, when building the DCC submission found the second. The count is stated rather than hedged because a claim about how many cases exist is checkable and "among others" is not.*

The code still means what the table says. The record did not change since it was read; it came into existence while this client was drafting, which is the same problem from the other side and demands the same resolution.

```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "This record changed after you opened it.",
    "details": {
      "submitted_version": 3,
      "current_version": 4,
      "submitted": { "present": 9, "recorded_at": "2026-10-17T18:02:11+08:00",
                     "actor": { "id": "...", "name": "Manuel" } },
      "current":   { "present": 8, "recorded_at": "2026-10-17T18:15:40+08:00",
                     "actor": { "id": "...", "name": "Raymond" } }
    }
  }
}
```

Both values, both actors, both timestamps. A conflict response that omits any of them cannot satisfy Section 14, because the person resolving it cannot tell which record to keep.

#### Idempotency

Every state-changing request carries an `Idempotency-Key` header holding a client-generated UUID (Section 23):

```text
Idempotency-Key: 6f2b1c94-8b6a-4a1e-9a1e-2c9f4d5b7e01
```

```text
idempotency_keys
- key                 the client-generated UUID; unique per account, not globally
- account_id
- request_fingerprint a hash of method, path and body
- state               IN_FLIGHT | COMPLETED
- response_status     nullable until completed
- response_body       nullable until completed
- claim_id            identifies one claim; a takeover under the lease mints a new one
- claimed_at          when this attempt was claimed; bounds the claim, not the answer
- created_at
- expires_at          how long the response is retained
```

- **The rule reaches every authenticated state-changing request**, and only those. An unauthenticated one has no account to key a row by, so the store cannot hold it, and the exempt set is exactly **Section 7's closed unauthenticated list** — which makes this exemption closed too, and widening it an amendment to that list rather than a decision taken in a controller. The list is not restated here: it is named in one place on purpose, and the last two attempts to repeat it both left something out. Everything else that changes state carries a key, including an endpoint acting only on the caller's own session — signing out is state-changing, and a retried sign-out should return the answer the first one produced rather than run again.
- **A key is unique to the account that presented it**, never globally. A row is identified by the account and the key together, so two accounts may hold the same key without either seeing the other's stored response, and every rule below means "for this account". Global uniqueness would let a client that reused a key it had observed receive somebody else's response, or deny that person their own retry — and clients generate these values themselves, so a key is not a secret.
- **A write endpoint records its completion inside the transaction that performs the write.** The claim is taken before the handler; recording it *after* leaves a window in which the write has committed and the claim has not been closed, and the lease below then lets a retry perform that write a second time. Committing the record with the write closes it: either both are there or neither is. An endpoint that writes nothing may leave the recording to the surrounding machinery, since there is nothing to perform twice.

  Three obligations come with it, and nothing detects a breach of any of them.

  The status and body recorded must be **the response the endpoint returns**: a replay reproduces what was stored rather than what was sent, so a divergence hands two identical requests two different answers. This reaches failure too — an endpoint must not commit its completion and then fail, because the client would receive the failure while the store holds the success that every retry replays.

  The recording is the **last** statement in the transaction. It takes the key's row lock, and a concurrent retry waits on that lock rather than being answered `REQUEST_IN_FLIGHT`, so holding it across the work turns a short delay into the length of the request.

  And **a recording that matches nothing aborts the write**. A request that has lost its claim cannot record anything, so by the rule above its write must not commit either; the transaction is rolled back and the client is told to retry. Returning quietly instead would leave the write on disk with nothing recording it, and the retry that follows would perform it again — silently, which is worse than the response-mixing the claim identity closed.
- **A claim has an identity, and every write against it carries that identity.** A takeover under the lease mints a new one. Without it a request whose lease expired mid-flight would complete or release whichever claim replaced it — storing its own response against another request's work, discarding that request's own completion in silence, and, because a takeover also rewrites the fingerprint, leaving one request's response stored under another's. That is the cross-request leak the account-scoping rule above exists to prevent, arriving by a different door.
- **A claim and a response are bounded separately.** `expires_at` retains the answer; `claimed_at` bounds the attempt. A request whose process dies leaves its row `IN_FLIGHT`, and another request may take the claim over once it is older than a short lease — a minute, longer than any request this API should serve. Without the second bound the row sat unfinished for the whole retention, and every retry was told `REQUEST_IN_FLIGHT`, which this section defines as "retry after a short delay". A day is not a short delay, and the caller never learned the outcome.
- **A 4xx is stored against the key; a 5xx releases it, and so does a 429** (decision 0448). A domain refusal is this request's outcome, decided by the rules, and a repeat of the same body is entitled to the same answer. A limit is not: it is lifted by time and not by a different body, so a `RATE_LIMITED` answer is released as a 5xx is, and the same body sent once the limit ends is carried out. A route's per-minute limit refuses before the key is claimed; the sign-in pause answered on My Account (Section 6) is the one that reaches the key. An unexpected failure carries no decision and rolls back, so nothing was recorded and a retry cannot double-apply, while storing it would pin a transient failure to the key for the whole retention with no way past it.

  **The status is therefore load-bearing, and a new code is placed by which side of that split it belongs on.** A transient condition that reached no decision — contention on a lock, in `RESOURCE_BUSY` (Section 5) — must be a 5xx, or every later retry of that key replays it. Adding a retryable condition below 500 would require the store/release rule to grow an exception, and an exception each new code has to remember is exactly what this section avoids elsewhere. **`RATE_LIMITED` (429) is the one exception, and it is a code rather than a condition** (decision 0448). A route's per-minute limit refuses before any key is claimed, so it never reached the rule; the sign-in pause answered on My Account's two forms is decided after the key is claimed, and is released rather than stored, because time lifts it and a different body does not. A new transient condition is still a 5xx and does not join it.
- **The fingerprint is taken over a canonicalized body**: object keys sorted, arrays left in order, because order is meaning in an array. Nothing forbids a client reordering object keys on a retry and several JSON libraries do, and treating that as a different body answers `IDEMPOTENCY_KEY_REUSED` — which this section makes permanent and says must never be retried, turning an ordinary retry into a dead end.
- **A password in the body is fingerprinted keyed** (ruling of 2026-10-14, decision 0351): a top-level `current_password` or `new_password` enters the hash as a keyed digest under a secret held in the environment, so the stored fingerprint is not a plain hash of a password. Two bodies still fingerprint alike only where their passwords are equal.
- **A request missing the header is `VALIDATION_FAILED`.** A required header that is absent is malformed input, which is what that code means. It is named here rather than left to a controller, because a client branches on it.
- **A replay reproduces the status and the body, and nothing else.** Headers are not stored and are not reproduced, so **no state-changing endpoint may put meaning in a response header** — a `Location` or an `ETag` that a client needs would not survive a retry. Stated as a constraint on endpoints rather than as a limitation of the store, because that is the direction it binds.
- The server stores the key with the response it produced, for at least 24 hours.
- A repeat of the same key with the same body returns the stored response and does not execute again.
- The same key with a **different body** returns `IDEMPOTENCY_KEY_REUSED`. This is permanent and the client must never retry it. It is a conflict rather than malformed input, so `VALIDATION_FAILED` would be wrong — a client branching on that code would show a field error for a replay.
- A retry arriving while the **original request is still in flight** returns `REQUEST_IN_FLIGHT`, and the client retries after a short delay. This is the case the header exists to handle: a phone on an unreliable connection resends before the first response arrives.

The two are separate codes deliberately. They demand opposite client behaviour — never retry, and retry shortly — and clients branch on the code alone (above), so a single code covering both would send a client into an endless retry of a permanent conflict.

**A key belongs to a body, not to a screen or an attempt.** A client mints one key and holds it for as long as what it will send is unchanged; the moment the body changes, that is a different logical write and takes a new key. Only a bare retry of an unchanged body reuses one.

This follows from the two rules above and is stated because getting it backwards is not a degraded retry — it is a dead end. A stored 4xx ends that key's usefulness for anything else, so a client that holds one key across a change to its own request meets `IDEMPOTENCY_KEY_REUSED`, which is permanent, with nothing it can do next.

The duplicate-acknowledgement flow (Section 3) is where this bites first and hardest, and it is worth naming because the sequence looks like one write and is two. The refusal asking for acknowledgement is a 409, so it is **stored** against the key. The resubmission adds `acknowledged_duplicate_ids` — a different body — so reusing that key is refused permanently and the Person can never be created, which is precisely the block Section 3 says must never happen. Any refusal that leaves a field to be corrected behaves the same way: a `SCOPE_DENIED` on the pastoral leader, a cross-Network refusal, a validation failure on one field.

Every client meets this (Section 2), so it is written here rather than left for each screen to rediscover.

This is required from the first write endpoint, not added later. A leader recording attendance on an unreliable connection will retry, and a retry must never create a second record.

#### Filtering and sorting

Filters are explicit named query parameters. Do not build a general query language; every filter is a parameter someone deliberately exposed and authorized.

Sorting uses `sort`, with a leading `-` for descending:

```text
GET /api/v1/cells?cell_leader_id=...&sort=-not_held_count
```

Sorting and filtering are permitted, including on meeting-status figures — finding the Cells that need help is pastoral work (Section 13).

The prohibition on ranking must be stated directly, because it does not follow from the shape of the model. Coverage is a rate (Section 13), so `sort=-coverage` over a collection of leaders is expressible and must be refused:

- No response carries a rank position, a composite score, or a grade. No such field exists, and none may be added.
- No endpoint sorts a collection of **leaders** by coverage, by `NOT_HELD`, or by any figure derived from them.
- No endpoint applies such a sort by default.

Sorting a leader's **own Cells** by those figures is permitted and useful — that is how a leader finds which of their Cells needs attention. Ordering **leaders against one another** by them is what Section 13 forbids.

#### Versioning

**`/api/v1` may be narrowed where the web application ships the matching change in the same deployment** (owner rulings of 2026-10-10, decision 0328, and 2026-11-01, decision 0424). There is no installed build that cannot be updated: the phone app is this web application, which keeps no copy of itself and opens the deployed version each time. A browser tab, or a phone app left open, still holding the previous page is refused until it reloads, which is the accepted cost. **Narrowing** is any change an older page could trip on: removing a field, renaming one, narrowing a type, or changing the meaning of an existing value, and every one of these is permitted on the same terms. An additive change, a new optional field or a new endpoint, needs no matching change at all, so when in doubt, add rather than change. No `/api/v2` is required while the web application is the only client.

A native client would need `/api/v1` to stay unchanged for as long as an installed build calls it, because a store release cannot be forced on anyone. None is built, and adding one is a new ruling that restores that rule before the first release.

Controllers/routes should delegate to authorization and application/domain services rather than containing SQL/business logic directly.

---

## 23. Offline / Mobile Readiness

Web UI must be responsive from the beginning. Leaders use the web application on their phones, where it is the phone app, so mobile is a current surface, not a future one (Section 2).

**Two rendering engines are supported, and they are what the conformance claim below is tested against: Blink and WebKit — each for a different thing** (ruling of 2026-09-10). **Blink** carries the automated conformance check: axe-core over every route, in both themes, a violation failing the build. **WebKit** carries the layout check, at the two viewport widths that bind — the narrowest, where overflow is hardest, and the widest at which anything changes. Axe is not run twice: its rules are computed from the accessibility tree and the resolved styles, which is not where the engines differ, while layout is; and a second full engine roughly doubles a job that is worthless if it becomes slow enough to skip. Blink covers Chrome, Edge and every Chromium browser; WebKit covers Safari, and with it *every* browser on iOS, since iOS permits no other engine — so Chrome on an iPhone is WebKit and a Chromium-only check says nothing about any iPhone. Gecko is not supported: no phone or tablet in use here runs it, and no leader has asked for Firefox. Supporting it later is an ordinary decision and not an amendment to this section; claiming iOS works without testing WebKit is what this rule forbids.

### Accessibility

**The web application conforms to WCAG 2.2 Level AA**, with one stated exception, the second sign-in step under 3.3.8 below. This is a requirement, not an aspiration, and the things that make it checkable are in `CLAUDE.md` under Definition of Done.

Level AA rather than A, because Level A omits colour contrast, and contrast is the criterion that decides whether a leader can read an attendance figure on their own phone, in a hall, at fifty. Not AAA: it asks for 7:1 contrast and a reading level this material cannot always meet, and a standard nobody meets is one everybody ignores.

Six criteria are called out, in four groups, because this system's own rules bear on them.

**1.4.3 Contrast, and 1.4.11 Non-text Contrast.** Body text meets 4.5:1 against the background it actually sits on, in both light and dark. 1.4.11 asks 3:1 of three things, and reporting needs all of them: the boundary of a control, the visible states of one such as focus or checked, and any graphical object required to understand content — which is what a chart mark is. A purely decorative rule or divider is exempt, and the palette keeps the decorative and the meaningful apart so that reaching for the wrong one on a form field is a visible mistake. **A control's boundary takes `edge`, never `line`, which is a divider** (ruling of 2026-11-13, decision 0484): the build's contrast check reads the palette and cannot see which token a screen puts on a control, and the *Figures for* and period boxes on CG Attendance, DCC Attendance and Trends had taken `line`.

**2.5.8 Target Size (Minimum).** Interactive targets are at least 24 by 24 CSS pixels. Cell attendance is recorded by a leader tapping down a roster on a phone, often standing up, and a mis-tap here is a wrong attendance record rather than a cosmetic annoyance.

**3.3.8 Accessible Authentication (Minimum).** A password is a cognitive function test, and the criterion permits one only where a mechanism assists the user in completing it. Support for password managers is that mechanism: paste is never blocked, autofill is never obstructed. Section 6 carries the rule and the house decision that goes beyond it, and the one stated exception: the second sign-in step of `ADMIN`, `NETWORK_ADMIN`, `SENIOR_PASTOR` and `REGISTRAR` accounts, where a code typed from another device does not meet 3.3.8.

**2.4.11 Focus Not Obscured (Minimum), and 2.4.7 Focus Visible.** Focus is always visible, and the focused control is never *entirely* hidden behind a sticky header or a dialog. Level AA requires that much; requiring no part of it to be obscured is 2.4.12 at Level AAA, and is not claimed here. This is what makes the keyboard path usable at all, and it cannot be verified from a screenshot.

**Beyond those six, the browser tab names the page (2.4.2 Page Titled)** (ruling of 2026-11-13, decision 0484): the current sidebar item, then the application's name, *Reports – DREAMS*, and *DREAMS* alone on a page that is no item's. A screen reader is then told where a click went, which one title on every page never told it.

Conformance is about whether a person can perceive and operate the interface. It is not a licence to encode meaning in colour: Sections 13, 17 and 19 forbid encoding meeting status, coverage or a leader in colour, and no contrast ratio makes that permissible. One exception is ruled: on the Senior Pastors' *Last 12 months* (`Trends` until decision 0377), and the Admin's on all five figures (decisions 0443 and 0459), green, blue and pink mark the Whole Church and the two Network branches, which grades nothing and is never the only difference (decision 0327), and a Full view leader's own *Last 12 months* takes its Network's blue or pink (decision 0388).

**No palette token is named for a judgement about a person, a Cell, or a figure derived from them.** There is no `success`, `danger` or `warning` token, and none is to be added. A palette that acquires one has settled the question those sections exist to keep open, before any screen is designed, and the name is what spreads: a token is used by whoever writes the next screen, on whatever it seems to fit.

This reaches names, not colour. Colour for structure, hierarchy and legibility is expected (Section 2).

**A form field failing validation may carry a colour, and the token is named `field-invalid`.** It is one token, and it is the only one of its kind.

The name is the whole ruling. `field-invalid` describes the state of an input — this field does not yet hold something the system can accept — and says nothing about the person filling it in or about any figure. `error` and `danger` were rejected for the reason the paragraph above gives: a token is used by whoever writes the next screen, on whatever it seems to fit, and a token called `error` will eventually colour a Cell that reported `NOT_HELD`. `field-` is a prefix that does not travel, because a Cell is not a field.

This is a different question from judging a leader, and it is settled narrowly on purpose. Validation is a statement about an input, made to the person who just typed it, and resolved by them in the next few seconds. Sections 13, 17 and 19 are about durable judgements rendered about other people, and nothing here touches them: no meeting status, no coverage figure, and no leader is ever rendered in `field-invalid`, whatever it would seem to fit.

**`field-invalid` follows the field, not the error code.** Where the form does not render the field the failure names, there is nothing on screen to mark invalid and the message is form-level, carrying no colour.

This is the rule for a case that arises constantly and has an obvious wrong answer. Section 22's error envelope carries `details.field`, and a client that keys the colour on that field alone will paint messages red that point at nothing the reader can fix — a reset link that expired answers `VALIDATION_FAILED` with `field: 'token'`, on a screen whose only input is a new password, and the password is fine. `details.field` is a hint for binding a message to an input; where there is no such input, the hint does not apply and the failure is not a statement that anything was mistyped.

The test is therefore what the message is to the person reading it, which is the same test the name itself was settled on. A failure that is not a refusal of something they typed into the form in front of them carries no colour, whatever code it arrived under. That reaches a server error, a dropped connection, an expired link, and a session that ended while the page was open.

Two constraints come with it, and both are conformance rather than taste:

- It meets **3:1 against the surface behind it** (1.4.11), because the invalid state of a control is exactly the "visible state of a component" that criterion names.
- It is **never the only indicator**. A field in error carries text saying what is wrong, and is associated with that text programmatically. Colour alone fails 1.4.1, and a leader recording attendance in a hall may not see it at all.

There is no native client (Section 2, decision 0424): the phone app is this web application, so this conformance claim covers it on a phone as on a laptop.

### Required from the first write endpoint

These are not deferred. They are cheap to design in and expensive to retrofit, and mobile-shaped usage begins on day one:

- **Client-generated idempotency keys on every write.** A leader recording attendance on an unreliable connection will retry, and a retry must never create a second record.
- **Version checks on every update**, so concurrent writes conflict rather than overwrite (Section 14).
- **Stable identifiers, generatable by the client**, so a record drafted offline keeps its identity when it syncs. A UUID is the general answer and is the shape a Person, a Cell and a request are addressed by — though today the server mints those, and no endpoint yet accepts a client-supplied `id`; this rule is about not foreclosing it. Where the record's identity is already a fact the client holds, that fact is the identifier instead: a Cell meeting is addressed by its scheduled date (Section 13), which is derivable offline from the Cell's schedule, stable, and — unlike a minted UUID — the same value on two devices drafting the same meeting, so it collides where a UUID would silently duplicate. What this rule forbids is an identity only the **server** can supply, which is what *Deferred until required* states at the end of this section.
- **Server-side validation on every sync path.** A client is never trusted to have validated anything.

### Deferred until required

- offline draft storage on the device, with one exception (decision 0345): attendance marks made on a Cell meeting or a DCC Sunday and not yet saved are kept on the device, offered back with a Discard, and sent only when the leader saves. Marks only, for the person signed in, deleted when saved or discarded, when somebody signs out or signs in on the device, and when the server ends the session; they are not offered back after five weeks (decisions 0387 and 0434), about when the week they were for closes, and a mark made against a record that has changed since is not offered back. Leaving with such marks by a link inside the application, or by closing or reloading the tab, asks first
- background sync and queueing
- partial or delta synchronisation

Do not build offline complexity before it is needed. Do not make architectural choices that prevent it — in particular, never let the server assign an identity that the client needed before it could sync. **Building it takes a ruling first** (owner, 2026-11-02, decision 0424): working offline keeps a copy of the application on the phone, which ends Section 22's permission to narrow `/api/v1` in step with the web application, as a native client would, so that ruling restores a stable version before the first offline release. Attendance marks kept on the device (decision 0345) are data, not a copy of the application, and are not that.

**Opened with no connection, the application shows its own offline page** (owner ruling of 2026-11-17, decision 0497), in place of the browser's: the logo and the name, *You're offline*, that unsaved attendance marks are kept on the device, and a *Try again* button; it opens the application by itself once the connection is back. The device keeps that page and its logo and nothing else: no screen of the application, no script of the build and no answer of the API. So this is not working offline, the application still opens the version on the server every time, and Section 22's permission to narrow `/api/v1` is untouched. Only opening a page is answered; a connection lost while a screen is open shows that screen's own notice. A device takes the page the next time the application is opened with a connection, and nobody reinstalls.

---

## 24. Security Baseline

- HTTPS everywhere
- Passwords hashed with a modern password hashing algorithm such as Argon2id or bcrypt
- Short-lived access tokens with a secure refresh strategy, sized for several concurrent devices per account (Section 6)
- Refresh tokens stored hashed, revocable individually and account-wide
- Authenticator secrets for the second sign-in step stored encrypted (AES-256-GCM) under a key held in the environment and never in the database or the repository; the only credential stored in the database that is not hashed (Section 6)
- Server-side authorization
- Database not publicly exposed
- Input validation
- Parameterized queries / safe ORM usage
- Rate limiting, answered `RATE_LIMITED` (Section 22; decision 0344). Each limit counts the requests made to one route within a minute, against the account where the request carries a valid access token and against the address otherwise, including on every route that needs no sign-in. The default is 120 a minute. Ten wrong passwords for one name also pause its sign-in for fifteen minutes (Section 6, decision 0413), and ten wrong second-step codes for one account pause its second step for fifteen (Section 6, decision 0441). Sign-in, the second step and its setup, activation and its username suggestion, setting a password from a reset link, and reading a suggested username or setting one allow 10; asking for a password reset, or an administrator sending one (decision 0393), allows 5; refreshing a session allows 30. A church-wide search (Section 8, decision 0303) is counted separately as well, at 30 a minute per account, and so is the duplicate-candidate lookup (Section 3, decision 0449), at 60
- CORS restrictions
- Secure secrets/environment handling
- Automated backups, daily at minimum, with at least 30 days of retention
- Point-in-time recovery wherever the database host supports it
- A restore tested before go-live, and at least annually thereafter
- Audit logging
- **Least-privilege database credentials, checked when the API starts** (decision 0453). In production the API connects as a login that holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on the tables and the use of their sequences, and **refuses to start** on a superuser; on a login that owns the database, the `public` schema or a table, or can `TRUNCATE` a table, any of which removes rows past Section 5's no-delete rule; on one that can create in `public`; or on one missing access to a table or sequence, which is a grant forgotten after a migration. The server commands that start the application, all but the migrations, are checked the same way. `api/scripts/restricted-login.sql` sets the login up, run once per database, and also gives it every table and sequence a later migration creates, so no grant is made by hand, provided the migrations run as the owner it names. A development machine and the test suite are not checked: they connect as the tables' owner, which is how the suite empties them between cases.
- **A Privacy Notice under the Data Privacy Act of 2012 (RA 10173)** (decision 0412). The sign-in page says DREAMS holds the personal information of the church's members, children among them, and links to `/privacy`, a page open to anyone that says what is kept and not kept, why, who can see it, how it is protected and by which service providers, how long it is kept, the rights the Act gives, and that questions go to Doulos For Christ through doulosforchrist.org. It says the information is used solely by and for Doulos For Christ World Harvest Ministry, and for nothing and nobody else (decision 0495). **Every account holder ticks that they have read it** (decision 0496): at activation, and otherwise once, on a screen the website shows in place of every other as soon as it knows who is signed in, the next time DREAMS opens. The tick is kept as the account, the notice's *Last updated* date and when, in a table whose rows are never changed or removed, and a new date asks every account again. Whoever may see an account on a person's Account box, the Admin or a Network Admin for the accounts they manage, sees there when it was ticked, or that it has not been. A tick records a fact and grants nothing: an account that has not ticked keeps its access to the API. A change to what is kept about a person, who can see it, or who helps run DREAMS updates that page in the same change.
- **Synchronised clocks on every host running the API.** Account-wide revocation compares a token's issued-at against the account's revocation marker, and Section 6 requires both to be stamped by an API process. On more than one instance those are two clocks, and skew moves tokens across the boundary in both directions — admitting a token that should be dead, or refusing a sign-in that should work. Ordinary NTP is sufficient; the requirement is that it is not left to chance. See The instance count, below

### The instance count

**The deployment runs one API instance.** Section 2 makes the API stateless and separately deployable, which is what makes a second one possible; this records that one is running, so that a second is a change something can be checked against rather than a state the system drifts into.

It is load-bearing for exactly one comparison. Account-wide revocation compares a token's issued-at against the account's revocation marker, both stamped by an API process (Section 6). On one instance that is one clock and the comparison is exact, so no tolerance is needed and none is stated. The *ordering* of a sign-in against a revocation still in flight does not depend on this: it is decided by a row lock in the database and by no clock at all.

**A tolerance is deliberately not chosen in advance.** With one instance there is no second host to be skewed against and nothing that would go red if the number were wrong, which is the shape this specification refuses elsewhere — the contrast check, the module graph, the `DateStyle` startup assertion. Any tolerance is also a loosening: it admits tokens near the boundary that an exact comparison refuses, and revocation is the account's own emergency stop.

**What the change introducing a second instance owes**, so the obligation arrives with it rather than being rediscovered:

- a stated maximum tolerated skew, with NTP configured to hold it;
- the revocation comparison made tolerant to that bound in the direction that fails safe — a token near the boundary treated as revoked rather than as live, since refusing a valid session costs a sign-in while admitting a revoked one costs the thing revocation exists for;
- every other cross-instance timestamp comparison in the system found and given the same treatment.

**One comparison is deliberately outside that list, and this is a requirement on the code that implements it rather than a description of code that exists.** The submission window's deadline and close (Sections 9, 13 and 20) are **to be built** so that no tolerance can apply to them: each boundary and the instant a request is judged against it are both read from the database, whose clock every instance shares. It is named here rather than left to the stage that builds it, because a window compared against a host clock would join the list above silently. A comparison that can be moved to the database belongs there rather than in a tolerance.

### The current tree in memory

**The API may hold a copy of the current pastoral tree in memory** (ruling of 2026-10-07, decision 0321). The tree is every open `pastoral_assignments` row, a Network root's included, with no person filtered for being archived or merged, exactly as the walks it replaces read them. It answers three questions only: a person's whole subtree, the leaders above them, and whether one person is within another's subtree. Network membership is not part of it. It is a cache, so Section 2's statelessness holds: any instance can build it from the database.

**What is guaranteed, and what has to fail if it stops being true:**

- **An answer from the copy is never older than the database read it replaces.** Before each answer, the database is asked whether the tree has changed since the copy was built, and the copy is rebuilt first if it has. A change committed by any route, by the tree import, directly in the database or by a `TRUNCATE` is seen by the next answer on every instance.
- **The version never takes a value it has held before**, including after a `TRUNCATE` of its own table, and an absent version never matches a copy. A restore from a backup brings an old version back, so every API instance is restarted after one.
- **The copy holds committed state only.** It and the version it is checked against are read in one snapshot, outside any transaction a request has opened.
- **A tree read inside a transaction reads the database, never the copy**, whether or not a lock was taken first. The lock-then-decide mechanisms in Transaction isolation below are unchanged.
- **Each answer refuses a cycle exactly when the database walk for that question would** (Section 5), and every walk of the copy terminates. A cycle refuses only the answers whose walk reaches it, and no walk from a Network root reaches one.
- **Only the current tree is held.** A walk at an instant, and the placement graph a report uses (Section 20), stay in the database.

How the copy is kept and checked is the code's, reviewed against these tests: an answer from the copy equals the database walk over a varied tree; a change committed on another connection and one made outside the API are each seen by the next answer; a `TRUNCATE` followed by writes that bring the version back to the copy's old count, with no request between, is still seen; a change committed while the copy is being built is not missed; a tree read inside a transaction sees that transaction's own write; and walks over a cycle refuse while both roots' subtree answers do not. Any table the check needs is named in Section 26 with the build and owned by `hierarchy`.

### Backups

Daily is the minimum, and weekly is not acceptable here.

Attendance exists nowhere else. A week of loss is one DCC Sunday and roughly eight hundred Cell meetings (Section 2, Scale), and nobody can reconstruct who was present three weeks ago — leaders will not remember, and the submission window may have closed even if they did (Section 13). Unlike most business data, none of it can be re-derived from another system or a paper trail.

Corruption is also usually noticed late. A bad migration discovered three weeks after it ran needs a restore point from before it, which weekly backups with short retention will not have.

The cost argument does not apply. A church of several thousand people with years of attendance is a small database, and daily backups of it are inexpensive on any host. Point-in-time recovery, standard on managed PostgreSQL, reduces worst-case loss from a day to minutes and should be used where available.

A backup that has never been restored is an assumption. Test one before go-live and annually after, and record that it was done.

This is distinct from the per-migration snapshot required before touching relationship tables (Definition of Done, migration policy). Routine backups cover accidents; migration snapshots cover deliberate schema changes. Both are required.

Do not expose the entire church dataset to the browser and filter it client-side.

### The connection pool, and what shares it

The application connects through a **bounded** connection pool. A bound is required rather than optional: an unbounded pool turns a slow database into an unbounded number of backends, and the failure arrives as the database refusing connections to everything at once.

The bound has a consequence that reaches beyond this section, and it is recorded here because this is where the bound lives. **Any unbounded wait inside a transaction is a liveness hazard**, not merely a slow request: each waiting request holds a connection, and once they exhaust the pool nothing else can obtain one. That is why the person lock in Section 5 is bounded by a timeout, and why any lock wait introduced later must be too.

### Transaction isolation

The application runs at **`READ COMMITTED`**, PostgreSQL's default. It is named here because correctness now depends on it rather than merely tolerating it.

Section 5 requires a Network change and a reassignment to take an advisory lock on the person and then decide — scope, invariant 4, invariant 1, the backdate floor — against what the lock reveals. Under `READ COMMITTED` each statement after the lock takes a fresh snapshot and therefore sees the transaction that held the lock before it. Under `REPEATABLE READ` the snapshot is taken by the transaction's *first* statement, which is the key hashing inside the lock helper and runs before the lock is held: every check after it would then be decided on the state the request arrived with, which is exactly the staleness the lock exists to remove.

Some of those cases would fail loudly rather than silently — where the loser's own assignment row was the one that moved, its update would meet a version committed after its snapshot and raise a serialization failure. The dangerous ones are the cases where nothing the loser writes has changed and only the *decision* is stale: a concurrent move of an intermediate ancestor leaves the actor's scope different and every row this request touches untouched, so it commits, and it commits a write the actor was no longer authorized to make.

**A second dependency arrived with the grant limit in Section 7.** Its two constraint triggers take `FOR NO KEY UPDATE` on the account and then read the other table to decide, which is the same shape one statement further in: under `READ COMMITTED` the read after the lock sees the transaction that held it first, while under `REPEATABLE READ` the whole transaction answers from one snapshot taken before the lock — so the triggers would serialize correctly and then decide on stale reads, and because the two writers touch different tables neither raises a serialization failure to warn anybody.

**A third arrived with the first-Admin bootstrap in Section 6.** It takes a transaction-scoped advisory lock and *then* reads whether any account exists, which is the same shape again — the lock statement is snapshot-taking, so under `REPEATABLE READ` the snapshot would be fixed before the lock is granted and the loser would read a pre-lock `accounts`. It is the least forgiving of the three: there is no unique constraint behind it, so two runs would both create an Admin with nothing raised.

**A fourth arrived with the last-name lock on an add in Section 3** (decision 0401). It takes a transaction-scoped advisory lock and *then* reads the people a duplicate check compares against, the same shape as the bootstrap: under `REPEATABLE READ` the loser would check a population read before the winner committed, and both would be added with nothing raised.

The row lock also requires those trigger functions to be `VOLATILE`, which is their default. That is not a silent dependency: PostgreSQL runs a non-volatile function's statements read-only and refuses a row-locking `SELECT` inside one, so marking them otherwise fails at the lock rather than quietly weakening the rule.

A deployment that changes `default_transaction_isolation` therefore silently removes an authorization guarantee. That is checked rather than assumed.

**One kind of transaction deliberately runs at another level, and it is named here so that the default above stays the only global answer.** A report is computed inside one `READ ONLY` transaction at `REPEATABLE READ` (Section 20, ruling of 2026-09-05), because Section 20's two reconciliation identities require its several reads to cover one population and `READ COMMITTED` gives a fresh snapshot per statement. It is compatible with everything above because it shares none of their shape: the three dependencies named here are all *lock, then decide*, and a reporting transaction takes **no row or advisory lock**, writes nothing, and decides no authorization. **"No lock" would be false and the narrower claim is the one that carries the argument** — a `READ ONLY REPEATABLE READ` transaction holds an `AccessShareLock` on every relation it reads for its whole duration, which conflicts with nothing above and does conflict with DDL, so a long report and a migration must not be run against each other. **The third clause was a fact about the system as it stands and is now a rule** (ruling of 2026-09-06): a report's authorization is decided **before** its transaction opens, on the pooled connection where every other guard in this application decides, so nothing authorizes inside one of these transactions by design rather than by absence. Measuring an actor's reach against the same snapshot a report is computed from would falsify this clause, and is refused for that reason among others — Section 7 carries the rule and the rest of the reasoning. **The first reporting route owes a test that the guard decides before the transaction opens**, stated here rather than beside the route because this clause is what the test protects: a rule with nothing that can fail on it is a wish, which is the standard the mechanism two paragraphs up is already held to. *This paragraph rested the clause on there being no reporting route. That observation is replaced by the rule rather than by a route: none exists yet, and the clause is to hold when one does. A fact a reader would go on trusting after it stopped being true is exactly what this replaces.* **A report is the only exception, and adding a second is an amendment here** rather than a choice made in the module that wants it.

**Stored months may add a lock to a change of a closed month or a Person Merge, and never to a write into the open month** (ruling of 2026-10-06, decision 0320). Section 20 states that as a guarantee with a test, and leaves how the lock is taken to the migration. What a request aborted by a deadlock between two such changes is answered is not settled; `CLAUDE.md` records it as open.

**The liveness probe currently shares that pool**, and answers by reaching the database. So pool exhaustion presents to the platform as a dead process, and the response is a restart that discards the transactions still making progress — turning contention into lost work. Whether the probe should keep sharing the pool, and whether "healthy" should mean "can reach the database", is an operational decision recorded as open in `CLAUDE.md` rather than settled here.

### DateStyle

**`NODE_ENV` is required, and an absent one refuses to start** (ruling of 2026-09-11), alongside `DATABASE_URL` and `JWT_SECRET`. A blank or unrecognised value was always refused; an absent one resolved to `development`, which is the one case this changes. It matters because a resolved value that can differ from the variable is a second way of asking the same question, and the difference is invisible at the point of reading — it produced the wrong guard twice in decision 0236. Requiring the variable makes the two identical, so a decision keyed on the environment may read either. No script in this repository sets it, so a deployment procedure that omits it is told at startup rather than by whatever silently took the development path.

**The application pins `DateStyle` on every connection rather than inheriting it**, in the connection's startup packet, as `ISO, MDY`. It reads the value back when it starts and **refuses to start** unless the pin took effect.

**What it prevents is silent.** The driver parses a `timestamptz` from the text the server sends and expects the ISO output format. Under `SQL`, `Postgres` or `German` it does not fail: it returns **null**. Every `timestamptz` and `timestamp` the API reads then comes back empty — `started_at`, `ended_at`, every effective-dated period and every audit entry — with nothing raised. Section 5's as-of queries, Section 4's backdate floor and Section 20's period boundaries are all built on those columns, so a deployment could pass every test in this repository and still answer "who led this person in March" with nothing at all.

**A `date` column fails differently, and the difference matters.** The OID-1082 parser is overridden so a `date` comes back as the server's raw text rather than as an instant (Section 22, date-only fields). That text is not null under a non-ISO style — it is `15.06.1985`, a well-formed string of the wrong shape, flowing straight into a date-only response field and satisfying every type in its path. So the pin closes two silent failures with different signatures, and the raw-text parser's unstated assumption — that the text is `YYYY-MM-DD` — is what this guarantees.

The setting is deployment-controlled and demonstrably varies: this project's own development server runs `ISO, DMY` rather than PostgreSQL's default `ISO, MDY`, which has been harmless only because both are ISO.

**The startup check is a check on the pin, not on the server.** Once the pin is in place the server's configuration no longer reaches the application, so there is nothing left to assert about it. What the check earns is that the pin cannot be removed, or fail to arrive, without the application refusing to start rather than serving empty dates — and it has a case of its own: a `DATABASE_URL` carrying its own `?options=` supersedes the pool's, so a connection string can discard the pin silently, and this is the only thing that would catch it.

**`DateStyle` and the isolation level above are the same kind of setting, and an earlier version of this section said otherwise.** It claimed isolation must be asserted rather than set because a client cannot set another session's default. That is false: `default_transaction_isolation` is settable in the startup packet by exactly the mechanism used here, verified in one connection against this project's own database. The two are not different in kind, and any argument for pinning one that rests on the other being unpinnable is refutable.

What actually distinguishes them is the failure, not the mechanism. A wrong `DateStyle` corrupts every date silently; a wrong isolation level removes an authorization guarantee that a test asserts and a reviewer can reason about. Whether the isolation level should be pinned here too is a real question this raised, and it is recorded as open rather than answered in passing.

**`MDY` is the input half, and nothing here depends on it** — checked rather than assumed. Migrations carry no date literals; the tree import refuses a birthday that is not ISO; the one rendered instant goes through `to_char` with an explicit format; and every value the driver sends is rendered ISO-8601 before the server parses it. It is *being ISO* that makes those safe rather than their being bound parameters. The input half is pinned for determinism, and the check requires both halves because a partial option is a sign the rest did not arrive as intended.

**Two consequences, neither of them hidden.** The migration runner opens its own connection and does not go through this pool, so it inherits the server's style; nothing it writes is a client-side timestamp, and its one timestamp read raises a `TypeError` on a null rather than continuing quietly, so the gap is real, narrow and self-announcing. And the application now requires a reachable database to *finish starting*, where before the pool was lazy — under an orchestrator a database that is not yet up becomes a failed boot rather than a process that recovers when it appears.

---

## 25. Coding-Agent Rules

When generating or reviewing code for this system:

1. Never bypass server-side pastoral-scope authorization.
2. Never duplicate Person records across ministry modules.
3. Never automatically copy DCC attendance into Cell attendance or vice versa.
4. Never store age as authoritative data; derive it from birthday.
5. Never add civil-status values beyond Single, Married, Widowed unless requirements explicitly change.
6. Never add sex values beyond Male and Female unless requirements explicitly change.
7. Never add Cell categories beyond J12 Kids, Youth, Young Pro, Couple unless requirements explicitly change (J12 Kids added by decision 0431).
8. Never add Cell meeting statuses beyond `HELD`, `RESCHEDULED`, and `NOT_HELD` (Section 1, Principle 8), and never infer `NOT_HELD` from missing data.
9. Never introduce negative/judgmental leader labels or analytics.
10. Never assume one Cell Leader has only one Cell.
11. Never count duplicate people twice when aggregating multiple Cells or branches.
12. Never count descendants as direct leaders.
13. Never use account creation date to determine when someone became a Cell Leader.
14. Never silently overwrite attendance, pastoral assignments, or Cell category history.
15. Never let frontend code be the sole authority for roles, permissions, scope, classifications, or report calculations.
16. Prefer derived reports from normalized source data over manually entered aggregate totals.
17. Keep infrastructure/provider-specific integrations behind adapters/interfaces where practical.
18. Change `/api/v1` only in step with the web application, and add rather than change where either will do (Section 22).
19. Never reuse a pattern from elsewhere in this system without first stating **why it has that shape**, and checking whether the reason holds where it is going.

Rule 19 is the only one here that is about the act of writing rather than about the domain, and it earns its place because it is the mistake this system's own history keeps producing. A guard, an executor threaded through a call chain, a floor over closed rows, a test that holds a lock — each was copied from a working use into a new one where part of the original justification did not carry, and each looked right at the call site.

The check is one sentence and it is answerable: *this had that shape because X; does X hold here?* Three worked examples, all real:

- Section 4's backdate floor reaches closed rows **in either direction** because the trigger it guards selects edges both ways. A reassignment fires a trigger that reads only the row being written, so the reason does not carry and Section 5's term is narrower.
- Passing a database executor down a call chain makes a read honour a caller's transaction — but only for the reads that actually take it. A predicate that reads an account's grants before evaluating scope keeps touching the pool however many executors it is handed.
- A test that holds a lock and asserts a request waits must first *dispatch* the request. The object that represents it is lazy, which the working example next to it handled and the copy did not.

None of these is caught by a type, a constraint or a passing test. The rule is stated because the alternative is finding each one again.

---

## 26. Core Domain Summary

```text
CHURCH
  |
  +-- Men's Network
  +-- Women's Network

PERSON
  |
  +-- Pastoral Assignments -> hierarchical tree
  +-- Optional User Account
  +-- DCC Attendance History -> DCC classification
  +-- Cell Attendance History -> Cell classification
  +-- Cell Leadership Assignments -> 0..many Cells
  +-- Cell Membership -> 0..many Cells
  +-- SUYNL Lessons -> ten; ten of ten is graduation (Section 28)
  +-- Graduations -> Encounter, Life Class, SOL 1, SOL 2, SOL 3 (Section 28)
  +-- Conquest Goals -> four, derived, with a confirmation path for history (Sections 27 and 28)

CELL GROUP
  |
  +-- Cell ID
  +-- Leader
  +-- J12 Kids / Youth / Young Pro / Couple
  +-- Day
  +-- Time
  +-- Members (current & historical)
  +-- Meetings
       +-- Held / Rescheduled / Not Held
       +-- Attendance

REPORTING
  |
  +-- DCC Classification
  +-- DCC Monthly Attendance
  +-- Cell Classification
  +-- Cell Monthly Attendance
  +-- Cell Leaders
  +-- Network Summary
       +-- Overview
       +-- Development
       +-- Generations
       +-- Tree
```

### Required persistent structures

Every structure the rules above depend on. A rule whose structure is missing is a rule that can be implemented in prose and fail in practice, so this list exists to be checked against a migration rather than read.

Shapes are given in the section that owns each rule; this is the index.

| Structure | Owner | Shape in |
| --- | --- | --- |
| `persons` | `people` | Section 3 |
| `person_lifecycle` | `people` | Section 3 |
| `network_assignments` | `networks` | Section 4 |
| `pastoral_assignments` | `hierarchy` | Section 5 |
| `accounts` | `auth` | Section 6 |
| `account_roles` | `auth` | Section 7, How grants are held |
| `capability_grants` | `auth` | Section 7, How grants are held |
| `refresh_tokens` | `auth` | Section 6, Session and token storage |
| `cells` | `cells` | Section 10 |
| `cell_categories` | `cells` | Section 10 |
| `cell_schedules` | `cells` | Section 10 |
| `cell_memberships` | `cells` | Section 10 |
| `cell_leaderships` | `cells` | Section 11 |
| `cell_leadership_requests` | `cells` | Section 10 |
| `cell_leadership_request_members` | `cells` | Section 10, decision 0353 |
| `dcc_events` | `attendance` | Section 9 |
| `dcc_attendance` | `attendance` | Section 9 |
| `cell_meetings` | `attendance` | Section 13 |
| `cell_attendance` | `attendance` | Section 13 |
| `attendance_before_system` | `attendance` | Section 9, decision 0521 |
| `report_snapshots` | `reporting` | Section 20 |
| `report_month_versions` | `reporting` | Section 20 |
| `hierarchy_tree_version` | `hierarchy` | Section 24 |
| `account_tokens` | `auth` | Section 6, Account activation |
| `cell_meeting_changes` | `attendance` | Section 13 |
| `notifications` | `reporting` | Section 13 |
| `audit_log` | `audit` | Section 21 |
| `settings` | `admin` | Section 7, `settings.manage` |
| `idempotency_keys` | shared | Section 22 |
| `conquest_confirmations` | `conquest` | Section 27 |
| `suynl_lessons` | `suynl` | Section 28 |
| `training_graduations` | `training` | Section 28 |
| `encounter_seasons` | `training` | Section 28, decision 0296 |
| `equipping_classes` | `equipping` | Section 29, decision 0499 |
| `equipping_registrations` | `equipping` | Section 29, decision 0499 |
| `equipping_enrollments` | `equipping` | Section 29, decision 0499 |

Eight of these carry history the specification guarantees and would otherwise be built as a column on their parent, losing it silently: `person_lifecycle`, `network_assignments`, `cell_categories`, `cell_schedules`, `cell_memberships`, `conquest_confirmations`, `suynl_lessons`, `training_graduations` — the last three because Sections 27 and 28 supersede a record rather than deleting it, and a column per goal, lesson and school on `persons` would satisfy every sentence of those sections while losing every correction. A column satisfies every sentence about them and cannot answer a question about a past period.

Adding a structure to this list is part of the change that introduces the rule needing it, never a follow-up.

---

## 27. Conquest

Conquest records, for every person under a leader's care, the four G12 goals in ladder order: **Win 3**, **Open a cell**, **Completion of 12**, **Raise 12 leaders** (ruling of 2026-09-16). It is a new module, `conquest`, and it owns one table.

**The read-only tab exists; confirming does not.** Migrations `0017_growth_capabilities.sql` and `0018_growth.sql` added the three `conquest.*` capabilities and created `conquest_confirmations`. `GET /api/v1/conquest/counts` and `GET /api/v1/conquest/people` serve the `Conquest` page, an item of the sidebar of its own (Section 19, decision 0407), showing the four derived goals; nothing writes a confirmation yet, so nothing reads one. Tests are owed by each change that builds a part, and the schema's are in `api/test/database/growth.spec.ts`.

### What each goal means

- **Win 3** — at least three of their direct pastoral disciples each have at least three SUYNL lessons recorded (Section 28, the second ruling of 2026-09-16). It was stated by a leader until SUYNL gave the church a record of what it means.
- **Open a cell** — they hold the earliest leadership of a Cell that an approved `NEW_CELL` request names (Section 10), or of a Cell recorded during initial encoding (Sections 2 and 10), dated the day that leadership began (ruling of 2026-09-18). A handover is not an opening. A Cell recorded at setup already existed, so the records cannot tell whether its first recorded leader opened it or took it over; it counts as opened, and the cost is stated rather than hidden: somebody who took a Cell over before the church was encoded reads as having opened it.
- **Completion of 12** — twelve open pastoral assignments named this person as leader at one instant (Section 5). Every direct disciple counts, whether or not they lead anything; Section 16's *Cell Leaders with 12+ Members* counts a different set and stays a different figure.
- **Raise 12 leaders** — twelve of those direct disciples each qualify as a leader (Section 11, *What "qualifies as a leader" means*).

**Raise 12 leaders is not Section 16's *Leaders with 12+ Direct Leaders*.** Section 16's is a current-state snapshot (Section 3), so it falls when a leader's twelfth leader-disciple closes their Cell; this is a milestone that does not lapse. They are expected to differ, and no reconciliation is owed between them.

**A Cell closed `CREATED_IN_ERROR` does not count toward Open a cell** (ruling of 2026-09-24, decision 0283). That closure says the Cell should never have existed (Section 10), so it is the correction of the record the goal rests on, and it unmakes a goal reached through that Cell as any correction does (*Reached once is reached*, below). A Cell closed for any other reason still counts: it existed and was opened. **Nor does leading such a Cell count toward Raise 12 leaders for any pastoral leader its leader had while leading it** (decision 0286), so the two goals treat it alike.

### All four goals are derived

All four are computed from `cell_leadership_requests`, `cells`, `cell_leaderships`, `pastoral_assignments` and `suynl_lessons` — every one of them either effective-dated or carrying the instant it was filed — so each goal and the date it was first reached are questions the database answers. A leader never ticks one to say it has been reached now; the one exception below is about history the records cannot hold. Section 9 states the rule for classification — do not let leaders maintain by hand what attendance history derives — and decision 0249 applies it here, a tick beside records that answer the same question being free to contradict them.

**`conquest` owns none of those tables and does not query them.** `cells` computes the Cell half, `hierarchy` the pastoral half, `suynl` the lesson half, and `conquest` composes what the three return with its own confirmations — Section 2's ordinary route, and the one it already names for `reporting`. **Win 3's date is computed by `conquest`** (ruling of 2026-09-24, decision 0284). `hierarchy` returns each direct discipling edge with its dates, `suynl` returns the instant each person's third current lesson was filed, and `conquest` finds the earliest instant at which edges to three different disciples are in force, each at or after its disciple's third lesson. **Raise 12 leaders' date is computed by `conquest` the same way** (ruling of 2026-09-24, decision 0285): `cells` returns the periods in which each person was a current Cell Leader (Section 11), leaving out a Cell closed `CREATED_IN_ERROR` (decision 0286), and `conquest` finds the earliest instant at which edges to twelve different disciples are in force, each disciple inside such a period at that instant. At Whole Church the tab's counts read every edge, third-lesson instant and Cell Leader period in the church.

**Win 3 was stated by a leader until 2026-09-16, and is now derived** (Section 28). Nothing records who brought whom, and nothing has been added that does: Section 9's VIP workflow captures the leader a person is *placed under*, which is a different fact, and a *brought by* field on Section 3 is still not added. What SUYNL supplies is not that record but the church's own evidence of discipling one to one — three direct disciples each carrying at least three lessons. **It is a proxy and its two edges are stated rather than hidden**: somebody who won three people placed under another leader reads as not reached, and somebody handed three disciples who did their lessons under a previous leader reads as reached. Both follow from counting placement, which this paragraph has just called a different fact.

**Its date is computed rather than stored**, as the other three goals' dates are: the earliest instant at which three of this person's direct disciples each held three lessons, read from the lesson filing instants and from pastoral assignment history. Materialising it the day the condition first holds was considered and not taken. Section 5 does denormalize where something keeps the copy honest — the root seat carries two triggers for exactly that — and a materialised Win 3 date would have nothing checking it against the rows it was computed from, so the copy could disagree with them permanently and silently. The cost is stated rather than hidden — a later change to what Win 3 means rewrites every date it ever gave, with nothing recording what the old one was.

**A disciple who leaves still counts toward a Win 3 already reached.** Both terms are dated, so an instant in the past is unaffected by who is a disciple today; the milestone rule below arrives here by derivation rather than by exception.

**What a confirmation and a derivation together say about one goal is not settled here.** A `WIN_3` row stating a date, and a derived first-reached instant, can both exist for one person — and since Win 3 became derived that is true of all four goals rather than three. Which the screen shows, whether the earlier wins, whether a confirmation suppresses the derivation, and whether a stated `reached_on` may fall after the encoding date, are recorded as open in `CLAUDE.md`. It is owed by the write endpoint rather than by the screen, because it decides what that endpoint refuses.

### Reached once is reached

**A goal reached stays reached and carries the date it was first reached.** Somebody who reached twelve disciples in March and holds eleven in September has reached Completion of 12, dated March. The current standing is shown beside it — `Reached March 2026 · 11 today` — never instead of it, and never colour-graded (Sections 13, 17 and 19).

**A correction unmakes a reached goal**, and it is not an exception to this rule but what a correction means: withdrawing a confirmation, or a Cell leadership, a pastoral assignment or a SUYNL lesson a derived goal was resting on, says the record was wrong rather than that the person has fallen back (Section 28). So does closing a Cell `CREATED_IN_ERROR` (decisions 0283 and 0286). Whether anything else does is not claimed here. The ground for the rule itself is what the ladder means: a milestone reached is not a level somebody falls out of. Section 3's reproducibility guarantee is not a second ground and is not claimed as one, since Section 3 and Section 16 already provide for a current-state figure that is reproducible for a closed month.

### What a leader confirms

A leader confirms one thing, and it is a dated record naming them: **a goal reached before the church was encoded.** The import fabricates no history (Section 2), so twelve disciples held in 2024 are in no table, and neither are the lessons of somebody discipled in 2019. The leader states it, with the date, and **that date is not the backdating of Section 3** (Section 28, ruling of 2026-09-16) while no report counts these goals by period. Win 3 reaches this path exactly as the other three do, and until SUYNL has been recorded for a while it is the only path there is for most people.

**Nothing is inferred from the rung below.** A person who opened a Cell is not thereby recorded as having won three: no rule of this church requires three before a Cell is opened, so the inference would be only as true as a rule nobody has written. Win 3 is read from SUYNL lessons instead.

**The ladder is displayed in order and never gated.** An out-of-order state is reachable three ways: a Cell opened by somebody against none of whose disciples three lessons are recorded; somebody who took a Cell over reaching rungs three and four while rung two stays permanently false; and a pre-encoding confirmation of a later rung while rung one stands unreached. A refusal could reach only what a leader states, which is the one confirmation above, a goal reached before encoding.

### Who sees Conquest, and who may confirm

Three capabilities, in the shape Section 9 uses for DCC attendance:

- `conquest.view_subtree` — read the goals of anyone in the actor's pastoral subtree. A read capability (Section 7), resolving as of now by the ruling of 2026-09-23, which Section 28 states for all three of this domain's read capabilities at once.
- `conquest.confirm` — confirm and correct for the actor's **own direct disciples**, the obligation following the discipling relationship exactly as a DCC record's responsible leader is the person's direct pastoral leader (Section 9).
- `conquest.confirm_on_behalf` — confirm and correct for a downline leader within the actor's subtree, or for a Network Admin a leader of their Network, recorded as on behalf (Section 14). Without it a leader with no account yet, or one who has left, leaves their disciples with nobody able to file — the gap Section 9 closes by rolling submission up to the nearest upline leader who holds an account.

**Section 14's shape is taken and its ground re-derived** (ruling of 2026-08-23). Attendance rests its responsible leader on being a reporting dimension, which Conquest is not; what carries it here is authorship, which is why the table keeps `confirmed_by` and `recorded_by` apart.

**The two Network roots are reached by neither confirming capability**, being nobody's direct disciple and nobody's downline. They are confirmed for by any actor whose `conquest.confirm` grant is Whole Church, other than the root themselves, as Section 9 puts a root on a checklist — **nobody files or corrects a confirmation about themselves** (ruling of 2026-09-23, decision 0280, which Section 28 states for all three tabs) — and their rows carry no confirming leader: `confirmed_by` is null for a Network root and for nobody else, as `dcc_attendance.responsible_leader_id` is.

**No new scope value is introduced.** "Own direct disciples" is a domain check inside the module, not a scope, and Section 7's scope enumeration is closed — so a Whole Church grant of `conquest.confirm` reaches every direct disciple in the church, and the two Network roots by the rule above, and nobody else.

### Correcting a confirmation

**Unticking requires a reason, and supersedes rather than deletes.** The original is kept and marked corrected, carrying both dates and both names (Section 5, Section 14). **Correcting travels with the capability that filed**, rather than taking one of its own as attendance does (ruling of 2026-09-15): withdrawing a statement needs no authority that making it did not, and an actor who may file for a downline leader and may not withdraw it leaves a statement nobody can take back. A correction is attributed to the confirming leader named on the row, never to the actor who filed it.

Only a stated confirmation is corrected this way. A derived goal that looks wrong is usually wrong because a Cell leadership, a pastoral assignment or a SUYNL lesson is wrong, and is corrected there — the third since Win 3 became derived (Section 28), on the `SUYNL` tab under `suynl.confirm`. **It is not claimed that every derived goal has such a record to correct.** Where Open a cell rests on an approved `NEW_CELL` request, Section 10 makes that decision final — its remedy for one approved in error being to close the Cell `CREATED_IN_ERROR` rather than to rewrite the decision, and that closure takes the goal with it (decision 0283).

### Conquest is not a period report

**Conquest figures are never reported by period** (Sections 18 and 20). The four counts, one at the head of each of its tabs since decision 0489, and on the Senior Pastors' screens each root's 12 broken down by the same count (decision 0494), are the whole of its aggregate view, and they are shown on Conquest's own page, an item of the sidebar (decision 0407), no longer also under `Reports` (decision 0292): read only and as of now.

**Those counts have a stated population.** Each is `COUNT(DISTINCT person_id)` over exactly the people the screen lists — every current Person the actor's `conquest.view_subtree` grant reaches **at the scope that grant carries**, but one outside the pastoral tree (Section 5, decision 0339) and, **where every grant of it the actor holds is over their own subtree, the actor themself** (ruling of 2026-11-10, decision 0466, stated in Section 28), resolved as things stand **now**, the screen naming no period — of those who have reached that goal. It is stated as the grant's reach rather than as a subtree walk because an administrator outside the pastoral structure has no subtree and Section 5 provides for one. A count filters this tab's own list to the people behind it, a search beside it also finding a reader no count covers (decision 0466). Nothing is attributed to a leader or compared across scopes, but on the two Senior Pastors' screens (decision 0494): there each tab's box counts the Network chosen, the whole church under *Both*, or the branch of the leader opened, and each row of its tables counts one branch as it stands now, the leader and everyone beneath them in the tree. **A figure asked for at a scope the actor does not hold, or for a past period, is governed by Section 20 and not by this section**, and is recorded as open in `CLAUDE.md`; the Senior Pastors' tables of decision 0494 are defined above and are not such a figure.

Section 16 counts two conditions closely related to these rungs and identical to neither: *Leaders with 12+ Direct Leaders*, and *New Cell Leaders*, which counts a first **qualifying** leadership in a period and so counts a leader who took a Cell over after the church was encoded, whom Open a cell does not. A Reports block would put near-identical counts in front of one leader with nothing saying which question each answers. Whether Conquest counts should replace Section 16's, sit beside them, or stay separate is a reporting decision and is not taken here; they are kept separate, on Conquest's own page (decisions 0292 and 0407), until Network Summary is built.

**A per-leader breakdown of goals reached is not built, by this section's choice rather than by a prohibition.** The figure it would carry — how many goals somebody else's people reached — reads as a standing whatever its order, and Section 13's list of what a dashboard may not do reaches at least as far as a side-by-side comparison of leaders who do not oversee one another. Whether it would be permitted is therefore not claimed either way.

### Where it appears

Conquest is an item of the sidebar of its own, for holders of `conquest.view_subtree` at Whole Church, by default the Admin and the two Senior Pastors (decision 0407), and for a Network Admin (decision 0469), placed as Section 19 places it, and it carries the four counts and the people a leader cares for. **It is four tabs, one per goal, in ladder order** (ruling of 2026-11-14, decision 0489): *Win 3*, *Open a Cell*, *Completion of 12* and *Raise 12 Leaders*, two by two on a phone and one row from a laptop, opening on *Win 3*, the address's `goal` naming the tab. Each shows one box with how many have reached its goal, read and not pressed, then everyone the reader oversees with their progress on that goal alone; the cards that narrowed the list to those who had reached a goal, and each row's count of goals reached out of four, are withdrawn. A tab keeps the search and *Only my disciples*. *(It was given its own sidebar item by the ruling of 2026-09-16 and became a tab by the second ruling of that day.)* **Where the confirmation above is filed, that page carrying no save bar now that every goal is derived, is recorded as open in `CLAUDE.md`** (Section 28). **A person who has reached all four carried a plain label rather than an accented tag** while the page showed all four (until decision 0489): a tag shown only to those who reached everything colours a person by a figure derived from their records (Sections 17 and 19). **The table is ordered by name**, which is this section's choice; a progress ordering offered later would be bound by Sections 13 and 17 as any other is. **On the two Senior Pastors' screens each tab opens on the reader's own Network's 12** (ruling of 2026-11-15, decision 0494): a Men · Women · Both switch under the box, the reader's own Network first and chosen, as on `People` (decision 0490); then one table per root in the Network chosen, one row per Primary with their own progress on the tab's goal, how many in their branch, themselves and everyone beneath them, have reached it, and how many people the branch holds, closed by the root's own row and a *Total* of the two; then one *Others* line, where it is not 0, for whoever the box counts beneath no root, so the rows, each root's own row and *Others* add up to the box. A leader opened has their branch counted in the box. A name with people beneath them opens that leader's 12 in the same shape, keeping the tab and the Network, and the way back goes up one level at a time (decision 0491). A search or *Only my disciples* shows the list as before. The tables are read from `GET /api/v1/conquest/branches`, under `conquest.view_subtree` at Whole Church only and as of now; the Admin and a Network Admin keep the list.

### Structure

```text
conquest_confirmations
- id
- person_id            the person the goal is about
- goal                 WIN_3 | OPEN_A_CELL | COMPLETION_OF_12 | RAISE_12_LEADERS
- reached_on           date, required: when the leader states the goal was reached
- confirmed_by         the Person whose statement this is — the confirming leader;
                       null only for a Network root, who has none (Sections 5 and 9)
- recorded_by          the Account that filed it; differs from confirmed_by where filed on behalf
- confirmed_at
- superseded_at        nullable, null while current
- corrected_by         nullable, the Account that corrected it
- correction_reason    nullable, required where superseded_at is set
```

**A row states only that a goal was reached.** Nothing records that one was not; a person with no row for a goal has not had it confirmed.

**A correction is recorded on the row it corrects, and a reason lives in one place.** Unticking stamps `superseded_at`, `corrected_by` and `correction_reason` on the current row, which stops being current; the actor column is named `corrected_by` rather than `superseded_by` deliberately, because Sections 9 and 13 give `superseded_by` a different meaning — the replacing row, never an actor — and one identifier carrying two meanings across the five tables that use it is what a migration written from this section would get wrong; a replacement answer is a new row, and a retraction leaves none, the goal reading as unconfirmed again.

A partial unique index over rows where `superseded_at` is null: one current row per person and goal — partial uniqueness over live rows, as Section 5 uses for an active pastoral assignment. **A row is never deleted and the migration owes the trigger that refuses it** (Section 28, which states the same for its two tables), and `superseded_at`, `corrected_by` and `correction_reason` are set together or not at all, as a CHECK constraint rather than as a convention.

A derived goal has no row at all unless a leader confirmed it.

**An archived or merged Person is not listed and is given no row** (decision 0279, which Section 28 states for all three tabs).

Writes obey Section 22: they are idempotent, they carry `Idempotency-Key`, and each records its completion inside the transaction that performs it.

### What Section 21 records

`conquest_goal.confirmed` and `conquest_goal.corrected`, each naming the **Person** the goal is about as its target, with the goal and the dates in `before` and `after`, the reason on a correction, and — where it was filed for a downline leader — the confirming leader alongside the actor, as one entry rather than two (Section 21). The target is the Person because the goal is a fact about them, and because Section 7 resolves a person target through the person.

---

## 28. Growth

`Growth` records the discipleship pathway a person has travelled: the **SUYNL** lessons they have done, the **Encounter** and the four schools they have graduated from, and the Conquest goals of Section 27 (the second ruling of 2026-09-16). It is a sidebar item with two tabs, `SUYNL` and `Training`, and behind it are two modules, `suynl` and `training`, each owning its own table; `Conquest` is an item of its own beside it (decision 0407), behind which is the `conquest` module.

**The tables, the capabilities, the routes and the two tabs exist.** Migrations `0017_growth_capabilities.sql` and `0018_growth.sql` added the six `suynl.*` and `training.*` capabilities and created `suynl_lessons` and `training_graduations`, `/api/v1/suynl` and `/api/v1/training` each carry a list, its counts and a save, and `web/app/(app)/growth` carries the `SUYNL` and `Training` tabs. Tests are owed by each change that builds a part, and the schema's are in `api/test/database/growth.spec.ts`.

**`Growth` is the label on a sidebar item and never a module.** Section 2 names a module for what it owns, and these are three domains with different records, different correction rules and different capabilities; they are grouped because a leader asks about them in one sitting, not because they are one thing. A `growth` module owning all three tables would be a module named after a screen.

### The pathway

SUYNL, then the LC Party, then Life Class, whose fifth lesson is the Encounter, then SOL 1, SOL 2, SOL 3 (ruling of 2026-09-26, decision 0295).

- **SUYNL** (Start Up Your New Life) — ten lessons, taken one to one. Recorded lesson by lesson.
- **The LC Party** (Life Class Party) — held before Life Class lesson 1, and not itself a lesson. Some join here before finishing SUYNL, where their leader judges them ready.
- **Life Class** — nine lessons: new life, healing, freedom, a personal relationship with Christ, for a believer established in faith and ready for discipleship.
- **The Encounter** — lesson 5 of Life Class, a three-day weekend the church calls the **Encounter God Weekend** (ruling of 2026-10-06, decision 0319), held in the first week of April, August and December. Recorded as its own graduation, and first of the five because it is attended before Life Class is completed. The months are the church's calendar, and nothing refuses a graduation dated otherwise.
- **SOL 1** (School of Leaders 1) — biblical foundations and family: a disciple rooted in doctrine and godly living.
- **SOL 2** (School of Leaders 2) — vision, intercession, evangelism and ministry: a disciple reaching, praying for and caring for people.
- **SOL 3** (School of Leaders 3) — leadership, cell ministry and multiplication: a trained leader ready to lead and develop other disciples.

So there are four schools, Life Class and SOL 1 to 3, with the Encounter inside Life Class. Together they run from a personal foundation in Christ to leadership and disciple-making.

**The order is displayed and never enforced** for these graduations. No rule of this church makes one step a condition of the next, so there is nothing for a refusal to refuse. **Registering for Life Class is the exception, and it warns rather than refuses** (decision 0499): SUYNL lessons 1 to 4 are one of its requirements, read and shown when somebody is registered, and a person not meeting it is registered with exception and a reason (Section 29). An eligibility gate on the Encounter — four SUYNL lessons first — was considered while the screens were drawn and withdrawn, because the church applies none; the Life Class requirement brings it back in another shape, at Life Class rather than at the Encounter, and as a warning rather than a refusal (decision 0499, point 8). **Registering for SOL 1, SOL 2 or SOL 3 warns the same way** (owner, 2026-11-20, decision 0501): the level before it passed is one of its requirements, so it too is a condition displayed and not enforced, once built.

**Only SUYNL is recorded lesson by lesson, and that is a recording decision rather than a claim about the materials.** Life Class also runs to nine lessons and is recorded here as a single graduation. An enrolment application planned elsewhere was to own enrolment and lesson progress for the schools; **that application is Section 29's `equipping` module** (decision 0499), and it records enrolment here rather than elsewhere, so the two records the sentence warned of are one. **Since decision 0509 the school files the Encounter and Life Class**: a posted Passed files Life Class and the Encounter attended files the Encounter, each marked *From the school*, and only the Admin ticks either, for somebody who finished before the school, which reads *Before the school* (Section 29). **Each SOL level joins them once a Coordinator opens a class of it** (decision 0514, point 13; decisions 0516 and 0517, point 1), a cancelled class not counting: a posted *Passed* files that level the same way, and from then only the Admin ticks it. Leaders tick SOL 1 to 3 until the school runs each level.

### SUYNL

Ten lessons, numbered 1 to 10. A leader records a lesson once it has been done.

**A lesson tick carries the day it was filed, and no date is stated.** What a stated date would buy is a lesson's real day where a leader knows it. What it would cost is a second date to keep honest: Section 27's derivation would have to read the stated day rather than the instant the row already holds, and nothing would keep the two in step for the lessons where a leader states one and not the others. The day is the Asia/Manila date of `confirmed_at` (Section 20), derived rather than stored.

The cost is that a lesson done long before it was recorded carries the later day, and it is accepted: SUYNL is being recorded from the pilot forward, and history the records cannot hold is confirmed under Section 27 rather than invented here.

**Graduation is ten of ten, and is not itself recorded.** A person has graduated SUYNL when ten current lesson rows exist for them, and the day they graduated is the day the tenth was filed. **Only current rows ever count, at every instant** — a lesson corrected away never counted, which is what a correction says, so a graduation and a Win 3 date both move when one is withdrawn. A graduation tick beside the ten lessons would be free to contradict them, which is the argument Section 9 makes for classification and decision 0249 applied to a goal.

**A person who has graduated collapses to one line** on the screen, carrying the date and a `Correct` action, rather than ten boxes nobody will tick again.

### Encounter seasons

**The Encounter's dates are recorded, not derived** (ruling of 2026-09-26, decision 0296). An administrator keeps a list of seasons, three a year. Each has a **Men's Encounter Weekend**, for men only, and a **Women's Encounter Weekend**, for women only (decision 0319), usually a week apart, each recorded as the day its weekend starts; and an **LC Party** before each, one for men and one for women.

**Each LC Party is at least five weeks before its own weekend** — the party, then Life Class lessons 1 to 4 a week apart, then the Encounter as lesson 5. One left empty is exactly five weeks before, and nothing limits how early a party may be. The rule is a constraint on `encounter_seasons` as well as a refusal naming the field.

**Only a Whole Church `settings.manage` holder adds or changes a season**, every change audited with its previous and new values (Sections 7 and 21), and anyone who reads SUYNL reads them — **each reader their own Network's weekend and LC Party, and a Whole Church reader both**, the API sending only that half, and a reader in no Network neither. Nothing deletes a season, and two may not hold the same weekend. The list is under `Growth`, on the Training tab, and the SUYNL tab under `Reports` shows the next season and links to it; **the dates are set on the Admin's Settings tab and nowhere else** (ruling of 2026-11-02, decision 0425), where an administrator's link from the SUYNL tab leads. The editor was first under `Reports`, which §19 forbids, and then beside the list under `Growth`.

### Getting ready for the Encounter

**The SUYNL tab under `Reports` counts who is getting ready for the next LC Party** (ruling of 2026-09-26, decision 0297), read under `suynl.view_subtree` as of now. The two Senior Pastors have no SUYNL tab and see no Encounter seasons (decisions 0326 and 0327, Section 19). **A person is counted** when they are current, hold at least one current SUYNL lesson, and hold no current Encounter or Life Class graduation — somebody already there is past the LC Party, so they are left out of every column. The columns are Graduated (ten of ten) (decision 0319), 7–9 lessons and 1–6 lessons, and People is the three added up.

**The rows are the reader's direct disciples**, or those of a leader they opened, each counting their branch now, themselves included, then the reader or that leader alone, then the total. On the reader's own table the reader is counted only where they are counted on the SUYNL list (decision 0466, Section 28), so for a reader who sees only their own branch that row is not sent. A Whole Church reader's rows are the two roots' branches, named by the pastor with their Network beside (decision 0294), with a line for anybody counted in neither. The rows, that line and the total add up. Rows are in first-name order (decision 0359), or Network order, never by a figure.

**The next season is shown as four steps**: from ten weeks before the weekend, the LC Party, Life Class lessons 1 to 4 from the week after it, and the Encounter. The ten weeks are a reminder and refuse nothing.

### Training

Five graduations: `ENCOUNTER`, `LIFE_CLASS`, `SOL_1`, `SOL_2`, `SOL_3`. Each is filed by a leader and each is a dated record naming them.

**Nothing here is derived, and that is not an exception to Section 27's rule.** No enrolment, class, lesson or attendance record exists for these schools, so there is nothing to derive from. The rule refuses a tick that duplicates a record; where no record exists, a leader asking their people and recording the answer is the only source there is.

**A graduation carries a date where the leader knows it and none where they do not.** This is Section 3's own reason for its *Not given yet* tick: a mandatory field somebody cannot fill gets filled with a fiction, and leaders will be asking about graduations from years back. The consequence is stated on the screen rather than hidden — any figure counting graduations within a period counts only the dated rows.

**A person who has not graduated has no row.**

### A graduation confers no leadership

SOL 3 is called Leadership and graduating it makes nobody a leader. Section 11 is amended rather than glossed: it said there is "no graduation status", and this section creates one.

**A graduation is a record that somebody completed a school, or attended the Encounter.** It confers no leadership, no role, no capability, no place in any leader count, and no authorization anywhere (Section 1, Principle 3). Leadership is still earned by leading a Cell, and Section 11's definition of qualifying as a leader is untouched. The church has SOL 3 graduates who lead no Cell, which is why the sentence had to be amended rather than read narrowly.

### Why a graduation date is not backdating

**Stating a past graduation date does not require `records.backdate_effective_date`, and a leader may state one** (owner ruling, the second of 2026-09-16). The same answer reaches Section 27's pre-encoding `reached_on`.

**It is a ruling and not a deduction, which is stated because two attempts to derive it failed.** Section 7 lists what that capability reaches and says the list is "not a rule from which the next item can be derived"; and one item on it — amending attendance after its week has closed — carries no effective date at all, so the capability's reach is not bounded by what an effective date is either. So the specification settles neither that a graduation date falls inside the capability nor that it falls outside, and **whether that list is a rule or an enumeration is recorded as open in `CLAUDE.md`**. What the owner ruled is that the confirming leader states the date: leaders are being asked about graduations from years back, and the alternative leaves the church's own history unrecordable by the people who know it.

**The ruling carries a condition, and the condition is a trigger.** It holds only while no report counts these by period. The first report that does moves such a date into the class Section 3 protects — one that rewrites totals already reported — and who may state one is open again. That is recorded as a Stop Condition.

### Who sees Growth, and who may file

Six capabilities, three for each of the two modules this section introduces, in the shape Section 9 uses for DCC attendance and Section 27 for Conquest:

- `suynl.view_subtree` and `training.view_subtree` — read the lessons and graduations of anyone in the actor's pastoral subtree. Read capabilities (Section 7).
- `training.confirm` — file and correct for the actor's **own direct disciples**, the obligation following the discipling relationship as a DCC record's responsible leader does (Section 9).
- `suynl.confirm` — file and correct for **the people whose DCC the actor records**, by Section 9's submitter rule (ruling of 2026-10-07, decision 0322): their direct disciples, and the people of a leader beneath them who holds no account, the two Network roots excepted (below).
- `suynl.confirm_on_behalf` and `training.confirm_on_behalf` — file and correct for a downline leader within the actor's subtree, or for a Network Admin a leader of their Network, recorded as on behalf (Section 14). Without `training.confirm_on_behalf` a leader with no account yet, or one who has left, leaves their disciples' graduations with nobody able to file. `suynl.confirm_on_behalf` is Admin's, and a Network Admin's across their own Network, by default (Section 7, decisions 0322 and 0469).

**Each module carries its own three, and a grant of one reaches nothing in another.** The tabs sit together on one screen and are three records; an administrator who wants a leader to record lessons and not graduations must be able to say so.

**The separation is of the records and not of everything derivable from them.** A holder of `conquest.view_subtree` alone reads Win 3, and so learns that three of a person's disciples each carry three lessons — a fact about rows they hold no `suynl.view_subtree` over; and a holder of `suynl.view_subtree` alone learns, from who SUYNL's readiness table leaves out, that a person holds a current Encounter or Life Class graduation. Nothing leaves the reach of the grant that returned it, the derived fact being about people inside the Conquest grant's own scope, and it is stated here because the sentence above would otherwise read as a completeness it does not have. **One Conquest fact does go to a reader without the Conquest grant**: the school is handed whether a person's Win 3 is reached, and only that, under `equipping.manage`, when the person registers for SOL 1 (decision 0501, point 18, and decision 0514, point 5).

**The two Network roots are reached by neither confirming capability**, being nobody's direct disciple and nobody's downline. They are filed for by any actor whose `suynl.confirm` or `training.confirm` grant is Whole Church, other than the root themselves, as Section 9 puts a root on a checklist. **Nobody files or corrects a SUYNL lesson, a graduation or a Conquest confirmation about themselves** (ruling of 2026-09-23, decision 0280): a write naming the actor's own Person is refused whatever their grant, and their own row is shown without boxes. **A graduation the school files is not filing about oneself** (owner, 2026-11-23, decision 0509 point 9), even where the account whose action files it is the student's own: the school's record is the evidence, not their say. Their rows carry no confirming leader: `confirmed_by` is null for a Network root, and for a graduation the school filed (decision 0509), and for nobody else.

**No new scope value is introduced.** "Own direct disciples" and "whose DCC the actor records" are domain checks inside each module, not scopes, and Section 7's scope enumeration is closed.

**The read capabilities of this section and of Section 27 resolve as of now** (ruling of 2026-09-23) — `suynl.view_subtree` and `training.view_subtree` here, `conquest.view_subtree` there — taking Section 7's default rather than joining its closed list of three that resolve as of the period being viewed. These screens name no period and the counts are stated as of now, so there is no period to resolve at.

**What it forecloses, rather than what it changes.** Nothing behaves differently today: an undated viewing request asks about now under either reading (Section 7), and nothing here names a period. What the ruling settles is that a route which later does name one cannot inherit a dated resolution from this class — it would need Section 7's closed list amended, and its own ruling.

### Correcting

**Unticking requires a reason, and supersedes rather than deletes.** The original is kept and marked corrected, carrying both dates and both names (Section 5, Section 14). **Correcting travels with the capability that filed**, as it does in Section 27: withdrawing a statement needs no authority that making it did not. A correction is attributed to the confirming leader named on the row, never to the actor who filed it.

**A save made against a view that has since changed is refused** (ruling of 2026-09-24, decision 0282). Each change names the row it was made against, or none; where that row is no longer current, nothing is saved and the first such line is named, as a `VERSION_CONFLICT` carrying `submitted_row` and `current_row` in the places of Section 22's two versions. A change that already agrees with what is stored writes nothing and conflicts with nothing.

**A correction moves whatever derives from it.** Correcting away one of a person's ten SUYNL lessons takes their graduation with it; correcting one that took a disciple to three takes them out of a leader's Win 3, and moves the date that goal was first reached or removes it (Section 27). That is right rather than regrettable: the correction says the tick was wrong, and a derived figure follows the records it derives from.

### Growth is not a period report

**Growth figures are never reported by period** (Sections 18 and 20). The counts at the head of the `SUYNL` and `Training` tabs are the whole of their aggregate view, and `Reports` shows the same counts on tabs of its own (decision 0292): the same routes, capabilities and populations, read only and as of now.

**Those counts have a stated population.** Each is `COUNT(DISTINCT person_id)` over exactly the people the tab lists — every current Person the actor's `suynl.view_subtree` or `training.view_subtree` grant reaches **at the scope that grant carries**, but one outside the pastoral tree (Section 5, decision 0339) and the reader in the case below, resolved as things stand **now**, the screen naming no period — of those who have reached that step. **SUYNL has two cards — Not started and In progress (one to nine lessons) — which add up to everyone still to finish; Training has one per graduation, which overlap, and one for people with none yet** (ruling of 2026-09-24, decision 0281; SUYNL's Graduated card hidden by the ruling of 2026-10-23, decision 0386). A SUYNL graduate is reached by a search, to correct a lesson, and the counts route still returns how many have graduated. **A count filters this tab's own list to the people behind it, a search beside it also finding a reader no count covers (decision 0466)**, which Section 27's four also do. **The SUYNL and Training lists open on the people still to finish** — short of ten lessons, or of all five graduations — and Training adds a line saying how many are left out and a way to show everyone, which SUYNL does not (decision 0386); a card, a search or "Only my disciples" shows whoever it names, and the counts still cover everyone listed but a reader a search finds (ruling of 2026-09-24, decision 0287; decision 0466). **"Only my disciples" is offered only where it would narrow the list** (ruling of 2026-10-22, decision 0384): the SUYNL and Training counts also give how many of the people listed are other than the reader and the reader's direct disciples. That figure is counted as the tab's total is, over the same population, and is not a card and filters nothing; where it is zero the screen leaves the toggle out, and it keeps it while the toggle is on. Nothing is ranked or compared across scopes (Sections 13, 17 and 19), and nothing is colour-graded. The one attribution to a leader is the readiness table's rows, each a branch as it stands now.

**A reader who sees only their own branch is not one of the people in their care** (ruling of 2026-11-10, decision 0466). Where every grant of a tab's viewing capability the reader holds is over their own subtree, and one of them includes the reader, the SUYNL, Training and Conquest counts and the list they open on leave the reader out, as My People counts the people beneath the reader. Nobody files their own records (decision 0280), so counting the reader put them in their own *Not started*, one more than My People showed. They are still listed and counted by every leader above them. **A search by name or Member ID still finds the reader** (owner, 2026-11-10), so their own person page, which finds its Growth row by Member ID, keeps it; "Only my disciples" never lists them, and a card chosen beside a search narrows the same set the search runs over. **A reader holding any wider grant of the capability is counted as before**, a Whole Church or Network total being a total of everyone in that scope that must not change with who reads it. The readiness table follows the same population: on the reader's own table their own row is not sent, and the rows and the total still add up; a leader they open keeps their own row.

The screen says the counts are as of now, never "this year". A Reports block counting them by period would make them period figures, which is the trigger the date ruling above turns on, and Section 16 defines no metric these duplicate.

**A figure asked for at a scope the actor does not hold, or for a past period, is governed by Section 20 and not by this section**, exactly as Section 27 says of its own four, and is recorded as open in `CLAUDE.md`.

### Where it appears

`Growth` takes the sidebar position the first ruling of 2026-09-16 gave `Conquest`, after `Cells` (Section 19). The sidebar stays short, a seventh item being more than the phone's bottom bar was drawn for at the narrowest width Section 23's layout check runs at — the width that section calls the one where overflow is hardest.

`SUYNL` and `Training` each carry their own draft and save bar — a batch of ticks, discarded or saved together — because the two are different records with different correction rules. **The `Conquest` page has neither**, every one of its four goals being derived since Win 3 became so. Section 27 keeps one confirmation that a leader still files, for history the records cannot hold; **where it is filed, now that the tab carries no save bar, is recorded as open in `CLAUDE.md`**.

### What SUYNL gives Section 27

**Win 3 is derived from SUYNL lessons**, which is the amendment this section makes to Section 27: a person has won three when at least three of their direct pastoral disciples each have at least three SUYNL lessons recorded. Section 27 states what follows from it, including the date it was first reached.

### Structure

```text
suynl_lessons
- id
- person_id
- lesson               1 to 10
- confirmed_by         the Person whose statement this is — the confirming leader;
                       null only for a Network root, who has none (Sections 5 and 9)
- recorded_by          the Account that filed it; differs from confirmed_by where filed on behalf
- confirmed_at         when it was filed; its Asia/Manila date is the day the tick carries
- superseded_at        nullable, null while current
- corrected_by         nullable, the Account that corrected it
- correction_reason    nullable, required where superseded_at is set
```

```text
training_graduations
- id
- person_id
- program              ENCOUNTER | LIFE_CLASS | SOL_1 | SOL_2 | SOL_3
- graduated_on         date, nullable — the day the leader states, null where they do not know it
- confirmed_by         as above; null only for a Network root
- recorded_by
- confirmed_at
- superseded_at        nullable, null while current
- corrected_by         nullable
- correction_reason    nullable, required where superseded_at is set
```

One partial unique index on each, over rows where `superseded_at` is null: one current row per person and lesson, and one per person and program — partial uniqueness over live rows, as Section 5 uses for an active pastoral assignment. On each, `superseded_at`, `corrected_by` and `correction_reason` are set together or not at all, as a CHECK constraint rather than as a convention.

**A row of either table is never deleted, and the migration that creates them owes the trigger that refuses it.** Section 5 refuses deletion on the tables holding history and names its own by their effective dating; these two hold history and are superseded-dated instead, so the obligation is stated here rather than left to inference. Section 27's `conquest_confirmations` is the third table in that position and is covered by this sentence. A correction supersedes; nothing removes a row.

**`corrected_by` carries the name it does for Section 27's reason.** Sections 9 and 13 give `superseded_by` a different meaning — the replacing row, never an actor — and one identifier meaning two things across five tables is what a migration written from these sections would get wrong. A retraction leaves no replacement: the lesson or the graduation reads as unrecorded again.

Writes obey Section 22: they are idempotent, they carry `Idempotency-Key`, and each records its completion inside the transaction that performs it.

**A Person who is archived, or whose record was absorbed by a merge, is not listed on the `SUYNL` or `Training` tab or the `Conquest` page and is given no row** (ruling of 2026-09-23, decision 0279). A write naming one is refused, a correction included: an archived Person is restored to `CURRENT` first, as Section 5 requires before a reassignment, and a merge is irreversible, so a new record names the surviving Person (Section 5). Lifecycle is read as things stand now, as the tabs are. What they already have is kept, and the counts above count current people only. **A survivor inherits an absorbed record's rows** (decision 0408): they show and count for the record kept, a lesson or graduation on both counting once on the earlier date, and unticking one withdraws it on every record of the person. The school files nothing for an archived or merged record, and nothing where the person's records already hold that graduation (decision 0509).

### What Section 21 records

`suynl_lesson.confirmed`, `suynl_lesson.corrected`, `training_graduation.confirmed` and `training_graduation.corrected`, each naming the **Person** the record is about as its target, with the lesson or the program and the dates in `before` and `after`, the reason on a correction, and — where it was filed for a downline leader — the confirming leader alongside the actor, as one entry rather than two (Section 21).

## 29. Equipping

`Equipping` is the church's school (owner rulings of 2026-11-17, decision 0499), behind which is the `equipping` module, owning `equipping_classes`, `equipping_registrations` and `equipping_enrollments` (migration `0050_equipping.sql`), and `equipping_class_guides` and `equipping_guide_students` (migration `0052_equipping_guides.sql`), and `equipping_lessons`, `equipping_marks`, `equipping_make_ups` and `equipping_lesson_date_changes` (migration `0053_equipping_attendance.sql`), and `equipping_encounter_enrollments` and `equipping_encounter_attendance` (migration `0054_equipping_encounter.sql`), and `equipping_class_checks`, `equipping_class_postings` and `equipping_final_grades` (migration `0055_equipping_final_grades.sql`, its posted *Not yet* gaining `passed_later_at` and `passed_later_by` in `0056_training_from_school.sql`, and a grade `joins_at_lesson_6` and an enrollment `carried_from_enrollment_id` in `0058_equipping_join_lesson_6.sql`), and `equipping_class_corrections`, with a class's cancellation on its own row (migration `0057_equipping_class_cancel.sql`), and `equipping_grade_changes` with the view `equipping_current_grades` (migration `0059_equipping_grade_changes.sql`), and `equipping_items_brought`, `equipping_quizzes`, `equipping_quiz_tries` and `equipping_books` (migration `0061_equipping_sol_register.sql`), its posted grades counting up to ten lessons from `0062_equipping_sol_final_grades.sql`. It writes Training's graduations only through `TrainingService` (Section 2). Built so far, for **Life Class** alone: **Registration** and **Enrollment**, the Coordinator's classes, their Teachers and their Guides, **the Teacher's attendance and make-ups**, a leader's cards of their people in the school, a Guide's line naming who missed the last two lessons, **the Encounter's enrollment and attendance**, **final grades, checked and posted**, **Training's Encounter and Life Class graduations filed from the school**, and **a class corrected or cancelled before it begins**, **a student's earlier tries**, **joining a later class at Lesson 6**, and **a lesson changed after posting by the Admin** (decisions 0501, 0502, 0503, 0504, 0505, 0507, 0508, 0509, 0510, 0511, 0512 and 0513); and for **SOL 1**, **its Coordinator, its classes, its registration, its enrollment, its register and its final grades, with SOL 1 filed in Training from the school, the Admin's change of a SOL grade after posting, and a leader's SOL 1 card** (decision 0514); and for **SOL 2** and **SOL 3**, **the same, each filed in Training from the school** (decisions 0516 and 0517). **Every level is built** (owner rulings of 2026-11-18 to 2026-11-20, decision 0501, of 2026-11-24, decision 0514, and of 2026-11-27, decisions 0516 and 0517), set out under *The school beyond enrollment* below.

### The school's lists

**Every list of people in `Equipping` is ordered by last name, then first name, then Member ID, and shows each name last name first in its name column** (owner rulings of 2026-11-25, decision 0515), *Aquino, Tomas R.*, the middle name as its initial (decision 0375) and a title before the given name (decision 0271), never compared: *Registration*, *Enrollment*'s students and *Ready to enroll*, a class's students and Guides on *Classes*, the Teacher's register, *Attendance so far* and *Make-ups still owed*, the *Encounter* lists and *Final Grades*, **and any list the school adds later**. It is the one exception to Section 22's first-name order (decision 0359), and it takes both halves together, because a list sorted by surname and shown first name first reads as no order at all. **Final Grades runs straight from A to Z**, its grade pills still picking out who needs a look. *Registration*, paged by the database, joins `persons` onto `equipping_registrations` for the key and carries it in its cursor (Sections 2 and 22). A sentence, a dialog's title, or a Cell leader's or Guide's column shows a name as everywhere else; a leader's own cards of their people in the school keep decision 0359's order, and the person searches keep the directory's.

### Who

**`equipping.manage`, at Whole Church only, guards every route but the Coordinator's and a class's attendance.** The Admin holds it by default, and so does the **Registrar**, a role of its own given by the Admin, which holds that capability and nothing else and is **held alone**, partial unique indexes over `account_roles` pairing it with each of the other four as `NETWORK_ADMIN` is paired. A Registrar's screens are `EQUIPPING`: `Registration`, `Enrollment`, `Encounter` and `Final Grades` in the sidebar, and in the bottom tab bar on a phone (owner, 2026-11-18; `Encounter` by decision 0507, `Final Grades` by decision 0508), and no other item; the Admin has one `Equipping` item whose tabs they are. A Registrar signs in with the second step and holds the seven-day session, as an Admin does (Section 6; the owner, 2026-11-17 and 2026-11-18), because the school reads church-wide records, minors' birthdays among them; and only the Admin reads a Registrar's Person, which answers `NOT_FOUND` to a Network Admin and a Senior Pastor as to anybody else (below). The person picker searches the church and is **bounded and recorded as a church-wide search is** (Section 8, decision 0303), four fields a row. What the module reads of a person it reads through the owning modules (Section 2), so the role holds no read capability of theirs.

**The Coordinator's routes are guarded by `equipping.coordinate`** (decision 0501, built): opening a class, naming its Teacher, the week check, the Teacher search and *Classes*, correcting a class's day, time, place and first lesson and cancelling a class (decision 0510), and naming and removing a class's Guides, swapping a student's Guide and the Guide search. The Admin holds it, and a Leader holds it only with *Life Class Coordinator* ticked (Section 7). The Registrar no longer opens a class or searches for a Teacher. **A level is carried on the tick** (decision 0514): the capability names no level, and every one of these routes that names a class, an enrollment or a level refuses one of a level the actor does not tick (Section 7), the Admin coordinating every level; the Teacher search names no level, a Teacher's conditions being the same at every level. The Admin's Accounts tab heads with a *Coordinators* list, one row a level the school runs and each name linking to that person's Account view, and *Classes* names the level's other Coordinators (*Life Class, which you coordinate with Teofilo Ramos*).

**A class's attendance and make-ups are guarded by `equipping.class`** (decision 0503, built): the classes the actor teaches or guides, a class's register, saving a lesson and recording a make-up. Every Leader and Senior Pastor holds it over themselves and the Admin at Whole Church, and the school narrows it to the class (Section 7).

**The Registrar account is a Person record of its own, and in no count of people** (owner, 2026-11-18, replacing the two accounts tied to one Person chosen the day before). The Admin creates it with the record, by a form of its own, as the form giving `NETWORK_ADMIN` does (Section 7), under the person's real name, and the account row reads *Registrar account* under the name. Like a Network Admin's record it is outside the pastoral tree: refused, `INVARIANT_VIOLATION`, as the subject or the leader of a pastoral assignment and as a Cell's leader or member, so it has no disciples and no DCC line and is in no count of people (decision 0339). The ordinary account form does not give the role. A leader who also runs the school has two records, their own and the Registrar account's; the duplicate check names the one to the other when the Registrar record is made, and the Admin goes on deliberately. **Archiving the Registrar record disables its account**, and the archive does not offer keeping it; archiving their own record leaves the Registrar account as it is, and the Admin disables it separately. That archiving sentence follows the recommendation below rather than the owner's words. **It is the one exception to one Person record per individual** (Section 1; owner, 2026-11-18): **a merge is refused while either record holds a Registrar account** (`EQUIPPING_ACCOUNT`), in either direction. **Only the Admin finds it**: every people search and picker leaves it out for anybody not holding `ADMIN`, a Network Admin and a Senior Pastor included, and its page and pastoral path answer `NOT_FOUND` to them where their scope would otherwise admit it, a reader outside that scope being refused as for anybody else (decision 0390). **To the school it does not exist for the Admin either**, being an account's record and never somebody signed up for a class: the Equipping person picker leaves it out, and the registration form, registering and naming it a class's Teacher answer `NOT_FOUND` (owner, 2026-11-18). The Admin's search rows mark it *Registrar account* (owner, 2026-11-18: "only the accounts of equipping is visible in super admin search"). **Section 3's duplicate check leaves it out the same way** (owner, 2026-11-18): for anybody not holding `ADMIN` it is neither listed nor withheld as a line naming nobody (decision 0405), and adding or editing a Person is never asked about it, because the person's own record beside it is no duplicate and still catches a real one; the Admin's check lists it and asks about it as about anybody else.

**Archiving a Person closes their open place in the school** (decision 0499, point 12: the recommendation shown to the owner on 2026-11-18, which they left standing without ruling on it): in the archive's own transaction their open enrollment ends `ARCHIVED` and their registration is cancelled with the reason *Archived*, each kept and audited. A Teacher who is archived stays recorded on their class, and who teaches after that is settled with Faculty. Enrolling and moving refuse an archived or merged Person, as registering does (Sections 3 and 6). **A merge is refused while the duplicate holds an open registration** (`IN_THE_SCHOOL`), so one human never holds two places in one level and term; the Registrar cancels it first. **Each person opened on the registration form is recorded** as a full-record read is (Section 8, decision 0414), since it carries the birthday and the attendance figures.

### Registration

**A registration is a Person, a level and a term.** The Person is chosen from the system and current; a term is Term 1, 2 or 3 of a year; one registration per Person, level and term, a cancelled one aside (an index). No money is recorded.

**Life Class has six requirements.** Four are read from the records when the person is picked, each as things stand now:

- **Has a leader**: an open pastoral assignment (Section 5).
- **Regular in a Cell Group**: five or more Cell meetings attended, Section 12's ladder, counted as the person's own page counts them, the meetings before the system included (decision 0521).
- **Regular in DCC**: five or more Sundays, Section 9's ladder, the Sundays before the system included (decision 0521).
- **SUYNL, lessons 1 to 4**: a current row for each of lessons 1, 2, 3 and 4, whatever other lessons are recorded (Section 28; the owner, 2026-11-18, replacing any five).

Two are ticked by the Registrar after asking the person's leader: **has a physical Bible** and **has the Life Class Manual** (the owner withdrew a third, consistent in devotion, on 2026-11-18). Both are always required, and the row records who registered and when.

**A record requirement not met warns rather than refuses.** The Registrar says why they are registered anyway, which is then required; the row keeps the requirements not met and the reason, a constraint refusing one without the other, and reads *Registered with exception*. Nobody reviews it afterwards and no screen shows the reason (owner, 2026-11-28, decision 0518, withdrawing decision 0499's review by the Admin). A merged record's attendance and lessons count for the record kept (Section 3).

**The registration form says where it stands in words** (ruling of 2026-11-20, decision 0500): the person's name on its own line with the Member ID and leader under it, *Requirements* with how many are not met beside it and *Not met* beside each ✗, a missing birthday in a box saying who to ask, and the two ticks as boxes under *Ask …, then tick*. On a phone its title bar's × is the way out and *Cancel* is not shown.

**A registration is never deleted.** It is *Registered*, *Registered with exception*, *Enrolled* while an enrollment of it is open, or *Cancelled* with a reason, which is refused while it is in a class.

### Enrollment

**A class is a level in a term**, with a name unique in its term, a day and time, a place, its first lesson, a Teacher, and an Encounter season (Section 28). **The Teacher may be named after the class is opened** (decision 0501, built): until then *Classes* reads *Not named yet*, and naming one shows whether the class fits their week, a clash with their own Cell under the two-hour rule warning and never refusing. **The Teacher is a current Cell Leader in the tree** (owner, 2026-11-18): an open leadership of an `ACTIVE` Cell (Section 11) and an open pastoral assignment, a Network root's included (Section 5). Opening a class refuses anybody else as `INVARIANT_VIOLATION`, and the Teacher search lists only them, which the owner accepted although it tells its user who leads a Cell (owner, 2026-11-18); since decision 0501 that search is the Coordinator's. **The rule binds when a class is opened**: a Teacher who later stops leading a Cell, or whose assignment ends, keeps the class they were named to (owner, 2026-11-18). **It records who runs it, which is the church for now**: each Primary running classes for the people in their care is the owner's plan, and the column is what lets it be turned on. Weekly grades were dropped (owner, 2026-11-19); the Teacher gains their own access with attendance, below.

**A class is corrected until its first lesson is saved, and cancelled while it has no students** (owner rulings of 2026-11-23, decision 0510). The Coordinator corrects its day, time, place and first lesson on *Edit*, under *When and where*, until any lesson of it is saved, lessons being dated from the first; afterwards the box says why and a correction is refused `INVARIANT_VIOLATION`. Each correction keeps the four values it replaced in `equipping_class_corrections`, with who and when, and is audited as `equipping_class.corrected`; one that changes nothing writes nothing, the Teacher's week is checked again and a clash warns, never refusing, and students already enrolled stay. **A class is cancelled, never deleted**, and only while no enrollment of it is open and no lesson is saved, a student who moved or was withdrawn having left it; otherwise *Edit* says why it is not offered and the API refuses `INVARIANT_VIOLATION`. Cancelling asks first, naming the class and saying it cannot be reopened, takes a reason of up to 500 characters, and keeps when, by whom and why, audited as `equipping_class.cancelled`. **A cancelled class is final**: nothing is added or changed on it, no Teacher, Guide, student, lesson or correction, and no second cancellation, the database refusing each as the API does; **cancelling closes the Guides still named on it** at that instant, recorded as removed by whoever cancelled and named in the audit entry, the database refusing a cancellation while one is named, and the Teacher stays named as history (owner, 2026-11-23); and a class wanted after all is opened again as a new one, which may carry the same name, a name being unique among a term's classes that are not cancelled. It shows only under *Classes*'s *Status: Cancelled*, with its date and reason, never under *All*, and on no Registrar's, Teacher's or Guide's screen.

**Enrolling places several registrations in one class at once, all or none**, each of the class's level and term, not cancelled and in no class, and two checks are never overridden:

- **a birthday is recorded**; and
- **the person is 14 on the first day of their own Network's Encounter weekend** in the class's season (owner, 2026-11-19: "14 by the first day", replacing 15). The Encounter is Life Class lesson 5 (decision 0295), so this is where its age is checked.

**One class per person, level and term**, an index on the open enrollment. A person is **moved** to another class of the same level and term, the two checks made again against its season, or **withdrawn** with a reason; an enrollment that ends is kept, with when and why. Nothing in the three tables is deleted, nor is a row’s person, level, term, registration or class rewritten, nor a cancellation or an ending undone, a trigger refusing each; nobody is placed in a class on a cancelled registration. A move closes one enrollment and opens another on the same registration, so what later steps record hangs on the registration and carries with a move (the owner’s “Move keeps grades”).

**The people ready to enroll are a table, and on a phone a card each** (owner, 2026-11-18): the name beside its tick box, or with the reason the person cannot be enrolled under it and no box, then their leader, their age at the Encounter and how they registered. **Each class is a button of two lines** (owner, 2026-11-18): its name, then its day, its time as said aloud and how many are enrolled, as in *Tue 7:00 pm · 1 enrolled*. **Those who can be enrolled come first**, with the Enroll button under them, and those who cannot after, under *Can't enroll yet*, each reason saying what is missing; where more than one can be enrolled one control ticks them all, and a saved Enroll names whom it placed (owner, 2026-11-18). **Move and Withdraw are buttons that say what they do** (owner, 2026-11-18): the move dialog saying that the registration and what was recorded carry and the two checks are made again, the withdraw dialog saying that the person goes back to those ready to enroll, that the withdrawal is kept and cannot be undone, and that taking them off Life Class for the term is cancelling the registration.

### The school beyond enrollment

Ruled by decision 0501 (owner, 2026-11-18 to 2026-11-20). **Built so far: the Coordinator's classes, Teachers and Guides**, sharing out and *Swap* included, **and the Teacher's attendance and make-ups with the class's register** (decision 0503), **a leader's cards of their people in the school** (decision 0504), **a Guide's line naming who missed two in a row** (decision 0505), **the Encounter's enrollment and attendance** (decision 0507), **final grades, checked and posted** (decision 0508), **and a lesson changed after posting by the Admin** (decision 0513), with the steps the first paragraph of this section names; the rest is **not built**, and each paragraph becomes true of the application with the step that builds it. The capabilities and checks carrying it are written into Section 7 with the first of those steps, and what each step keeps of a change, the original and corrected values and who made it (Principle 12), and what it writes to Section 21's log, with that step.

**A Level Coordinator for each level, for the whole church.** Life Class, SOL 1, SOL 2 and SOL 3 each have one, a member of the pastoral tree on their own Leader account, ticked for that level by the Admin as *Approves Cells* is (Section 7) and offered, as that is, only on a Full view account (owner, 2026-11-20), looking after their own level's classes only; a class holds men and women together. **The Coordinator opens a class and names its Teacher and Guides**; naming a Teacher names a clash with their own Cell meeting under the two-hour rule (decision 0392), and **the clash warns, the Coordinator being free to save, and names that Cell's day and time** (owner, 2026-11-20), a disclosure of when a Cell outside the Coordinator's scope meets that the owner accepted so they can see why it clashes. **Each check is recorded under the Audit Log's *Lookups* and held to thirty a minute per account**, as a church-wide search is (decision 0303; owner, 2026-11-20), so asking about every Cell Leader in turn leaves a trace and is slow. The Admin keeps every Registrar and Coordinator step.

**The Teacher records attendance and make-ups, and nothing else.** **A Guide follows up their own students and sees only them**, read only, with a line naming any who missed two weeks in a row: **absent at the class's last two saved lessons in lesson order, any the register marks before they joined (decision 0503) and the Encounter left out, and neither made up yet**, a make-up taking them off it (owner, 2026-11-22, decision 0505), with each one's Cell leader, drawn only while somebody is on it; the Teacher and the Coordinator see the whole class, and a Guide never records. **A Guide is the same sex as their students**, the class staying mixed, and **one level ahead**: SOL 1 passed to guide Life Class, SOL 2 passed to guide SOL 1 or Life Class, SOL 3 passed to guide any level below it; **SOL 3 is guided by a SOL 3 graduate with at least three of their own direct disciples each leading an `ACTIVE` Cell now**, not anyone further down their tree (owner, 2026-11-20). A pass from before the school counts. The Teacher's and a Guide's conditions are checked when they are named, **the Guide search listing only those who qualify and naming anybody else refused** (owner, 2026-11-20), and they keep the class if one stops holding. Any member of the tree meeting them may be named, with no approval first.

**A class holds 30, more allowed with a reason the enrollment keeps**, in every level. Enrollment works both ways: several ticked into the class shown, or *Choose a class* on one person, listing every class of the level with its places (*28 of 30*) and whether it fits the person's Cell and DCC, a full class staying listed as *Full · going over 30 needs a reason*. **DREAMS shares the students among the Guides, separately for each sex**, and the Coordinator may swap one to another Guide of the same sex; the class says how many Guides each sex needs, and a short class never stops enrolling. **A student enrolled later joins the Guide of their sex who has the fewest**, or reads *No Guide yet* while none of their sex is named (owner, 2026-11-20). **Naming a Guide takes nobody from another Guide**: only students with no Guide are shared out, and the Coordinator moves the rest with *Swap* (owner, 2026-11-20). A student's own Cell leader may be their Guide (owner, 2026-11-20). **A pairing ends when the student's enrollment does**, moved, withdrawn or archived, at the enrollment's instant and recorded as ended for that reason; **an archived Guide keeps the students they have and takes no new ones**, sharing out and *Swap* passing them over; and **a sex corrected after pairing leaves the pairing for the Coordinator to swap**, the student's line saying their Guide is not the same sex (decision 0502, owner rulings of 2026-11-20). The database holds the first: an ended enrollment closes its pairing whichever path ends it, no pairing opens on an ended enrollment or with a removed Guide, and a Guide is removed only once none of their pairings is open (migration 0052). The archived-Guide rule is the service's alone, archival being `people`'s (Section 2). In Life Class a Guide has 3 or 4, except with 1, 2 or 5 students: the students of one sex divided by 3, the remainder dropped, at least one Guide, each of the one or two left over joining a different group, so 7 is 4 and 3; and as the owner gave them, 1 or 2 students have one Guide and 5 have two, 3 and 2. It is fixed at 3 for now, no setting being built until a table for 4 is decided (owner, 2026-11-20). In SOL 1 to 3 a Guide has up to 5: as few Guides as possible, none above 5, the groups as even as they can be, so 6 is 3 and 3, and 11 is 4, 4 and 3.

**The Teacher ticks who came, and anyone not ticked is saved Absent**, each student shown with their Cell leader and Guide, and a line above Save naming who will be saved absent with their Cell leaders. **The Teacher and the Coordinator see the Cell leader of every student of their own class, and a Guide of each of their own students, whatever branch or Network**, a Cell association Section 8 otherwise withholds, accepted by the owner so the leader to tell of an absence is known (2026-11-20), and shown on the class's own pages alone. The register is a row a student and a column a lesson, ✓ came, ✗ absent, M made up, – not yet, with a total such as *3 of 4*, never colour alone. **A week keeps Cell attendance's timing** (decisions 0387 and 0434): the Teacher corrects a ✓ or ✗ while it is open, the Admin after it closes, and the Coordinator sees the weeks not recorded. **A make-up is M with its date**, the Teacher having played Bishop Oriel's recorded teaching of that lesson; DREAMS stores no video. **The Teacher may record a make-up until the term's final grades are posted, even after its week has closed.** After posting, every change needs a reason and the Admin.

**A lesson is dated weekly from the class's first lesson, and the Teacher may change the date when saving** (owner, 2026-11-20, decision 0503). Lesson *n* is expected *n* − 1 weeks after the first, the Encounter taking lesson 5's week; an unrecorded lesson reads *Not yet*, *Today*, *To record*, *Late* or *Not recorded* by its expected date, on the timing above. A saved lesson carries the day the class met, on or after the first lesson and not after today, and its week is that day's; saving it needs both weeks open, the one it stood in (for a lesson never recorded, its expected date's) and the one it moves to, or it is the Admin's with a reason. A save that changes nothing writes nothing, and a save made against a stale copy is refused `VERSION_CONFLICT`. **Make-ups are recorded from *Make-ups still owed*** (decision 0503), one row an absence not yet made up, the date falling between the missed lesson's and today; a later date for the same make-up corrects it, and a student later marked as having come no longer owes it, any make-up of it closed. A mark or make-up corrected is closed and a new one opened, a changed date is kept with the date it changed from and any reason, nothing is deleted, and a make-up stands only on a current absence, a mark saying the student came being refused while a make-up of that lesson is current (migration 0053). A lesson's date may not move past a make-up already recorded for it. The Admin's reason for a closed week is kept on every mark the save writes and in its audit entry. **Who records is `equipping.class`'s** (Section 7): the Teacher their own class while its week is open, the Admin any class and a closed week; a Coordinator reads the register and a Guide their own students, neither recording.

**A student who joined after a lesson is not saved Absent for it, and a moved student keeps their marks** (owner, 2026-11-20, decision 0503). **The day a student joined is the day they were enrolled, unless the Admin enrolled them as in the class from its first lesson** (decision 0524): for a class that began meeting before it was entered here, *In the class from: Its first lesson* on Enrollment puts the student in the class from the first moment, Manila time, of its first lesson, so no lesson is before they joined, and from then on the class's first lesson is not corrected to a day before the one they joined, a correction to a later day in between included; back as far as that day stays allowed. It is the Admin's alone by owner ruling, checked as `records.backdate_effective_date` at Whole Church, with a reason; the Registrar is not offered it. It is refused for a class whose first lesson is not before today, for somebody joining at Lesson 6, and for somebody with an enrollment this term that ended on or after a lesson its class has saved; a lesson that class saves afterwards leaves the enrollment as it is (owner, 2026-12-06). *Today* stays the default, and a student already enrolled is not changed to it. LC101 of Term 3, 2026 was corrected once by script before this existed, its make-ups of lessons held before enrollment becoming *came* (decision 0524, point 1). A lesson the class held before the day the student joined, with nothing recorded for it in an earlier class, reads ○ *before they joined* on the register, is listed under *Make-ups still owed* as held before they joined, and is **not counted as an absence**; the student is not ticked for it, ticking them is refused, and the database admits its make-up with no absence behind it. A student moved from another class keeps the marks that class saved, lesson by lesson, shown with its name; a lesson missed there is made up from the new class and recorded against the lesson where it was missed. **One class at a time** (owner, 2026-11-21): a save writes marks in its own class only, and a moved student's register reads each lesson from their current class's mark first and from the class they moved from only where the current class has none. So a lesson missed in the earlier class **counts as attended if they are ticked in the new class's lesson**, the earlier absence and any make-up of it staying recorded and not counted, with no Admin needed where the earlier week has closed; left unticked, nothing is written and the earlier absence reads; unticking after a tick makes them absent in the new class and the lesson is owed again; and a lesson they came to there is not marked again. **A lesson's date corrected to before a student joined removes their mark for it** (owner, 2026-11-21): closed and kept, the lesson becomes one held before they joined, and the earlier class's mark for it, with its make-up, reads again. This reaches the students in the class; a mark in a class a student has since left stays as that class recorded it. **A make-up of a lesson held before they joined carries with a move** (owner, 2026-11-21): recorded in the earlier class with no mark behind it, it reads in the new class as an earlier mark does, made up and not owed again, and recorded again from the new class it corrects that make-up rather than adding a second; where the earlier class later moves that lesson to on or after the day the student joined it, the make-up still reads as made up and is not changed from the new class. Where a student has been in more than one earlier class, the earlier class is the one they moved from last, an enrollment in a class they left and came back to included. **A Senior Pastor named a Teacher records the class as a Leader does**, and naming a Teacher with no account, or one not activated or disabled, warns the Coordinator that they cannot record, never refusing (owner, 2026-11-20).

**Life Class has nine lessons, the fifth the Encounter (ENC)** (decision 0295), and every one is completed, a missed one made up. Lessons 1 to 4 decide the Encounter: one or two missed are made up before it, three or more mean the student cannot go and repeats Life Class. At most three absences in all, every one made up. Over that after the Encounter, the student keeps L1 to L4 and the Encounter and joins a later class at Lesson 6. **The Encounter has its own enrollment, by the Registrar**: after L4 a list for each Network's weekend reads *Cleared*, *Needs make-up* or *Can't go*; the Registrar enrolls those who completed lessons 1 to 4, up to two made up, and are 14 by its first day, and records who attended, which is the ENC column. A student who misses it keeps attending L6 to L9 and graduates after a later Encounter, repeating nothing. **Built as the Registrar's *Encounter*** (owner, 2026-11-22, decision 0507), one Network's weekend at a time, under `equipping.manage` at Whole Church: a class lists nobody until it has saved lesson 4, and is named as waiting; *Can't go* is three or more of lessons 1 to 4 missed, no birthday, or under 14 on the first day, a lesson held before the student joined never counting among the three, being owed as a make-up (owner, 2026-11-22); *Needs make-up* is one or two missed and not made up, a lesson held before joining not made up, or a saved lesson with no mark; only *Cleared* is enrolled, several at once all or nobody, until the weekend's first day, when who came is recorded instead for the students the page lists, anyone listed and not ticked not attended and a correction keeping the row it corrects. A person attends one Encounter, refused in words and by the database as a backstop; a student who missed it, or one of an earlier season never enrolled once their weekend has begun, or one who left a weekend's list before who came was saved (owner, 2026-11-22), is listed for a later weekend; and the page opens on the earliest season whose weekend is no more than two weeks past. Who came is the register's ENC column, ✓ or ✗, on the class's page and a leader's cards. **Came files the Encounter's Training graduation from the school, dated the weekend, and a correction to not attended withdraws it** (decision 0509); a tick from before the school is left as it is.

**SOL 1 is built in four steps** (owner rulings of 2026-11-24, decision 0514), and the first is built: *Registration*, *Enrollment* and *Classes* carry a **Level picker beside the Term**, *Registration*'s with how many are registered for each level and *Classes*'s listing only the levels the reader coordinates and drawn for more than one; **a SOL 1 class names no Encounter weekend** (`equipping_classes_encounter_by_level`, migration 0060) and takes nobody at Lesson 6; **registering for SOL 1 reads Life Class passed, and Win 3 or three disciples, from the records, and *Has the SOL 1 Manual* is its third requirement**, ticked by the Registrar in its own row with the day and, left unticked, a requirement not met that the reason must cover (`equipping_registrations_sol_1_manual_unmet`), with no Bible tick, each level's requirement codes held to that level (`equipping_registrations_unmet_known`), and the Registration list a number, the name, the leader of the Cell the person attends now and short labels for the birthday and the status, what was not met and the reason staying on the registration and off the list (decision 0518); **SOL 1's Win 3 requirement is met by Win 3 or by three direct disciples now** (owner rulings of 2026-11-25), the row reading *Win 3, or 3 disciples* and, not met, *Not met · needs Win 3, or 3 disciples under them in DREAMS*, and **neither count is shown**: the Registrar never learns how many of the person's disciples carry three SUYNL lessons, a figure Conquest shows to those who hold `conquest.view_subtree` (Section 27), nor how many disciples the person has, and Conquest hands the school whether Win 3 is reached and nothing more; **a birthday stops nobody enrolling in SOL 1**, SOL having no Encounter, so its list has no age column; each class reads *1 of 30 enrolled*; and a SOL 1 Guide has passed SOL 2, up to 5 a Guide. **The second step builds the register** (decision 0514, points 8 to 10, and the owner's rulings of 2026-11-26): tabs *L1* to *L10* and *Quiz and book*; *Memory verse* and *Devotional* ticked with each lesson for whoever came, each with a box ticking everyone, and *At make-up* in their place for somebody absent, whose two are ticked with the make-up; *Verses and devotionals still owed*, listing what is owed from a lesson whose week has closed or a make-up recorded without it, ticked there until final grades are posted with no *late* mark, and **a tick made by mistake unticked** under *Brought late*, closed and kept, what it covered owed again; *Quiz and book*, the quiz's number of items entered once and fixed once the first score is recorded, each try's score kept, **a retake only after a failed try**, never past the third and none after a pass, and *Book read*, **the Teacher recording and correcting the quiz and the book until posting**, **any try's score correctable**, a corrected score keeping the one it replaces and a try corrected to a pass leaving every later try kept and not counted; and *Record so far*, with *Verses* and *Devotionals* out of ten, *Quiz*, *Book* and *Still missing*. A SOL class is among a Teacher's and a Guide's classes, and the Coordinator's *Classes* shows its lesson line (migration `0061_equipping_sol_register.sql`). **The third step builds the grades** (decision 0514, points 11 to 13, and the owner's ruling of 2026-11-26): a SOL grade is its checklist, *Why* naming every check not met, the absences first, even over the absence limit (owner, 2026-11-26), and *Final Grades* shows *Attendance*, *Verses*, *Devotionals*, *Quiz* and *Book* beside it, with a *Level* picker and no *Not yet*; anything owed when posted is *Not passed*; a posted *Passed* files SOL 1 *From the school*, which nobody changes; and **once a Coordinator opens a SOL 1 class, only the Admin ticks SOL 1**, for somebody who finished before the school, a class cancelled before it began never having opened (migration `0062_equipping_sol_final_grades.sql`). **The Admin changes a SOL grade after posting** (owner rulings of 2026-11-26) in Life Class's dialog with *What to change* first (a lesson's attendance, memory verse or devotional, a quiz score, or *Book read*), **recorded wrongly being its only reason**: what it says happened, happened on or before the day the class was posted, only a quiz try already recorded is corrected, a correction to a lesson's attendance keeps its verse and devotional as recorded unless it makes the lesson *Absent*, and what was still owed then, a try never recorded included, is a retake (migration `0063_equipping_sol_grade_changes.sql`). **A leader's SOL 1 card** leads with what is still missing and never shows the quiz score: the quiz reads *passed*, *not yet passed* or *not yet*, and no score reaches a leader. **Nothing is missing before it is due** (owner, 2026-11-27): a verse or devotional is missing once its lesson's week has closed, or from a make-up recorded without it, as the Teacher's list counts it, a lesson not attended reads *make-up* at once, and the quiz and the book, due only at posting, stay on the card's last line rather than in *Still missing*.

**SOL 2 is ruled for building in two steps** (owner rulings of 2026-11-27, decision 0516): signing up first, then the school itself, its classes included, with SOL 3 after it rather than with it. **Only the Admin ticks SOL 2 once its first class opens**, as for SOL 1: leaders tick it on the Training tab until then, and from then on only the Admin ticks or corrects a *Before the school* SOL 2, with a reason, a posted *Passed* filing it *From the school*. **The SOL 2 book is one book**: the *Has the SOL 2 book* the Registrar ticks at sign-up is the book the student reads to pass, the form saying it is the tuition, paid outside DREAMS. **The first step is built**: *Registration*, *Enrollment* and *Classes* offer SOL 2 on the Level picker, the Register form reads SOL 1 passed and a Cell led now and ticks the book, the Admin ticks *SOL 2 Coordinator* on the Account view and the *Coordinators* list carries SOL 2, and a SOL 2 Guide has passed SOL 3. No SOL 2 class opened between the two steps (owner ruling of 2026-11-27, decision 0516 point 4), *Classes* and the database refusing one. **The second step is built too** (migration `0065_equipping_sol_2_school.sql`): a SOL 2 class opens and enrolls as a SOL 1 class does, its register, quiz and book, final grades and change after posting are SOL 1's, a posted *Passed* files SOL 2 *From the school*, and once a SOL 2 class has opened, a cancelled one not counting, leaders no longer tick SOL 2, the Training tab saying so; a leader's *SOL 2* tab carries SOL 1's card.

**SOL 3 is ruled for building in one step** (owner rulings of 2026-11-27, decision 0517), as SOL 2 was built, its level, Coordinator, requirements and Guide condition added to what SOL 2 built, so no SOL 3 class opens before its register and final grades exist. **Only the Admin ticks SOL 3 once its first class opens**, as for SOL 1 and SOL 2, a cancelled class not counting; once all three SOL levels are the school's, a leader ticks nothing on the Training tab. **The SOL 3 book is one book**: the *Has the SOL 3 book* the Registrar ticks at sign-up is the book the student reads to pass, the form saying it is the tuition, paid outside DREAMS. **It is built** (migration `0066_equipping_sol_3.sql`): *Registration*, *Enrollment*, *Classes* and *Final Grades* carry a *SOL 3* pill, the Register form reads SOL 2 passed, a Cell led now and **12 disciples now**, the twelve never shown as a count, and ticks the book, the Admin ticks *SOL 3 Coordinator*, a SOL 3 class's register, grades and Training are SOL 1's, and the Guide search lists only a SOL 3 graduate with three Cell Leaders among their own disciples, saying so.

**SOL 1, SOL 2 and SOL 3 run as Life Class does, with ten weekly lessons and nothing else.** At most three absences, each made up; a fourth repeats the level. Their grade is a checklist with no points: the attendance rule met, all ten memory verses recited, all ten devotionals handed in, the quiz passed and the book read, the Teacher recording each and the lesson page saying what each student still owes. The quiz passes at 70%, with two retakes before final grades, every score kept. To enroll, SOL 1 needs Life Class passed, Win 3 as Conquest derives it (Section 27) **or three direct disciples in DREAMS now**, counted on open pastoral assignments (owner ruling of 2026-11-25, decision 0514; Win 3 itself keeps its meaning), and *Has SOL 1 manual* ticked by the Registrar with the date; SOL 2 needs SOL 1 passed, the leadership of an `ACTIVE` Cell now, never one closed or created in error, and *Has SOL 2 book* ticked; SOL 3 needs SOL 2 passed, an `ACTIVE` Cell now, **twelve direct disciples now** rather than Completion of 12 once reached, and *Has SOL 3 book* ticked. The derived ones are never ticked, **and are checked once, when the student signs up for the level**, read at registration as Life Class's are, and not again: a Cell closing or a disciple moving in the term takes nobody out. **A requirement not met warns, as Life Class's do**: the person is registered with exception and the reason, and nobody reviews it afterwards (decision 0518). No payment is recorded.

**The final grade is Passed or Not passed with its reason, worked out by DREAMS.** **The Coordinator checks each class and the Registrar then posts it**: the Coordinator reads the grades and presses *Mark as checked*, a wrong mark going back to the Teacher or the Admin, and **a student who is the Coordinator's own disciple is checked by the Admin instead** (Section 10's reason). The Registrar's *Final Grades* lists each class as checked, with by whom and when, or waiting for the Coordinator, and posts only a checked one. **Posting files Training's graduation**, marked *from the school*, and attending the Encounter files the Encounter's; leaders no longer tick those on the Training tab, and each of SOL 1, SOL 2 and SOL 3 stops being ticked when the school runs that level, leaders ticking it as now until its first class opens. **A tick made before the school is kept**, read *Before the school*, and counts as that level passed. **Built for the Encounter and Life Class** (owner, 2026-11-22, decision 0509): only the Admin ticks either, for somebody who finished before the school, and only the Admin corrects or withdraws such a tick, with a reason (owner, amending 0501's "no longer editable"); **where the school has already passed them, a withdrawn tick is replaced by the school's graduation** (owner, 2026-11-23, decision 0509 point 8), dated as the school dates it and marked *From the school*, the earliest where it holds more than one; nobody changes on the Training tab a graduation the school filed; a posted Passed files Life Class dated the posting day, one already holding it keeping what they hold; and a note above the table says what the reader may tick. **SOL 1 follows the same rules from the moment a Coordinator opens a SOL 1 class** (owner, 2026-11-26, decision 0514, point 13), a class cancelled before it began never having opened. **Built** (owner, 2026-11-22, decision 0508, version B): a student still to attend the Encounter reads *Not yet*, passes after a later one and stays enrolled when the class is posted; a lesson not made up by posting is *Not passed*; more than three absences, made up or not, is *Not passed*, joining a later class at lesson 6 with lessons 1 to 4 within their two, each attended or made up, and the Encounter attended, else repeating Life Class; three or more of lessons 1 to 4 missed is *Not passed* and repeats. **A student posted *Not yet* passes when recorded at a later Encounter** (decision 0509): their enrollment ends `COMPLETED`, Life Class is filed from the school dated that weekend, and the posted grade, still *Not yet*, records when and by whom in `passed_later_at` and `passed_later_by`; correcting them back to not attended is refused, the Life Class it filed resting on it. **Joining a later class at Lesson 6 is built** (owner rulings of 2026-11-23, decision 0512): the posted grade records `joins_at_lesson_6`, given only with every one of lessons 1 to 4 attended or made up (owner, 2026-11-23), the migration setting it on grades already posted whose reason says it under the same condition, and a person whose latest posted grade at the level carries it joins at Lesson 6 when next enrolled, worked out and not ticked, with no time limit; only a class whose Lesson 6, expected five weeks after its first lesson, is today or later and which has saved no lesson from 6 on takes them so, *Enrollment* showing that date and refusing a class past it, and the Registrar may instead start them from Lesson 1. Lessons 1 to 4 are read from the term that kept them, a class left there by a move included, and the Encounter from the person's attendance, a merged record's included, and their absences count toward the three in all (owner, 2026-11-23); the Teacher's register reads *Joins at Lesson 6 · L1 to L4 and ENC kept from* that class and term, they are not ticked for lessons 1 to 4, and no mark or make-up of one is recorded, in their class or the posted one that kept it, the database refusing either save as an Admin's change after posting allows (decision 0513, point 12), owe no make-up for them and are listed for no Encounter weekend, and their final grade counts the kept lessons. A move keeps it under the same rule. The enrollment names the enrollment whose lessons it keeps (`carried_from_enrollment_id`), which the database holds to the same person, level and an earlier term, posted as joining at Lesson 6, and never changes. *Mark as checked* is offered once every lesson is recorded with every student marked, certifies the grades as read (a digest of every grade, reason, lesson and mark), is refused `VERSION_CONFLICT` if they have changed since, and stands only while they are exactly that; a Coordinator's check covers all but their own direct disciples, the Admin's covers everyone. Posting records each grade, reason and lessons as they stood and ends the *Passed* and *Not passed* enrollments as `COMPLETED`, an unrecorded Encounter weekend of theirs being left as it is; nothing posted is rewritten, and a posted class is final, taking no lesson save, make-up, enrollment or move, and no withdrawal but of a student posted *Not yet*, save the marks and make-ups an Admin's change after posting writes and the enrollment it reopens (decision 0513), all of which take the class's lock before an enrollment.

**The Admin changes a lesson after posting, and the grade is worked out again** (owner rulings of 2026-11-23, decision 0513), never the grade itself (0501, point 15). On a posted class each row offers *Change…*: one of lessons 1 to 4 and 6 to 9 set to *Came*, *Absent* or *Made up* with its day, a lesson held before the student joined only made up and the Encounter left to its own page; why, *Made up after posting* or *Recorded wrongly*, and details of up to 500 characters, both required; the grade it becomes shown before saving, then a summary confirmed, saying it cannot be undone, only changed again. **The posted grade is kept and each change is a row of its own** (`equipping_grade_changes`), keeping the lesson and the grade before and after, the reason, who and when, the database refusing a rewrite or a deletion; the grade a student holds is the posted one or its latest change (`equipping_current_grades`), and a change starts from it, a change made since the dialog opened being refused `VERSION_CONFLICT`. The mark or make-up is written in the posted class under the graded enrollment as any correction is, the earlier one closed and kept, and **a posted class's register changes, for a student its posting graded, only beside a change of that student's grade**, the database refusing any other such write; a student who left the class before it was posted, and so has no grade there, still has a lesson missed in it made up from their new class (decision 0512). The row reads *Changed after posting · history*, the grade as posted and each change; the Registrar and the Admin read it, the Coordinator's read of the class carrying none, and only the Admin, read as `equipping.class` at Whole Church as for a check, changes. **Training, a try and Lesson 6 follow the grade** (owner, 2026-11-23): becoming *Passed* files Life Class from the school dated the day of the change, one already holding it keeping what they hold; a *Passed* changed away withdraws the one the school filed; a try and *Joins a later class at Lesson 6* are read from the grade as it stands, and the Coordinator does not check again. **What a change reaches** (owner rulings of 2026-11-24, decision 0513 points 10 to 16). It works the grade out from the register and the Encounter as they stand now, an Encounter recorded or corrected since posting, at any weekend or through a merged record, included and shown in the dialog, the summary and the history as having changed after posting, with what it read then and now. A change moves a student into or out of *Not yet* as posting would have: a *Not yet* made *Not passed* has their enrollment ended `COMPLETED` and leaves every later Encounter's list; a finished student made *Not yet* has their enrollment, ended `COMPLETED`, reopened, the one place one is, a *Not yet* withdrawn or archived since staying as left, and is listed for the next Encounter, a *Not passed* so changed no longer a try; and one who passed at a later Encounter is changed like anyone, a change making them *Not passed* withdrawing the Life Class that Encounter filed. A lesson recorded in a class the student left this term is changed from the posted class, written in the earlier class's register under the earlier enrollment, posted or not. A lesson kept from an earlier term (decision 0512) is changed only where lessons 1 to 4 all stay attended or made up, *Came* and *Made up* exchanged or a make-up's day corrected in the earlier term's register; one leaving any of them not done is refused, and so is any change after which the earlier term's grade, worked out again, would no longer join a later class at Lesson 6, whichever way it undoes the join, for example more than two of lessons 1 to 4 missed, or a *Made up* made *Came* that brings its absences to three (owner, 2026-11-24, decision 0513 point 12). A change making a student *Not yet* is refused where their registration has since been cancelled or they are enrolled again on it, the Registrar acting first, and no lesson is changed of a grade its register no longer gives under either reading of the Encounter (owner, 2026-11-24). Passing at a later Encounter reads the grade as it stands, so a student made *Not yet* passes as any *Not yet* does, and one made something else does not, the database holding it. A change never takes *Joins a later class at Lesson 6* from one a later enrollment carries, the Registrar withdrawing them there first, the database refusing it too. Nothing is changed while the person holds a registration for the level in a later term that is not cancelled, a merged record's included, the refusal saying to cancel it first; a change and such a registration saved at once are taken one after the other, a change landing second refused and a registration landing second admitted. **A registration graded *Passed* or *Not passed* is not enrolled again**, in its term or any other; a person trying again registers again, and a *Not yet* stays enrolled under the registration they have.

**A student taking a level again is shown as a 2nd try, with no limit** (owner rulings of 2026-11-23, decision 0511). A try is a grade posted *Not passed* for that person at that level, joining a later class at Lesson 6 afterwards included (owner, 2026-11-23); *Not yet*, a withdrawal, a move and a registration cancelled with no grade posted are not tries, a posted *Not passed* staying one although its registration is later cancelled, and nothing from before the school is counted. It is worked out from the posted grades each time it is shown, never typed or stored, a merged record's tries being the person's (decision 0408), which the Registrar is shown although it tells them the two records were one person (owner, 2026-11-23). **A term is one try**: two grades posted *Not passed* for one person in one term, a merged pair's included, count once (owner, 2026-11-23). *2nd try*, *3rd try* and so on stand beside the name on *Registration* and on *Enrollment*'s *Ready to enroll*, counting the tries in terms before the registration's own, and the *Register* form lists each earlier try under *Took Life Class before*, with its term, class and posted reason; a first try shows nothing. **There is no limit on tries**: nobody is refused or warned for having tried before.

**Screens.** The Registrar's sidebar is `Registration`, `Enrollment`, `Encounter` and `Final Grades`, the Admin's `Equipping` item carrying them as tabs. **A leader's `Equipping` item** holds the class they teach or guide and their people in the school, every level below them with their own twelve first, a card each with the class, Teacher, Guide, register and one line such as *3 of 4 came · L3 not made up yet*, read only, nothing sent. The classes are grouped *Classes you teach* and then *Classes you guide*, each saying what its reader does there (decision 0503), and a Guide's card counts the students they guide in it, *15 students you guide · See their lessons*, every class card carrying a › (decision 0523); the cards of their people are read through the reader's People access and grouped *Your 12* first, then each of the twelve's people under that leader's name, one level at a time on a *Life Class* · *SOL 1* · *SOL 2* · *SOL 3* switch (decision 0504). The read takes *enrolled* as an enrollment that has not ended, with no term filter, which matches *enrolled this term* only while each person's open enrollments are all in one term; posting final grades now ends them, *Passed* and *Not passed* alike (decision 0508), leaving open only a student still to attend the Encounter, whose term is not over. **It shows only while one of their people is enrolled this term or they teach or guide a class, until that term's final grades are posted**; hiding it is the menu alone, and the server gives a leader only their own people either way. **For a Full view leader it is a second tab of their `SUYNL` item, then named `Growth`** (decision 0383), so a phone's bottom bar keeps five items. **The Coordinator's `Classes`** is a table of their level's classes, Class, Day and time, Teacher, Guides, Students, Attendance and Status, with *Edit*, *Students* and *Open a class*, a problem said in words, and a *Status* filter of *All*, *Not started*, *Running* and *Cancelled* (decision 0510); on a laptop its own item, on a phone and in the installed app a tab inside `Equipping`, a card a class. **A Coordinator always has `Equipping` on a phone**, coordinating a level showing it as the two conditions above do, and **for a Full view Coordinator `Classes` is a third tab of `Growth`** (*SUYNL* · *Equipping* · *Classes*) rather than a tab inside a tab (decision 0481) (owner, 2026-11-20).

**Every save in the school says it is saving, and then what it saved** (owner ruling of 2026-12-06, decision 0525). While a save runs its button names what is happening, *Saving…*, *Registering…*, *Moving…* and the like, and cannot be pressed again; a save with no button of its own says so in a line beside it. When it lands, a line beginning ✓ names who and what was saved and stays until the next save replaces it, in a live region a screen reader announces. A save whose dialog closes is said on the page in a box, and a save that can be made again, a lesson or a class's when and where, gives the Manila time it landed, so a second save reads differently from the first. A refusal is said beside the button pressed. It reaches the screens alone: no route, write or permission changes.

### What Section 21 records

`equipping_class.teacher_named`, targeting the class, with the Teacher before and after; `equipping_registration.created` and `.cancelled`, and `equipping_enrollment.created`, `.ended` and `.reopened`, each targeting the **Person**, with the requirements not met and the reason, or the class and the end reason, a reopening being an Admin's change after posting making the student *Not yet* again (decision 0513, point 10); and `equipping_class.created`, targeting the class, which is about nobody in particular. `equipping_class.guide_named` and `.guide_removed` target the class, with the Guide's Person after or before; `equipping_enrollment.guide_changed`, a swap, targets the student's **Person**, with the Guide before and after. Sharing out is not entered on its own: it follows a Guide named or removed, or an enrollment, each of which is. `equipping_class.checked` targets the class, saying whether the Admin checked it; `equipping_final_grade.posted` targets each student's **Person**, with the class, the grade and its reason (decision 0508); `equipping_final_grade.changed` targets the student's **Person**, with the class, the lesson and the grade before and after, why, and the details as its reason (decision 0513); `equipping_final_grade.passed_later` targets the student's **Person**, with the weekend they passed at, and a graduation the school files or withdraws is `training_graduation.confirmed` or `.corrected` with `from_school` (decision 0509). `equipping_encounter_enrollment.created` and `equipping_encounter_attendance.recorded` target the student's **Person**, with the season and weekend, and who came before and after (decision 0507). `equipping_lesson.recorded` and `.corrected` target the class, with who came and who was absent, or the marks changed with the date before and after, any marks a corrected date removed (their values under *before*), and any make-ups the save closed, and either with the Admin's reason where there is one; `equipping_make_up.recorded` targets the student's **Person**, with the class, the lesson and the make-up date before and after (decision 0503). The Audit Log shows them under Growth for now.

---

This specification is the architectural source of truth unless a later explicit church requirement changes a rule.
