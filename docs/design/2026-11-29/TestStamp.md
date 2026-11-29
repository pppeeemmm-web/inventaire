# « Test » stamp — test inputs out of the stream, by one admin action

Pem 2026-11-29: « anything with the test stamp … the test stamp can be removed by admin only action ». Replaces the
« delete what is under 24 h » idea: only what carries the stamp can ever be deleted; everything else keeps the
« never deleted » rule.

## Which kind of thing, which home, what changes

- **Kind:** a label on a Journal entry. The labels table already exists (`journal_entry_label`: process, idea, essai…,
  added by the team, removed once, never deleted). « test » becomes one more label: no new table, no new column.
- **Home:** the Journal. The stamp sits on the entry; what hangs off the entry (its voice note, its photo, its links,
  its corrections) goes with it.
- **What changes:** one more label value; one admin-only door that deletes stamped entries and what hangs off them;
  the three append-only guards let that door, and only that door, delete those rows.

## Scenario (steps Pem can check)

1. **Stamp while writing.** In the note sheet, the voice sheet, the photo text and the capture box, a small « Test »
   switch (off by default). Saved on → the entry carries the label « test ».
2. **Stamp afterwards.** On any card: ⋯ → « Marquer comme test ». ⋯ → « Ce n'est pas un test » takes it off (the
   label is removed, as labels are today).
3. **In the stream.** A stamped card shows greyed, with a small « TEST » badge. Team members see it too.
4. **Delete (admin only).** Journal menu (desk ⋯, phone ☰) → « Supprimer les tests (n) ». A sheet lists each stamped
   entry (day, first line, voice / photo / links it carries) → « Annuler » first, « Oui, supprimer les n » at the far
   right. After: toast « n tests supprimés », the days are read again, the voice files and photos go to the R2 recycle
   bin (as a photo removal does today).
5. **My test sessions.** What Claude writes on the live site for a check carries the stamp from the start, so cleaning
   up is that one tap — no more SQL past the guards.
6. **Refused cases.** A team member sees no « Supprimer les tests ». An entry without the stamp is never in the list,
   even if a correction of it is stamped. A stamped entry that something outside the test set points to (a non-test
   correction, a link from a non-test entry, a Lab grid cell) is listed as « gardé : … » and not deleted.

## Database change (shown before live; proved on the copy first)

```sql
-- 1. One more label value.
alter table public.journal_entry_label drop constraint <current check>;
alter table public.journal_entry_label add constraint journal_entry_label_label_check
  check (label = any (array['process','materials','spark','trigger','reflection','note','idea','research','essai','test']));

-- 2. The guards: a delete passes only inside the purge door AND only for a stamped row (the database holds the rule).
--    journal_entry_guard, on DELETE:
--      if current_setting('pem.journal_purge', true) = 'on'
--         and exists (select 1 from journal_entry_label l where l.entry_id = old.id and l.label = 'test' and l.removed_at is null)
--      then return old; end if;
--      raise exception 'journal_no_delete' …  (unchanged otherwise)
--    journal_entry_link_guard and journal_entry_label_guard, on DELETE: same flag, and the row's entry is stamped.

-- 3. The door. Admin only, security definer, not callable by anon; all or nothing.
create function public.journal_purge_tests(p_dry_run boolean default true) returns jsonb
--  set: entries with an active « test » label, whose every pointer from outside the set is absent
--       (a correction not stamped, a link from an entry not stamped, lab_assessment / lab_fact rows);
--  dry run → { entries: [{id, day, first_line, voice, photo, links, kept_reason?}], count }
--  run     → set local pem.journal_purge = 'on'; delete in order: recipe_trial (cascade), labels, links
--            (entry_id or target_entry_id in the set), journal_entry_day_change, the graph node
--            (public.nodes 'journal_entry', relations cascade), entries (corrections before what they correct),
--            then the voice_note / inspiration_photo rows no other entry uses;
--            returns { deleted: n, r2_keys: [audio and image keys] } for the server to send to the recycle bin.
revoke all on function public.journal_purge_tests(boolean) from public, anon, authenticated;
grant execute on function public.journal_purge_tests(boolean) to authenticated;  -- the body checks is_admin()
```

## Flow trace

- **Writers:** the four sheets (note, voice, photo text, capture) through their existing doors with a `test` flag that
  adds the label in the same call; ⋯ label add / remove (existing `addJournalLabel` / its removal).
- **Readers that change:** the stream card (badge, greyed) — `components/journal/JournalStream.tsx` EntryCard; the
  Journal menu (count, admin only); counts asked of the database (`journal_scale` keeps counting stamped cards until
  they are deleted — they are real rows until then).
- **Readers that do not change:** a work's « Dans le Journal », the contact drawer, the idea desk, search — they show
  a stamped entry like any other until the purge, then it is gone (rows deleted, nothing dangling: the door refuses
  anything still pointed at from outside the set).
- **Not in scope:** Vault documents made by a test scan or share stay in the Vault (it has its own delete); the scan's
  `ai_job` row stays. To decide: should the purge also take those?

## Questions for Pem

1. Team members can stamp (and un-stamp) their own entries; only you delete. Right?
2. A test scan or share also leaves a Vault document: delete it with the purge, or leave it?
3. The switch in the four sheets: visible to everyone, or admin only (team members rarely test)?
