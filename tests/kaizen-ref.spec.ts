import { test, expect } from '@playwright/test'
import { KAIZEN_REF_SOURCE, kaizenHref, kaizenNumber, splitKaizenRefs, withoutKaizenRefs } from '../lib/journal/kaizen-ref'

// Kaizen #100: « Kaizen #32 » names a Kaizen item, never work 32; « #2313 » stays a work mention.
// Pure check of the shared reader (no browser, no database).

test('« Kaizen #32 » is a Kaizen reference, « #2313 » is not', () => {
  const s = splitKaizenRefs('Organiser une réunion (Zoom) — Kaizen #32 de Terena Gill (21/10/2026)')
  expect(s.filter((p) => 'kaizen' in p)).toEqual([{ text: 'Kaizen #32', kaizen: 32 }])
  expect(splitKaizenRefs('voir #2313')).toEqual([{ text: 'voir #2313' }])
  expect(kaizenHref(32)).toBe('/atelier/kaizen-ops?view=app&k=32')
})

test('the EntryText pattern reads « Kaizen #32 » before bold and work mentions', () => {
  const re = new RegExp(String.raw`(\*\*[^*]+\*\*|${KAIZEN_REF_SOURCE}|(?<![\w#])#\d{1,5}\b)`, 'gi')
  expect([...'a Kaizen #32 b #2313 **x**'.matchAll(re)].map((m) => m[0])).toEqual(['Kaizen #32', '#2313', '**x**'])
  expect(kaizenNumber('Kaizen n° #32')).toBe(32)
})

test('case and « n° » variants; work mentions beside a Kaizen one stay', () => {
  expect(splitKaizenRefs('KAIZEN n° #7').map((p) => ('kaizen' in p ? p.kaizen : null))).toEqual([7])
  expect(splitKaizenRefs('kaizen #12 et #2313').map((p) => ('kaizen' in p ? p.kaizen : null))).toEqual([12, null])
  const blanked = withoutKaizenRefs('Kaizen #32 et #2313')
  expect([...blanked.matchAll(/#\s?(\d{1,5})/g)].map((m) => Number(m[1]))).toEqual([2313])
})
