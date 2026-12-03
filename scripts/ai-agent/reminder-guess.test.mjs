// `node --test scripts/ai-agent/reminder-guess.test.mjs` — the reminder parser (T-214, VoiceReminders.scope.md step 2).
// 2026-12-03 is a Thursday; every relative word counts from the recording day.
import test from 'node:test'
import assert from 'node:assert/strict'
import { guessReminder } from './reminder-guess.mjs'

const THU = '2026-12-03'
const due = (text, day = THU) => guessReminder(text, day)?.due

test('no cue → null, whatever the date words', () => {
  assert.equal(guessReminder('Vendredi je vais à Madrid, demain aussi', THU), null)
  assert.equal(guessReminder('', THU), null)
  assert.equal(guessReminder('how to do it', THU), null)
  assert.equal(guessReminder('rappelle', THU), null)
})

test('every cue, accent- and case-blind', () => {
  for (const [text, cue] of [
    ["Rappelle-moi d'appeler Marie", 'Rappelle-moi'],
    ['RAPPELLE MOI de payer', 'RAPPELLE MOI'],
    ['Un rappel pour la banque', 'rappel'],
    ['Ne pas oublier la toile', 'Ne pas oublier'],
    ['N’oublie pas le cadre', 'N’oublie pas'],
    ["N'oublie pas le cadre", "N'oublie pas"],
    ['Penser à Marie', 'Penser à'],
    ['PENSER A Marie', 'PENSER A'],
    ['Il faut que je range', 'Il faut que je'],
    ['À faire : le devis', 'À faire'],
    ['Remind me to call Sam', 'Remind me'],
    ["Don't forget the varnish", "Don't forget"],
    ['Dont forget the varnish', 'Dont forget'],
    ['to do: stretch canvas', 'to do'],
    ['To-do stretch canvas', 'To-do'],
  ]) {
    const g = guessReminder(text, THU)
    assert.ok(g, text)
    assert.equal(g.cue, cue, text)
    assert.deepEqual([g.due, g.said, g.sure], [null, null, 0.6], text)
  }
})

test('cue and no date → due null, sure 0.6; cue and a date → sure 0.9', () => {
  assert.deepEqual(guessReminder("rappelle-moi d'appeler Marie", THU), { due: null, said: null, cue: 'rappelle-moi', sure: 0.6 })
  assert.deepEqual(guessReminder("rappelle-moi d'appeler Marie vendredi", THU), { due: '2026-12-04', said: 'vendredi', cue: 'rappelle-moi', sure: 0.9 })
})

test('a date said before the cue is not the reminder’s', () => {
  assert.equal(due("Demain j'ai vu Marie, rappelle-moi d'appeler"), null)
})

test('today, tomorrow, the day after', () => {
  assert.equal(due("rappelle-moi aujourd'hui de payer"), '2026-12-03')
  assert.equal(due('rappelle-moi ce soir de payer'), '2026-12-03')
  assert.equal(due('remind me today'), '2026-12-03')
  assert.equal(due('remind me tonight'), '2026-12-03')
  assert.equal(due('rappelle-moi demain'), '2026-12-04')
  assert.equal(due('remind me tomorrow'), '2026-12-04')
  assert.equal(due('rappelle-moi après-demain'), '2026-12-05')
  assert.equal(due('rappelle-moi apres demain'), '2026-12-05')
  assert.equal(due('remind me the day after tomorrow'), '2026-12-05')
})

test('weekdays: the next one, never today; « prochain » is the same next one', () => {
  assert.equal(due('rappelle-moi vendredi'), '2026-12-04')
  assert.equal(due('rappelle-moi jeudi'), '2026-12-10') // recorded on a Thursday: not today
  assert.equal(due('rappelle-moi mercredi'), '2026-12-09')
  assert.equal(due('rappelle-moi lundi prochain'), '2026-12-07')
  assert.equal(due('rappelle-moi ce lundi'), '2026-12-07')
  assert.equal(due('rappelle-moi dimanche'), '2026-12-06')
  assert.equal(due('remind me Monday'), '2026-12-07')
  assert.equal(due('remind me next friday'), '2026-12-04')
  assert.equal(due('remind me on Thursday'), '2026-12-10')
  assert.equal(due('rappelle-moi lundi', '2026-12-07'), '2026-12-14') // Monday → the next Monday
  assert.equal(due('rappelle-moi lundi dernier'), null)
  assert.equal(due('remind me last monday'), null)
})

test('a weekday followed by a date gives the date', () => {
  const g = guessReminder('rappelle-moi vendredi 12 décembre', THU)
  assert.deepEqual([g.due, g.said], ['2026-12-12', '12 décembre'])
  assert.equal(due('rappelle-moi vendredi le 12'), '2026-12-12')
  assert.equal(due('rappelle-moi vendredi 12/12'), '2026-12-12')
})

test('« le 12 »: this month, next month when past, a short month is skipped', () => {
  assert.equal(due('rappelle-moi le 12'), '2026-12-12')
  assert.equal(due('rappelle-moi le 3'), '2026-12-03') // today still counts for a dated day
  assert.equal(due('rappelle-moi le 2'), '2027-01-02')
  assert.equal(due('rappelle-moi le 1er'), '2027-01-01')
  assert.equal(due('rappelle-moi le 31'), '2026-12-31')
  assert.equal(due('rappelle-moi le 31', '2027-04-15'), '2027-05-31') // April has 30 days
  assert.equal(due('rappelle-moi le 30', '2027-01-31'), '2027-03-30') // February has none
  assert.equal(due('rappelle-moi le 45'), null)
})

test('« le 12 décembre », « 12 décembre 2027 », English months', () => {
  assert.equal(due('rappelle-moi le 12 décembre'), '2026-12-12')
  assert.equal(due('rappelle-moi le 2 décembre'), '2027-12-02')
  assert.equal(due('rappelle-moi le 2 février'), '2027-02-02')
  assert.equal(due('rappelle-moi le 12 août 2028'), '2028-08-12')
  assert.equal(due('rappelle-moi 1er mai'), '2027-05-01')
  assert.equal(guessReminder('rappelle-moi le 12 décembre', THU).said, 'le 12 décembre')
  assert.equal(due('remind me december 12'), '2026-12-12')
  assert.equal(due('remind me on the 12th of december'), '2026-12-12')
  assert.equal(due('remind me march 3rd'), '2027-03-03')
  assert.equal(due('remind me on 5 January 2027'), '2027-01-05')
})

test('« 12/12 », « 12/12/2026 », « 12/12/26 » — day first', () => {
  assert.equal(due('rappelle-moi 12/12'), '2026-12-12')
  assert.equal(due('rappelle-moi le 12/12'), '2026-12-12')
  assert.equal(due('rappelle-moi 1/1'), '2027-01-01')
  assert.equal(due('rappelle-moi 25/12/2026'), '2026-12-25')
  assert.equal(due('rappelle-moi 25/12/27'), '2027-12-25')
  assert.equal(due('rappelle-moi 31/02'), null)
  assert.equal(due('rappelle-moi 29/02', '2027-03-01'), '2028-02-29')
})

test('« dans N jours / semaines / mois », « in N days / weeks »; number words', () => {
  assert.equal(due('rappelle-moi dans 3 jours'), '2026-12-06')
  assert.equal(due('rappelle-moi dans un jour'), '2026-12-04')
  assert.equal(due('rappelle-moi dans deux semaines'), '2026-12-17')
  assert.equal(due('rappelle-moi dans huit jours'), '2026-12-11')
  assert.equal(due('rappelle-moi dans dix jours'), '2026-12-13')
  assert.equal(due('rappelle-moi dans quinze jours'), '2026-12-18')
  assert.equal(due('rappelle-moi dans 1 mois'), '2027-01-03')
  assert.equal(due('rappelle-moi dans trois mois'), '2027-03-03')
  assert.equal(due('rappelle-moi dans un mois', '2026-01-31'), '2026-02-28')
  assert.equal(due('remind me in 10 days'), '2026-12-13')
  assert.equal(due('remind me in two weeks'), '2026-12-17')
  assert.equal(due('remind me in a week'), '2026-12-10')
  assert.equal(due('remind me in three months'), '2027-03-03')
  assert.equal(due('remind me in one day'), '2026-12-04')
  assert.equal(due('rappelle-moi dans 0 jours'), null)
})

test('next week = that Monday; end of the month = the last day', () => {
  assert.equal(due('rappelle-moi la semaine prochaine'), '2026-12-07')
  assert.equal(due('remind me next week'), '2026-12-07')
  assert.equal(due('rappelle-moi la semaine prochaine', '2026-12-07'), '2026-12-14')
  assert.equal(due('rappelle-moi la semaine prochaine', '2026-12-31'), '2027-01-04')
  assert.equal(due('rappelle-moi fin du mois'), '2026-12-31')
  assert.equal(due('rappelle-moi fin de mois', '2026-02-10'), '2026-02-28')
  assert.equal(due('rappelle-moi fin du mois', '2028-02-10'), '2028-02-29')
  assert.equal(due('remind me by the end of the month', '2026-11-03'), '2026-11-30')
})

test('the earliest date word after the cue wins', () => {
  assert.equal(due('rappelle-moi lundi puis demain'), '2026-12-07')
  assert.equal(due('rappelle-moi demain puis lundi'), '2026-12-04')
  const g = guessReminder('rappelle-moi dans 3 jours ou vendredi', THU)
  assert.deepEqual([g.due, g.said], ['2026-12-06', 'dans 3 jours'])
})

test('month and year rollover, leap day', () => {
  assert.equal(due('rappelle-moi demain', '2026-12-31'), '2027-01-01')
  assert.equal(due('rappelle-moi dans 3 jours', '2026-12-30'), '2027-01-02')
  assert.equal(due('rappelle-moi après-demain', '2026-12-31'), '2027-01-02')
  assert.equal(due('rappelle-moi demain', '2028-02-28'), '2028-02-29')
  assert.equal(due('rappelle-moi demain', '2027-02-28'), '2027-03-01')
  assert.equal(due('rappelle-moi dans 2 semaines', '2026-12-25'), '2027-01-08')
  assert.equal(due('rappelle-moi le 12', '2026-12-20'), '2027-01-12')
})

test('a bad recording day: the cue is still read, no date', () => {
  assert.deepEqual(guessReminder('rappelle-moi demain', 'hier'), { due: null, said: null, cue: 'rappelle-moi', sure: 0.6 })
  assert.deepEqual(guessReminder('rappelle-moi demain', null), { due: null, said: null, cue: 'rappelle-moi', sure: 0.6 })
})

test('a date said before the cue counts when none follows it', () => {
  const g = guessReminder("Demain, ne pas oublier d'appeler Marie", '2026-12-03')
  assert.equal(g?.due, '2026-12-04')
})

