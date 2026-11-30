/**
 * Books bought from a person: a book paper whose purchase expense was paid to them (`document.expense_id` →
 * `expense.contact_id`). Their purchase row (« Achat · 38 € · 📖 title ») covers the book, so the plain « paper » row of the
 * same book is left out of the person page's papers and timeline — one record, one row (Bibliothèque slice C).
 */
type Loose = { from: (t: string) => any }

export async function boughtBookIds(db: Loose, contactId: number): Promise<string[]> {
  // 150 ids keep the `not in (…)` filter well inside a URL limit; a failed read is an error, never an empty list (the
  // purchase row and the paper row of one book would both show).
  const { data, error } = await db.from('document').select('id, expense!inner(contact_id)').not('reading_status', 'is', null).eq('expense.contact_id', contactId).limit(150)
  if (error) throw new Error(`bought books: ${error.message}`)
  return ((data ?? []) as { id: string }[]).map((d) => d.id)
}
