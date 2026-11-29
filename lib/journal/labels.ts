/** The labels an entry can carry (Journal design 2026-11-22 §9; the database check — journal_step_b.sql, then
 * laboratoire_essai_label.sql, then journal_test_stamp.sql — holds the same list). « essai » = a Laboratoire trial
 * (Laboratoire.md). « test » = the Test stamp (TestStamp.md): set by its own switch and ⋯ item, never a label chip. */
export const JOURNAL_LABELS = ['process', 'materials', 'spark', 'trigger', 'reflection', 'note', 'idea', 'research', 'essai', 'test'] as const
export type JournalLabel = (typeof JOURNAL_LABELS)[number]

/** The Test stamp's label: an entry carrying it (active) can be removed by the admin purge (journal_purge_tests). */
export const TEST_LABEL = 'test' satisfies JournalLabel

/** The labels offered as chips under ⋯ → Libellés (the Test stamp has its own controls). */
export const JOURNAL_CHIP_LABELS = JOURNAL_LABELS.filter((l) => l !== TEST_LABEL)

/** The entry's active Test stamp (its label row id), if any. */
export function testLabelOf(labels: ReadonlyArray<{ id: number; label: string }> | null | undefined): { id: number } | null {
  const l = labels?.find((x) => x.label === TEST_LABEL)
  return l ? { id: l.id } : null
}
