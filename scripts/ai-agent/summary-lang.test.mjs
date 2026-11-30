// `node --test scripts/ai-agent/summary-lang.test.mjs` — the language check of the PC's card descriptions (Kaizen #56).
import test from 'node:test'
import assert from 'node:assert/strict'
import { summaryLang, summaryOk } from './summary-lang.mjs'

const CASES = [
  // Not French or English: retried, then dropped.
  ['Residencia de arte en Grecia, fundada por Astrid y Pierre, que ofrece a los artistas un espacio de residencia para la creación y el intercambio.', 'other'],
  ['Galleria d’arte contemporanea a Milano, fondata nel 1990.', 'other'],
  ['Kunstgalerie in Berlin, gegründet 1990, die zeitgenössische Kunst zeigt.', 'other'],
  ['Γκαλερί σύγχρονης τέχνης στην Αθήνα.', 'other'],
  // French or English, names from other languages inside.
  ['Résidence d’artistes sur l’île de Paxos, en Grèce, fondée par Astrid et Pierre.', 'fr'],
  ['An art residency on the island of Paxos, Greece, founded by Astrid and Pierre.', 'en'],
  ['Galerie d’art contemporain à Marseille.', 'fr'],
  ['Museo Thyssen-Bornemisza, art museum in Madrid.', 'en'],
  ['Museo del Prado, art museum in Madrid.', 'en'],
  ['Contemporary art gallery in Göteborg run by Åsa Peña.', 'en'],
  ['El Anatsui, sculpteur ghanéen.', 'fr'],
  ['Haus der Kunst, Munich art museum.', 'en'],
  ['Haus der Kunst, musée d’art de Munich.', 'fr'],
  ['Sheikha Hoor Al Qasimi, director of Sharjah Art Foundation.', 'en'],
  ['Ludwig Mies van der Rohe, architecte allemand, fondé le Bauhaus.', 'fr'],
  ['Vieira da Silva, peintre franco-portugaise.', 'fr'],
  ['Al Held, American painter.', 'en'],
  ['Πινακοθήκη Κέρκυρας, musée à Corfou.', 'fr'],
  ['Galerie X (galerie-x.com), à Paris.', 'fr'],
  // Too short to tell: kept as written.
  ['Peintre grec.', 'fr'],
  ['Thyssen.', null],
]

test('summaryLang reads French, English and the rest', () => {
  for (const [text, want] of CASES) assert.equal(summaryLang(text), want, text)
})

test('summaryOk keeps French, English and the too-short', () => {
  assert.equal(summaryOk('Thyssen.'), true)
  assert.equal(summaryOk('Al Held, American painter.'), true)
  assert.equal(summaryOk(CASES[0][0]), false)
})
