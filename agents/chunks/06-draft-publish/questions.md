# 06 Draft & publish: questions

## Open

- Q1 (bulk publish, partial failure): http://localhost:1337/admin/content-manager/collection-types/api::article.article
  (English), tick an entry missing its description and a complete one, **Publish**. Strapi's
  modal leaves the broken one out, and its server publishes all or nothing. Ours does the same:
  the table (`check_publish`) shows what is wrong, only ready entries are sent, and if one
  became invalid meanwhile the whole call is refused naming it ("Orbit (draft): Description is
  required"). Alternative: publish the ready ones and report the others. Recommended: all or
  nothing (no half-published batch, same as Strapi). Agree?
- Q2 (cost of "Modified" after a component-only change, 04 Q3): to make the status follow
  component and block edits, every component and block row gets `entry_type` / `entry_id`
  (stamped once by the hooks), a Postgres view `entry_tree_row` unions them (Vantage's SQL builder
  has no UNION: FEEDBACK.md), and each type's list listens to its component tables. The
  alternative 04 Q3 rejected: the web's Save also stamps the entry row (one extra write per
  component save; desktop and script edits would then not count). Recommended: keep the decision
  and build the columns and view (correct for every writer, and live). Agree? (Architectural:
  README says ask.)
- Q3 (first-published date): Strapi stamps `firstPublishedAt` only behind an experimental flag
  that LaunchPad doesn't turn on (the reference `articles` table has no such column). The
  Information box already shows when the current version was published. Recommended: don't
  build a first-published date. Agree, or show it?
- Q4 (desktop admins and the published version): the hooks refuse the desktop too, but the
  desktop's full access skips the rule that guards the `publishing` flag, so an admin who sets
  `publishing` by hand on the desktop could edit a published row. Recommended: accept (the desktop
  is the admin's tool; leave `publishing` off the desktop pages). Alternative: also refuse it on
  the desktop (then the desktop can't publish either, only through the action). Agree?
- Q5 (who published): Strapi records nobody (a TODO in its code). Ours stores the publisher as
  the published row's `updated_by` and shows "Published 2 min ago by Sam". Keep?
- Q6 (Strapi screens to confirm; the reference admin shows the register screen, so these were
  read from the source): once someone is signed in, open
  - http://localhost:1337/admin/content-manager/collection-types/api::plan.plan (Starter, English
    draft): Publish / Save, the ⋯ menu (Unpublish, Discard changes), the Draft | Published tabs;
    change a perk and Save: does the badge read Modified?
  - the same entry when Modified → ⋯ Unpublish: the Keep draft / Replace draft dialog;
  - http://localhost:1337/admin/content-manager/collection-types/api::article.article, tick 3
    entries → Publish: the "Publish entries" modal (counts, table, Refresh).
  Anything there we should do differently than the notes say?
- Q7 (unpublishing a single type): Strapi lets an editor unpublish the global (navbar, footer,
  SEO), which takes the whole LaunchPad site's frame down in that locale. Recommended: keep
  Strapi's behaviour with its confirm. Or refuse unpublishing single types?

## Answered

- Q2 (tree status, the user 2026-12-16): yes, `entry_type`/`entry_id` on every component and
  block table plus the `entry_tree_row` view; status compares the draft and published trees.
- Q1 (bulk publish, the user 2026-12-16): all or nothing, as one `atomic: true` action run.
- Q4 (desktop, the user 2026-12-16): "don't restrict desktop admin in any way. instead desktop
  admin can, with knowledge, perform some break-glass maintenance or hotfixes." So the desktop
  session bypasses every **access and state** lock: the published-row lock, the `publishing`
  flag rule, the owner rule, the author/editor role checks, in hooks built by 02, 04, 05 and in
  06's actions. Data-integrity checks still apply to the desktop (exactly one parent, a block's
  type matching its row, slug characters and uniqueness, field lengths, JSON shape), so a hotfix
  can't leave rows the app can't read. Scenarios "desktop included" for the locks flip to
  "desktop allowed".
- Q3 (first-published date, the coordinator): not shown; LaunchPad leaves it off.
- Q5 ("Published … by", the coordinator): shown, from the published row's `updated_by`.
- Q7 (unpublish a single type): not answered by the user; build Strapi's behaviour (editors
  may, with the confirm). Revisit if the user says otherwise.

## Postponed

- Relation warning on publish and relation copies on publish/unpublish/discard: wait for 03
  (paused). What 03 must add is in `notes/web.md` "Relations" and `notes/publish.md`.
