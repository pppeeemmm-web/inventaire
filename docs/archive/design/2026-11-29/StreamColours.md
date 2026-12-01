# Stream colours with filter — scenario (2026-11-29)

Pem: three streams that overlap, shown with colours (« Everything has moments »); interview of 29/11
([`InputsInterview.md`](../../../design/inputs/InputsInterview.md)): « Colour + filter », « The PC suggests and I confirm », the next gap
after the scan; « Yeah, we do it. » Mockup: [`StreamColours.mockup.html`](./StreamColours.mockup.html).
**No code until Pem has checked both.** Replaces the reading in [`FlowStreams.notes.md`](../../../design/inputs/FlowStreams.notes.md) §2
for the colours only; the tree gesture, the triage slider and web links stay there, not built.

## 1. Kind and home
A stream is a **label on an item of the day's page**, not a store and not a second page (principle 9: one stream).
Three labels: **Création**, **Affaires**, **Opérations**. An item may carry one, two or three. A filter is a read.

## 2. Scenario (steps Pem can check)
1. On a day's page, phone and desk, each item has a thin coloured edge: one colour, or two or three stacked.
2. Above the days, three switches: « Création · Affaires · Opérations ». All on at the start. Switching one off hides
   the items that carry only that colour; an item with two colours stays while one of them is on.
3. A day left with nothing under the chosen switches folds to its date line, so the stream stays continuous.
4. An item with no colour yet shows a plain edge and is always visible, whatever the switches.
5. The choice of switches is kept on the device (phone and desk each keep their own).
6. **Step 2 only:** an uncoloured item shows the PC's suggestion as a small mark, « ✦ Opérations ? ». One tap
   confirms; a long press (phone) or a click on the edge (desk) opens the three colours to set them by hand.
7. **Step 2 only:** a small count beside the switches, « 4 à confirmer », opens the stream on those items alone.

## 3. What gets which colour at the start (no choice needed, by kind)
| On the day's page | Colour at the start |
|---|---|
| Étincelle, réflexion, Atlas, photo d'inspiration | Création |
| Séance d'atelier, œuvres ajoutées, œuvre modifiée, idée déplacée ou retravaillée | Création |
| Moment avec une personne (appel, visite, rendez-vous) | Affaires |
| Note de recherche, remarque ⚑ | Opérations |
| Note écrite, note vocale, scan de document | none: the PC suggests, Pem confirms (step 2) |

Counts on live today: 32 voice notes, 18 notes, 18 Atlas, 6 sparks, 1 reflection, 5 « works added », 2 research notes,
1 scan. So about half of what is there waits for step 2 to get a colour.

## 4. Two steps
**Step 1 — colours by kind and the three switches. No SQL, no write.** The colour is worked out from the kind when
the page is read. Readers that change: the Journal stream (desk and phone `/hub`). Nothing else reads it.

**Step 2 — colours that are set, suggested and confirmed. One new table, SQL, its own OK.**
- Why a table: the items of a day live in eight homes (entries, voice, photos, documents, moments, changes…). A colour
  set by hand must be kept for any of them; one small table of marks (which item, which colours, who confirmed, when)
  does it without touching the eight. A colour column on each table would be eight changes and eight rules.
- One door on the server sets or clears an item's colours (Pem; a team member's choice waits for Pem, as their links do).
- The PC agent gains one job: read the text of an uncoloured note, voice note or scan and suggest colours. Local only.
  « It may link when it is certain » does not apply to colours: a colour is always confirmed by Pem.
- Phone: confirm and set are quick marks (interview §6).

## 5. Choices for Pem
1. **The three names** on the switches: « Création · Affaires · Opérations » — or other words.
2. **The three colours** (the mockup shows ochre, green, slate blue; they must stay readable in the dark theme).
3. **Uncoloured items always visible** under any switch (proposed), or hidden unless all three are on.
4. **Step 1 alone first** (a day or two of use, then step 2), or both together.
5. Is anything in the table of §3 on the wrong side?

## 6. Proof before live
On the throwaway copy at 375 px: the three switches fit one line, one switch off hides only single-colour items of
that colour, a two-colour item stays, an empty day folds, the choice survives a reload, no sideways scroll.
Step 2: a colour set by hand survives a reload and shows on the desk; a team member's choice waits.
