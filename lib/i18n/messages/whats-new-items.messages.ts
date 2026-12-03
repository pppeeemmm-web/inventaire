import { defineMessages } from '../message-core'

/**
 * What's new items (`wn_<id>_t` / `wn_<id>_d` for each id in `lib/whats-new.ts`). Deliberately NOT registered in
 * `lib/i18n/messages/index.ts`: `WhatsNewList` imports this module on demand, so the release notes never ship in
 * a page's i18n catalog (/hub JS budget, 2026-11-18). New items go here, newest first, FR + EN together.
 */
export const whatsNewItemMessages = defineMessages({
  // 3.47 (2026-12-03) — T-188 slices 2–3; ⚑ Bug | Amélioration (T-166); corrected text first (Kaizen #98).
  wn_voice_text_whole_t: {
    fr: 'Bureau IA et « À décider » : le texte entier d’une note vocale',
    en: 'Bureau IA and « To decide »: a voice note’s whole text',
  },
  wn_voice_text_whole_d: {
    fr: 'Dans Bureau IA (« À vérifier ») et dans le Fil (« À décider »), une note vocale n’est plus coupée à 120 caractères : deux lignes, puis « plus » pour lire tout le texte, corrigé en premier.',
    en: 'In Bureau IA (« To check ») and the Fil (« To decide »), a voice note is no longer cut at 120 characters: two lines, then « more » to read the whole text, the corrected one first.',
  },
  wn_phone_journal_once_t: {
    fr: 'Téléphone : le Journal mène au Hub sans lecture perdue',
    en: 'Phone: the Journal leads to the Hub without a wasted read',
  },
  wn_phone_journal_once_d: {
    fr: 'Sur le téléphone, ouvrir le Journal mène au Hub : la liste des jours n’est plus lue pour une page que l’on quitte, et le Hub ne s’affiche qu’une fois. Sur l’ordinateur, le fil du Journal part en une seule lecture à l’ouverture.',
    en: 'On the phone, opening the Journal leads to the Hub: the list of days is no longer read for a page you are leaving, and the Hub renders once. On the desk, the Journal stream goes out as one read when it opens.',
  },
  wn_contacts_tab_faster_t: {
    fr: 'L’onglet Contacts s’ouvre plus vite',
    en: 'The Contacts tab opens faster',
  },
  wn_contacts_tab_faster_d: {
    fr: 'Quand vous ouvrez Contacts, la liste (e-mail, téléphone, ville, nombre d’œuvres) arrive en une seule lecture, sans charger d’abord tout le catalogue. Ouvert sur une fiche par un lien, la fiche passe avant la liste.',
    en: 'When you open Contacts, the list (e-mail, phone, city, number of works) arrives in one read, without first loading the whole catalogue. Opened on a card from a link, the card comes before the list.',
  },
  wn_refuse_all_asks_t: {
    fr: 'Fiche d’une personne : « Tout refuser » demande d’abord',
    en: 'A person’s card: « Refuse all » asks first',
  },
  wn_refuse_all_asks_d: {
    fr: 'Dans les propositions du PC sur une fiche, « Tout refuser » affiche maintenant « Refuser les n propositions ? » avant d’agir : un clic de trop ne les efface plus toutes.',
    en: 'In the PC’s suggestions on a card, « Refuse all » now shows « Refuse the n suggestions? » before acting: one stray click no longer clears them all.',
  },
  wn_seance_day_opens_t: {
    fr: 'Journal › Séances : l’écran des jours ne reste plus bloqué',
    en: 'Journal › Séances: the days screen no longer gets stuck',
  },
  wn_seance_day_opens_d: {
    fr: 'Quand vous ouvrez Séances (la tuile du Journal ou un lien « Séance → »), la liste des jours arrive par sa propre lecture : elle n’attend plus derrière les enregistrements en cours, et la barre de chargement ne reste plus bloquée. Si la lecture échoue, l’écran le dit et propose « Toucher pour réessayer » ; les jours déjà affichés restent à l’écran.',
    en: 'When you open Séances (the Journal tile or a « Séance → » link), the list of days arrives by its own read: it no longer waits behind saves in progress, and the loading bar no longer sticks. If the read fails, the screen says so and offers « Tap to retry »; the days already shown stay on screen.',
  },
  wn_person_card_faster_t: {
    fr: 'La fiche d’une personne et la Vue d’ensemble s’ouvrent plus vite',
    en: 'A person’s card and the Overview open faster',
  },
  wn_person_card_faster_d: {
    fr: 'Quand vous ouvrez une personne (Contacts ou un lien), toute sa fiche arrive en une seule lecture : environ 10 secondes au lieu de 30 à 45. La Vue d’ensemble est là en 5 secondes au lieu de 20. Les rubriques vides (aucune œuvre, aucun papier…) ne prennent plus de place : elles sont rangées sous une ligne « + n sections vides », un clic les déplie.',
    en: 'When you open a person (Contacts or a link), their whole card arrives in one read: about 10 seconds instead of 30 to 45. The Overview is there in 5 seconds instead of 20. Empty sections (no works, no papers…) no longer take room: they sit under one line « + n empty sections », one click unfolds them.',
  },
  wn_review_improvement_t: {
    fr: '⚑ : « Bug » ou « Amélioration », tout va dans Kaizen',
    en: '⚑: « Bug » or « Improvement », everything goes to Kaizen',
  },
  wn_review_improvement_d: {
    fr: 'Le bouton ⚑ propose maintenant « Bug » ou « Amélioration ». Les deux arrivent dans Kaizen « App », avec la page, une capture et l’élément pointé, et une petite étiquette dit lequel c’est. Rien ne part plus dans le Journal : une idée sur l’app n’encombre plus le fil.',
    en: 'The ⚑ button now offers « Bug » or « Improvement ». Both land in Kaizen « App », with the page, a screenshot and the pointed element, and a small label says which it is. Nothing goes to the Journal any more: an idea about the app no longer clutters the stream.',
  },
  wn_voice_corrected_first_t: {
    fr: 'Une note vocale montre d’abord son texte corrigé',
    en: 'A voice note shows its corrected text first',
  },
  wn_voice_corrected_first_d: {
    fr: 'Sur la fiche d’une œuvre, dans les couleurs devinées par le PC et sur la carte vocale de l’équipe, une note vocale montre d’abord le texte corrigé (votre correction, sinon le texte du PC) au lieu des mots bruts du téléphone, souvent illisibles. Le texte d’origine reste à un clic.',
    en: 'On a work’s card, in the colours guessed by the PC and on the team’s voice card, a voice note shows its corrected text first (your fix, else the PC’s text) instead of the phone’s raw words, often unreadable. The original text stays one click away.',
  },
  // 3.46 (2026-12-03) — T-188 slice 1.
  wn_card_opens_faster_t: {
    fr: 'La fiche d’une œuvre s’ouvre bien plus vite',
    en: 'A work’s card opens much faster',
  },
  wn_card_opens_faster_d: {
    fr: 'Quand vous ouvrez une œuvre (depuis l’Inventaire ou un lien), sa fiche ne fait plus la queue derrière le reste de la page : elle commence à se remplir en 3 à 5 secondes au lieu de 13, et tout est là en une dizaine de secondes au lieu de 20 à 40, sur l’ordinateur comme sur le téléphone. Les autres écrans suivront.',
    en: 'When you open a work (from the Inventory or a link), its card no longer waits behind the rest of the page: it starts filling in 3 to 5 seconds instead of 13, and everything is there in about ten seconds instead of 20 to 40, on the computer and the phone alike. Other screens will follow.',
  },
  // 3.45 (2026-12-03) — the input dock (T-187); « Kaizen #n » links its Kaizen item (Kaizen #100).
  wn_input_dock_t: {
    fr: 'Journal : toutes les façons d’ajouter au même endroit',
    en: 'Journal: every way to add something in one place',
  },
  wn_input_dock_d: {
    fr: 'En haut du Journal sur l’ordinateur, une seule rangée de tuiles : « Ajouter » (Écrire, Voix, coller ou déposer une image, Document, Œuvre) et « Outils » (Importer un enregistrement, Test…). Sur le téléphone, la barre du bas a six tuiles (Écrire, Voix, Photo, Document, Œuvre, Plus) : un tap fait le premier choix, glisser vers le haut ouvre les autres. Avant, ces boutons étaient éparpillés et ne se ressemblaient pas.',
    en: 'At the top of the Journal on the computer, one row of tiles: « Add » (Write, Voice, paste or drop an image, Document, Work) and « Tools » (Import a recording, Test…). On the phone the bottom bar has six tiles (Write, Voice, Photo, Document, Work, More): a tap does the first choice, a swipe up opens the others. Before, these buttons were scattered and unlike each other.',
  },
  wn_kaizen_ref_t: {
    fr: '« Kaizen #32 » dans le Journal ouvre la remarque Kaizen, plus une œuvre',
    en: '« Kaizen #32 » in the Journal opens the Kaizen item, no longer a work',
  },
  wn_kaizen_ref_d: {
    fr: 'Dans un texte du Journal, « Kaizen #32 » était pris pour l’œuvre n° 32 (« Œuvre introuvable »). C’est maintenant un lien vers la remarque Kaizen 32 ; un « #2313 » seul reste une œuvre.',
    en: 'In a Journal text, « Kaizen #32 » was read as work no. 32 (« Work not found »). It is now a link to Kaizen item 32; a plain « #2313 » is still a work.',
  },
  // 3.41 (2026-12-02) — F6 part 2; the cut voice note offered on opening.
  wn_voice_import_long_t: {
    fr: 'Un long enregistrement du Dictaphone s’importe en entier',
    en: 'A long Voice Memos recording now imports whole',
  },
  wn_voice_import_long_d: {
    fr: 'Sur le téléphone, « Importer un enregistrement » prend maintenant les fichiers longs (jusqu’à 200 Mo, environ 5 heures) : le fichier part directement au stockage, avec le pourcentage d’envoi à l’écran. Plus besoin de couper l’enregistrement.',
    en: 'On the phone, « Import a recording » now takes long files (up to 200 MB, about 5 hours): the file goes straight to storage, with the upload percentage on screen. No need to cut the recording any more.',
  },
  wn_suggestion_preview_t: {
    fr: 'Une suggestion ✦ montre ce qu’elle est avant de l’ouvrir',
    en: 'A ✦ suggestion shows what it is before you open it',
  },
  wn_suggestion_preview_d: {
    fr: 'Dans le Journal et Aujourd’hui (téléphone), survolez le nom d’une suggestion ✦ (ou touchez-le une fois sur le téléphone) : une petite carte dit si c’est une idée, une œuvre ou une personne, avec son titre, ses premières lignes ou son image, et pourquoi le PC la propose. Un clic (ou une seconde touche) l’ouvre par-dessus.',
    en: 'In the Journal and Today (phone), hover the name of a ✦ suggestion (or tap it once on the phone): a small card says whether it is an idea, a work or a person, with its title, first lines or picture, and why the PC suggests it. A click (or a second tap) opens it on top.',
  },
  wn_person_on_top_t: {
    fr: 'Un nom de personne ouvre sa fiche par-dessus la page',
    en: 'A person’s name opens their card on top of the page',
  },
  wn_person_on_top_d: {
    fr: 'Dans le Journal, Aujourd’hui (téléphone), le Bureau IA, le tri, l’auteur d’un livre, les fournisseurs et les Relations d’une fiche, un clic sur une personne ouvre sa fiche par-dessus, sans quitter l’écran. Ctrl + clic ouvre toujours la vraie page dans un onglet.',
    en: 'In the Journal, Today (phone), the AI desk, triage, a book’s author, suppliers and a card’s Relations, clicking a person opens their card on top, without leaving the screen. Ctrl + click still opens the real page in a tab.',
  },
  wn_open_on_top_more_t: {
    fr: 'Encore plus de liens ouvrent l’œuvre par-dessus la page',
    en: 'More links now open the work on top of the page',
  },
  wn_open_on_top_more_d: {
    fr: 'Les vignettes de l’Aperçu, du Fil du téléphone, de la Carte, des Événements et ventes, de l’Équipement, des moments du Journal et le « #numéro » tapé dans ☰ ouvrent maintenant la fiche par-dessus, sans recharger ni quitter l’écran. Ctrl + clic ouvre toujours la vraie page dans un onglet.',
    en: 'The thumbnails in the Overview, the phone Fil, the Map, Events and sales, Equipment, the Journal moments and a “#number” typed in ☰ now open the card on top, without reloading or leaving the screen. Ctrl + click still opens the real page in a tab.',
  },
  wn_voice_note_offer_on_open_t: {
    fr: 'Une note vocale coupée est proposée dès que l’app se rouvre',
    en: 'A cut voice note is offered as soon as the app opens again',
  },
  wn_voice_note_offer_on_open_d: {
    fr: 'Si l’app se ferme pendant une note vocale, la note est proposée dès la réouverture, sur n’importe quel écran (avant, il fallait retoucher le bouton micro). Pendant l’enregistrement, une ligne « Gardé sur le téléphone » montre ce qui est déjà en sécurité ; si elle devient rouge, le téléphone refuse de garder la copie.',
    en: 'If the app closes during a voice note, the note is offered as soon as it opens again, on any screen (before, you had to tap the mic button again). While recording, a “Kept on the phone” line shows what is already safe; if it turns red, the phone is refusing to keep the copy.',
  },
  // 3.37 (2026-12-02) — the PC's proposals on the person page itself.
  wn_open_on_top_t: {
    fr: 'Une œuvre ou une personne s’ouvre par-dessus la page',
    en: 'A work or a person opens on top of the page',
  },
  wn_open_on_top_d: {
    fr: 'Partout où une œuvre est nommée (Journal, Bureau IA, téléphone…), un clic ouvre sa fiche par-dessus la page, sans la quitter : à droite sur l’ordinateur, la page reste utilisable à côté ; en feuille depuis le bas sur le téléphone. La fiche se déplace par son en-tête, se replie sur le bord (Alt + ↓, Alt + ↑ pour la rouvrir) et se ferme par ×, Échap, un clic à côté ou le bouton Retour du téléphone. Une personne ouverte depuis une œuvre se pose par-dessus. Ctrl + clic ouvre toujours la vraie page dans un onglet.',
    en: 'Wherever a work is named (Journal, AI desk, phone…), a click opens its card on top of the page, without leaving it: on the right on the computer, with the page still usable beside it; as a sheet from the bottom on the phone. The card moves by its header, folds to the edge (Alt + ↓, Alt + ↑ to bring it back) and closes with ×, Esc, a click beside it or the phone’s Back button. A person opened from a work sits on top of it. Ctrl + click still opens the real page in a tab.',
  },
  wn_search_misspelled_t: {
    fr: 'La recherche retrouve une œuvre même mal orthographiée',
    en: 'Search finds a work even when its name is misspelled',
  },
  wn_search_misspelled_d: {
    fr: 'Dans la recherche ☰ du téléphone et quand vous tapez « # » pour lier une œuvre, un nom mal écrit trouve quand même l’œuvre : « tracandi » trouve « Traquandi ». Les titres exacts viennent d’abord, puis les titres qui y ressemblent.',
    en: 'In the phone ☰ search and when you type “#” to link a work, a misspelled name still finds the work: “tracandi” finds “Traquandi”. Exact titles come first, then the titles that look like it.',
  },
  wn_voice_note_recovery_t: {
    fr: 'Une note vocale n’est plus perdue si le téléphone s’éteint',
    en: 'A voice note is no longer lost if the phone shuts down',
  },
  wn_voice_note_recovery_d: {
    fr: 'Sur le téléphone, pendant une note vocale, l’enregistrement est gardé sur l’appareil toutes les 5 secondes. Si l’app se ferme ou le téléphone s’éteint en plein enregistrement, à la prochaine ouverture la note est proposée : la réécouter, l’enregistrer ou l’effacer.',
    en: 'On the phone, while you record a voice note, the recording is kept on the device every 5 seconds. If the app closes or the phone shuts down mid-recording, the note is offered the next time you open it: play it back, save it or discard it.',
  },
  wn_private_cards_t: {
    fr: 'Une fiche « Privé » ne montre plus que le nom à l’équipe',
    en: 'A “Private” card now shows only the name to the team',
  },
  wn_private_cards_d: {
    fr: 'Dans Contacts, une personne marquée « Privé » montre à l’équipe son nom, son rôle et ses autres noms — plus d’e-mail, de téléphone, d’adresse ni de notes ; Pem voit tout. Dès qu’elle entre dans le travail (commande, vente, prêt, demande, œuvre détenue), elle cesse d’être privée, sauf si Pem l’a marquée « Privé » lui-même. Seul Pem peut changer « Privé ».',
    en: 'In Contacts, a person marked “Private” shows the team their name, role and other names — no e-mail, phone, address or notes any more; Pem sees everything. As soon as they enter the business (order, sale, loan, enquiry, a work they hold), they stop being private, unless Pem marked them “Private” himself. Only Pem can change “Private”.',
  },
  wn_card_findings_page_t: {
    fr: 'Les propositions de l’ordinateur se voient sur la fiche, sans ouvrir « Modifier »',
    en: 'The computer’s proposals show on the card, without opening “Edit”',
  },
  wn_card_findings_page_d: {
    fr: 'Dans Contacts, quand vous ouvrez une personne, un cadre « Propositions du PC · 7 » apparaît sous « Sphères » s’il reste des propositions à trancher. Avant, il fallait ouvrir « Modifier » pour les voir, et la fiche semblait vide. ✓ et ✕ marchent pareil ; le cadre se replie d’un tap.',
    en: 'In Contacts, when you open a person, a “Suggestions from the PC · 7” box appears under “Spheres” if some proposals are still waiting. Before, you had to open “Edit” to see them, and the card looked empty. ✓ and ✕ work the same; the box folds with one tap.',
  },
  // 3.36 (2026-12-02) — search by part of a name; the PC's first look at a new person card.
  wn_card_first_look_t: {
    fr: 'Une nouvelle fiche personne : l’ordinateur propose ce qu’il a trouvé',
    en: 'A new person card: the computer proposes what it found',
  },
  wn_card_first_look_d: {
    fr: 'Quand vous créez une fiche avec un nom tapé vite (« JamesTurrell »), l’ordinateur de l’atelier cherche cette personne sur internet, dans l’heure. Sur la fiche, dans Contacts, une pastille « PC · 3 » (le nombre de propositions) apparaît à côté du numéro : touchez-la. Vous voyez ce qu’il propose — la bonne orthographe du prénom et du nom, les dates de naissance et de mort, une ligne qui dit qui c’est, le site, d’autres noms, un e-mail ou un téléphone — chacun avec la page d’où il vient. ✓ = c’est juste, la fiche est remplie tout de suite ; ✕ = non, on ne vous le reproposera plus. Le nom tapé reste dans « Autres noms ». Si rien n’est trouvé, la fiche le dit en une ligne.',
    en: 'When you create a card from a name typed in a hurry (“JamesTurrell”), the studio computer looks the person up on the internet within the hour. On the card, in Contacts, a “PC · 3” pill (the number of proposals) appears next to its number: tap it. You see what it proposes — the right spelling of first and last name, birth and death dates, one line on who they are, their website, other names, an e-mail or a phone — each with the page it comes from. ✓ = right, the card is filled in at once; ✕ = no, it will not be proposed again. The typed name stays in “Other names”. If nothing is found, the card says so in one line.',
  },
  wn_search_part_name_t: {
    fr: 'La recherche trouve un nom tapé en partie, sans accents',
    en: 'Search finds a name typed in part, without accents',
  },
  wn_search_part_name_d: {
    fr: 'Dans la recherche en haut de l’Atelier et dans le menu du téléphone, taper le début d’un nom suffit, en minuscules et sans accents : « traqua » trouve Gérard Traquandi — la fiche et les œuvres. Les œuvres s’affichent aussitôt, sans attendre la recherche par le sens.',
    en: 'In the search at the top of the Atelier and in the phone menu, typing the start of a name is enough, lower case and without accents: “traqua” finds Gérard Traquandi — the card and the works. Works show at once, without waiting for the search by meaning.',
  },
  // 3.35 (2026-12-02) — the five dots.
  wn_rating_dots_t: {
    fr: 'Noter une suggestion de 0 à 5, d’un seul geste',
    en: 'Rate a suggestion from 0 to 5, in one tap',
  },
  wn_rating_dots_d: {
    fr: 'Quand l’application vous suggère un lien — une œuvre, une personne ou une idée à relier à une note du Journal, ou un thème ajouté par quelqu’un à votre idée — vous ne cochez plus ✓ ou ✕ : vous touchez une note. ✕ = non, on ne vous le proposera plus ; 1 à 5 = oui, et à quel point le lien compte (5 = exactement). Cette note sert ensuite à classer ce que l’application vous rappelle et vous propose.',
    en: 'When the app suggests a link — a work, a person or an idea to tie to a Journal note, or a theme someone added to your idea — you no longer tick ✓ or ✕: you tap a score. ✕ = no, it will not be suggested again; 1 to 5 = yes, and how much the link matters (5 = exactly). That score then ranks what the app recalls and suggests to you.',
  },
  // 3.1.127 (2026-11-29) — a document scan is an input (stream card, PC reading, Journal entry).
  // 3.1.129 (2026-11-29) — stream colours and the three switches.
  // 3.1.136 (2026-11-29) — one # / @ box and one link display everywhere; every work thumbnail opens its preview.
  // 3.16 (2026-11-30) — Kaizen numbers.
  // 3.17 (2026-11-30) — scanning a document from the computer.
  // 3.18 (2026-11-30) — a scan in the Journal is one folded card.
  // 3.22 (2026-12-01) — private lines; colours saved at a tap.
  // 3.29 (2026-12-01) — the ask in the idea sheets; cleaner cover readings; hiding a line all or nothing.
  wn_private_reminders_t: {
    fr: 'Vue d’ensemble, « À faire » : un nouveau rappel n’est visible que par vous',
    en: 'Overview, « To do »: a new reminder is visible only to you',
  },
  wn_private_reminders_d: {
    fr: 'Un rappel que vous créez est privé (🔒) : vous seul le voyez. Le bouton « Partager avec l’équipe » le montre aux autres ; un rappel destiné à quelqu’un d’autre est toujours partagé. Les dates dites dans une note vocale deviennent des rappels sur sa ligne du Journal.',
    en: 'A reminder you create is private (🔒): only you see it. The « Share with the team » button shows it to the others; a reminder meant for someone else is always shared. Dates spoken in a voice note become reminders on its Journal line.',
  },
  wn_idea_theme_link_t: {
    fr: 'Idées : relier une idée à un thème du catalogue',
    en: 'Ideas: link an idea to a catalogue theme',
  },
  wn_idea_theme_link_d: {
    fr: 'Sur la page d’une idée, le bouton « + Thème » la relie à un thème ; la page du thème montre ensuite toutes ses idées. Sur l’idée de quelqu’un d’autre, le thème que vous ajoutez lui est suggéré : son auteur le note de 0 à 5, ou le refuse.',
    en: 'On an idea’s page, the « + Theme » button links it to a theme; the theme’s page then shows all its ideas. On someone else’s idea, the theme you add is suggested to them: its author scores it from 0 to 5, or refuses it.',
  },
  wn_review_dictation_phone_t: {
    fr: 'Téléphone, fenêtre ⚑ Revue : « Dicter » écrit les mots pendant que vous parlez',
    en: 'Phone, ⚑ Review window: « Dictate » writes the words as you speak',
  },
  wn_review_dictation_phone_d: {
    fr: 'Dans la fenêtre ⚑ Revue du téléphone, « Dicter » affiche les mots au fur et à mesure, et ils restent dans le texte quand vous arrêtez ou envoyez. Si le micro est refusé, la fenêtre dit quoi faire.',
    en: 'In the ⚑ Review window on the phone, « Dictate » shows the words as you speak, and they stay in the text when you stop or send. If the microphone is refused, the window says what to do.',
  },
  wn_journal_graph_other_names_t: {
    fr: 'Fiche d’une personne : ses notes du Journal, et ses autres orthographes',
    en: 'Person’s card: its Journal notes, and its other spellings',
  },
  wn_journal_graph_other_names_d: {
    fr: 'Sur la fiche d’une personne, « Dans le Journal » liste les notes où elle est citée ; en italique, celles où le PC pense l’avoir reconnue. Le champ « Autres noms » garde ses autres orthographes (J Turell, Rodco…) : en tapant @, ou quand on cherche un doublon, la personne est retrouvée sous ces noms aussi.',
    en: 'On a person’s card, « In the Journal » lists the notes where they are named; in italics, those where the PC thinks it recognised them. The « Other names » field keeps their other spellings (J Turell, Rodco…): when you type @, or look for a duplicate, the person is found under those names too.',
  },
  wn_phone_idea_glimpse_t: {
    fr: 'Téléphone, page Aujourd’hui : une idée suggérée par le PC montre ce qu’elle contient',
    en: 'Phone, Today page: an idea the PC suggests shows what it holds',
  },
  wn_phone_idea_glimpse_d: {
    fr: 'Dans « Suggestions du PC » sur la page Aujourd’hui du téléphone, une idée suggérée affiche ses deux premières lignes : vous savez de quelle idée il s’agit sans l’ouvrir, et vous décidez tout de suite.',
    en: 'In « PC suggestions » on the phone’s Today page, a suggested idea shows its first two lines: you know which idea it is without opening it, and you decide right away.',
  },
  wn_idea_sheets_ask_t: {
    fr: 'Idées et Labo : un @nom resté seul est signalé avant l’enregistrement',
    en: 'Ideas and Lab: an @name left alone is flagged before saving',
  },
  wn_idea_sheets_ask_d: {
    fr: 'Quand vous écrivez dans une idée ou dans un essai du Labo (« Planter une idée »), un @nom que vous n’avez ni choisi dans la liste ni cherché déclenche la question « Choisir · Chercher » avant d’enregistrer, comme dans le Journal. Ainsi la personne est vraiment reliée, pas laissée en simple texte.',
    en: 'When you write in an idea or in a Lab trial (« Plant an idea »), an @name you neither picked from the list nor looked up triggers the « Choose · Look up » question before saving, as in the Journal. So the person is really linked, not left as plain text.',
  },
  wn_cover_reading_cleaner_t: {
    fr: 'Bibliothèque : la lecture d’une couverture se trompe moins',
    en: 'Library: reading a cover makes fewer mistakes',
  },
  wn_cover_reading_cleaner_d: {
    fr: 'Pour un magazine, les noms cités dans les titres d’articles de la couverture ne sont plus pris pour des auteurs. Si le PC n’arrive pas à lire une couverture, sa photo n’est plus gardée sur le livre.',
    en: 'For a magazine, names quoted in the article headlines on the cover are no longer taken for authors. If the PC cannot read a cover, its photo is no longer kept on the book.',
  },
  wn_journal_hide_whole_t: { fr: 'Journal : masquer une ligne d’un seul coup', en: 'Journal: hiding a line in one go' },
  wn_journal_hide_whole_d: {
    fr: 'Masquer une ligne masque ses corrections dans la même étape ; la réafficher ne ramène que les corrections masquées avec elle (jamais une correction écartée).',
    en: 'Hiding a line hides its corrections in the same step; showing it again brings back only the corrections hidden with it (never a discarded one).',
  },
  // 3.28 (2026-12-01) — a book's cover read by the PC; # finds works without accents.
  wn_book_cover_photo_t: {
    fr: 'Bibliothèque, fiche d’un livre : photographier la couverture remplit les champs',
    en: 'Library, a book’s sheet: photographing the cover fills in the fields',
  },
  wn_book_cover_photo_d: {
    fr: 'Le bouton « 📷 Couverture » : le PC lit le titre, l’auteur, l’éditeur et l’ISBN imprimés et remplit les champs vides ; vous vérifiez, puis « Enregistrer ». La photo reste sur le livre.',
    en: 'The « 📷 Cover » button: the PC reads the printed title, author, publisher and ISBN and fills the empty fields; you check, then « Save ». The photo stays on the book.',
  },
  wn_work_search_accents_t: {
    fr: 'Journal : # trouve une œuvre sans qu’on tape les accents',
    en: 'Journal: # finds a work without typing the accents',
  },
  wn_work_search_accents_d: {
    fr: 'Dans le Journal, # sert à citer une œuvre : « eglise » trouve « Église… », et plusieurs mots se cherchent dans n’importe quel ordre. L’idée à relier à une photo d’inspiration se cherche aussi en tapant.',
    en: 'In the Journal, # is how you name a work: « eglise » finds « Église… », and several words are found in any order. The idea to link to an inspiration photo is also found by typing.',
  },
  // 3.27 (2026-12-01) — ideas: found by typing, cards without import notes.
  wn_idea_search_typing_t: {
    fr: 'Journal : retrouver une idée en tapant quelques lettres',
    en: 'Journal: find an idea by typing a few letters',
  },
  wn_idea_search_typing_d: {
    fr: 'Dans le Journal, la liste « Relier » d’une note vocale et le champ « Idée » se filtrent en tapant, sans tenir compte des accents ni des majuscules (« soutine » trouve « Chaïm Soutine et l’oblique »). La carte d’une idée ou d’une note de recherche n’affiche plus le texte brut du fichier importé.',
    en: 'In the Journal, the « Link » list on a voice note and the « Idea » field filter as you type, ignoring accents and capitals (« soutine » finds « Chaïm Soutine et l’oblique »). The card of an idea or a research note no longer shows the raw text of the imported file.',
  },
  // 3.26 (2026-12-01) — Kaizen bug batch #85–#94.
  wn_phone_vault_fits_t: {
    fr: 'Téléphone, Coffre et page d’une idée : tout tient dans l’écran',
    en: 'Phone, Vault and an idea’s page: everything fits the screen',
  },
  wn_phone_vault_fits_d: {
    fr: 'Sur le téléphone, le Coffre ne dépasse plus de l’écran (la recherche et les boutons restent visibles) et la page d’une idée tient sur un petit écran.',
    en: 'On the phone, the Vault no longer runs past the screen (search and buttons stay visible) and an idea’s page fits a small screen.',
  },
  wn_tray_select_all_t: { fr: 'Sur ce PC : tout cocher, Maj+clic', en: 'On this PC: tick all, Shift+click' },
  wn_tray_select_all_d: {
    fr: 'Sur ce PC : tout cocher, Maj+clic pour une série ; les photos déjà dans le Journal ne sont plus proposées ; un jour sans rien dedans accepte maintenant des photos.',
    en: 'On this PC: tick all, Shift+click for a range; photos already in the Journal are no longer offered; a day with nothing on it now accepts photos.',
  },
  wn_research_reading_day_t: {
    fr: 'Journal : une recherche n’apparaît qu’une fois, au jour où vous l’avez lue',
    en: 'Journal: a research paper shows once, on the day you read it',
  },
  wn_research_reading_day_d: {
    fr: 'Une note de recherche s’affiche une seule fois dans le Journal, au jour où vous l’avez lue ; sa date de publication reste sur sa fiche.',
    en: 'A research note shows only once in the Journal, on the day you read it; its publication date stays on its card.',
  },
  wn_library_sheet_beside_t: {
    fr: 'Bibliothèque : la fiche d’un livre ne cache plus les colonnes',
    en: 'Library: a book’s sheet no longer hides the columns',
  },
  wn_library_sheet_beside_d: {
    fr: 'Ouvrir la fiche d’un livre ne recouvre plus les colonnes de la Bibliothèque : elle s’affiche à côté.',
    en: 'Opening a book’s sheet no longer covers the Library’s columns: it shows beside them.',
  },
  wn_contact_phone_code_t: {
    fr: 'Fiche d’une personne : l’indicatif d’un numéro suggéré va dans son champ',
    en: 'Person’s card: a suggested number’s country code goes in its own field',
  },
  wn_contact_phone_code_d: {
    fr: 'Quand le PC suggère un numéro de téléphone pour une personne, son indicatif (+33…) est rangé dans le champ prévu au lieu de rester collé au numéro.',
    en: 'When the PC suggests a phone number for a person, its country code (+33…) goes in the field made for it instead of staying stuck to the number.',
  },
  wn_scan_paste_drop_t: {
    fr: 'Ordinateur, Journal : coller ou glisser des images pour scanner un document',
    en: 'Desk, Journal: paste or drop images to scan a document',
  },
  wn_scan_paste_drop_d: {
    fr: 'Dans « Scanner un document », vous pouvez maintenant coller des images (Ctrl+V) ou les glisser depuis l’ordinateur.',
    en: 'In « Scan a document », you can now paste images (Ctrl+V) or drop them from the computer.',
  },
  wn_correction_revert_t: { fr: 'Corriger : écarter la correction', en: 'Correct: discard the correction' },
  wn_correction_revert_d: {
    fr: 'Corriger : « Écarter la correction » remet le texte d’origine.',
    en: 'Correct: « Discard the correction » puts the original text back.',
  },
  // 3.25 (2026-12-01) — names as links (#69), « + Personne » looked up and « Choisir · Chercher » (#92).
  wn_names_as_links_t: {
    fr: 'Journal : un nom écrit dans une ligne est suggéré comme lien, à valider',
    en: 'Journal: a name written in a line is suggested as a link, to confirm',
  },
  wn_names_as_links_d: {
    fr: 'Quand une ligne du Journal cite un nom (une fiche, « Monsieur X », le portrait qui va avec, le titre d’une idée), le PC suggère de le relier ; Pem le note de 0 à 5 (✕ = non), rien n’est relié sans lui. Dans la liste @, « + Personne » ou « + Référence » crée la fiche et le PC la cherche sur le web.',
    en: 'When a Journal line names someone or something (a card, « Monsieur X », the matching portrait, an idea’s title), the PC suggests linking it; Pem rates it 0 to 5 (✕ = no), nothing is linked without him. In the @ list, « + Person » or « + Reference » creates the card and the PC looks it up on the web.',
  },
  wn_at_word_ask_t: {
    fr: 'Journal : un @mot laissé seul est signalé avant l’enregistrement',
    en: 'Journal: an @word left alone is flagged before saving',
  },
  wn_at_word_ask_d: {
    fr: 'Si vous écrivez un @mot sans l’avoir choisi dans la liste ni cherché, le Journal demande « Choisir · Chercher » avant d’enregistrer.',
    en: 'If you write an @word without picking it from the list or looking it up, the Journal asks « Choose · Look up » before saving.',
  },
  // 3.24 (2026-12-01) — private voice notes, photos and scans.
  wn_media_private_t: {
    fr: 'Journal : une note vocale, photo ou scan devient privé avec sa ligne',
    en: 'Journal: a voice note, photo or scan goes private with its line',
  },
  wn_media_private_d: {
    fr: 'Quand une ligne du Journal est privée, sa note vocale, sa photo ou son scan le devient aussi : vous seul l’ouvrez ; les autres voient « 🔒 Privé · votre prénom » à la place.',
    en: 'When a Journal line is private, its voice note, photo or scan becomes private too: only you open it; others see « 🔒 Private · your first name » instead.',
  },
  // 3.23 (2026-12-01) — Kaizen batch (#73 #74 #75 #77 #78 #79 #80 #82).
  wn_note_line_aside_t: { fr: 'Fiche d’une œuvre : écarter une ligne de notes', en: 'Work card: set a note line aside' },
  wn_note_line_aside_d: {
    fr: 'Fiche d’une œuvre : « Écarter » sur une ligne de notes la retire du Journal et du Fil ; « Remettre » la ramène.',
    en: 'Work card: « Set aside » on a note line takes it out of the Journal and the feed; « Put back » brings it back.',
  },
  wn_reminder_done_fold_t: {
    fr: 'Journal : une ligne dont le rappel est fait se replie',
    en: 'Journal: a line whose reminder is done folds',
  },
  wn_reminder_done_fold_d: {
    fr: 'Quand le rappel d’une ligne du Journal est fait, la ligne se réduit à « ✓ Rappel fait » ; touchez-la pour la rouvrir.',
    en: 'When a Journal line’s reminder is done, the line shrinks to « ✓ Reminder done »; tap it to open it again.',
  },
  wn_voice_idea_chip_t: {
    fr: 'Journal : une note vocale montre l’idée à laquelle elle est reliée',
    en: 'Journal: a voice note shows the idea it is linked to',
  },
  wn_voice_idea_chip_d: {
    fr: 'Sur la carte d’une note vocale du Journal, l’idée à laquelle elle est reliée est affichée.',
    en: 'On a voice note’s card in the Journal, the idea it is linked to is shown.',
  },
  wn_suggest_work_number_t: {
    fr: 'Journal : une œuvre suggérée affiche son numéro',
    en: 'Journal: a suggested work shows its number',
  },
  wn_suggest_work_number_d: {
    fr: 'Dans le Journal, une œuvre suggérée par le PC montre son numéro (#1234) : utile quand elle n’a pas de photo. Son nom entier s’affiche au survol.',
    en: 'In the Journal, a work the PC suggests shows its number (#1234): useful when it has no photo. Its full name shows on hover.',
  },
  wn_in_the_vault_labels_t: {
    fr: 'Journal : recherches et scans s’appellent « Ressources du Coffre »',
    en: 'Journal: research notes and scans are called « Vault resources »',
  },
  wn_in_the_vault_labels_d: {
    fr: 'Dans le Journal, les notes de recherche et les documents scannés portent le même nom, « Ressources du Coffre », comme tous les papiers du Coffre.',
    en: 'In the Journal, research notes and scanned documents carry the same name, « Vault resources », like all the papers in the Vault.',
  },
  wn_pc_tray_result_t: { fr: 'Sur ce PC : ce qui est parti', en: 'On this PC: what was sent' },
  wn_pc_tray_result_d: {
    fr: 'Sur ce PC : après « Mettre sur ce jour », une ligne dit ce qui est parti, avec « Voir dans le jour » ; les écartées sont repliées.',
    en: 'On this PC: after « Put on this day », a line says what was sent, with « Show in the day »; set-aside photos start folded.',
  },
  wn_stream_private_t: {
    fr: 'Journal : rendre une de vos lignes privée, et filtrer par personne',
    en: 'Journal: make one of your lines private, and filter by person',
  },
  wn_stream_private_d: {
    fr: 'Dans le menu ⋯ d’une de vos lignes, « Rendre privé » (🔒) la cache à tous, Pem compris ; « Rendre visible à l’équipe » la partage à nouveau. Au-dessus du Journal, « Tous · Moi · un membre de l’équipe » filtre les lignes ; le choix reste sur l’appareil.',
    en: 'In the ⋯ menu of one of your lines, « Make private » (🔒) hides it from everyone, Pem included; « Show to the team » shares it again. Above the Journal, « All · Me · a team member » filters the lines; the choice stays on the device.',
  },
  wn_colours_inline_t: {
    fr: 'Journal : changer la couleur d’une ligne d’un seul toucher',
    en: 'Journal: change a line’s colour with one tap',
  },
  wn_colours_inline_d: {
    fr: 'Un toucher sur une couleur l’enregistre aussitôt, avec un bouton « Annuler ». Dans le Bureau IA, les couleurs devinées par le PC se changent directement sur la ligne.',
    en: 'A tap on a colour saves it at once, with an « Undo » button. In Bureau IA, the colours the PC guessed are changed right on the row.',
  },
  // 3.21 (2026-11-30) — the Bibliothèque; a suite shows once with its links; a research note → its idea; an idea's glimpse.
  wn_idea_glimpse_t: {
    fr: 'Journal : survoler une idée montre de quoi elle parle',
    en: 'Journal: hovering an idea shows what it is about',
  },
  wn_idea_glimpse_d: {
    fr: 'Survolez une idée (ou maintenez le doigt dessus) : on voit sa première ligne et l’image de son œuvre. Même chose sous les suggestions du PC (✦) et dans la liste qui s’ouvre avec #.',
    en: 'Hover over an idea (or press and hold): you see its first line and its work’s picture. The same under the PC’s suggestions (✦) and in the list that opens with #.',
  },
  wn_research_to_idea_t: {
    fr: 'Journal : relier une note de recherche à une idée',
    en: 'Journal: link a research note to an idea',
  },
  wn_research_to_idea_d: {
    fr: 'Sur une note de recherche, le bouton « → Idée » la relie à une idée : elle apparaît alors sur la page de l’idée et garde sa place dans le Journal.',
    en: 'On a research note, the « → Idea » button links it to an idea: it then shows on the idea’s page and keeps its place in the Journal.',
  },
  wn_suite_once_chips_t: {
    fr: 'Journal : une « suite » écrite le même jour s’affiche une seule fois',
    en: 'Journal: a « follow-up » written the same day shows only once',
  },
  wn_suite_once_chips_d: {
    fr: 'Une suite (la suite d’une ligne) écrite le même jour que sa ligne s’affiche une seule fois, sous la ligne, avec ses œuvres et ses personnes (aperçu au survol, ou en maintenant le doigt).',
    en: 'A follow-up (the continuation of a line) written the same day as its line shows only once, under the line, with its works and people (preview on hover, or press and hold).',
  },
  wn_library_t: {
    fr: 'Nouvelle page Bibliothèque : les livres des autres, avec leur auteur',
    en: 'New Library page: other people’s books, with their author',
  },
  wn_library_d: {
    fr: 'La Bibliothèque liste les livres des autres (à trouver, à lire, en cours, lus) avec leur auteur. Depuis une ligne du Journal : ⋯ puis « 📖 Livre » ; tapez # + titre ou auteur pour citer un livre ; le jour où vous l’avez lu, « Lu · titre » apparaît sur la page du jour. Un livre acheté devient une dépense (« Créer la dépense »), visible dans l’historique de l’auteur.',
    en: 'The Library lists other people’s books (to find, to read, reading, read) with their author. From a Journal line: ⋯ then « 📖 Book »; type # + title or author to name a book; on the day you read it, « Read · title » shows on that day’s page. A book you buy becomes an expense (« Create the expense »), shown in the author’s history.',
  },
  // 3.20 (2026-11-30) — a scan's pages as images; spheres under the role; the contact editor fits.
  wn_contact_editor_fits_t: {
    fr: 'Fiche d’une personne : la colonne de droite n’est plus coupée',
    en: 'Person’s card: the right column is no longer cut off',
  },
  wn_contact_editor_fits_d: {
    fr: 'Sur l’ordinateur, les champs Rôle, Nom, Naissance et Actif, à droite de la fiche, s’affichent en entier.',
    en: 'On the computer, the Role, Name, Birth and Active fields, on the right of the card, now show in full.',
  },
  wn_contact_spheres_identity_t: {
    fr: 'Fiche d’une personne : plusieurs sphères possibles',
    en: 'Person’s card: several spheres possible',
  },
  wn_contact_spheres_identity_d: {
    fr: 'Dans l’onglet Identité, sous le rôle, on choisit les sphères de la personne ; il peut y en avoir plusieurs (une galerie qui est aussi un atelier d’artiste).',
    en: 'On the Identity tab, under the role, you pick the person’s spheres; there can be several (a gallery that is also an artist’s workshop).',
  },
  wn_scan_pages_images_t: {
    fr: 'Scans : les pages sont gardées en images, le PDF se fait à la demande',
    en: 'Scans: pages are kept as images, the PDF is made on request',
  },
  wn_scan_pages_images_d: {
    fr: 'Un document scanné garde ses pages en images (plus léger). « Ouvrir » les montre ; « PDF » crée le fichier PDF quand vous le demandez.',
    en: 'A scanned document keeps its pages as images (lighter). « Open » shows them; « PDF » makes the PDF file when you ask.',
  },
  wn_vault_image_preview_t: { fr: 'Coffre : aperçu des images', en: 'Vault: image previews' },
  wn_vault_image_preview_d: {
    fr: 'Coffre : l’aperçu des images s’affiche de nouveau.',
    en: 'Vault: image previews show again.',
  },
  // 3.19 (2026-11-30) — a paper attached to its application.
  wn_stream_guess_seen_t: { fr: 'Bureau IA : couleurs devinées « Vu »', en: 'AI desk: guessed colours « Seen »' },
  wn_stream_guess_seen_d: {
    fr: 'Bureau IA : les couleurs devinées se marquent « Vu » (ou « Tout est vu ») et quittent la liste ; la couleur reste, et se change toujours dans le Journal.',
    en: 'AI desk: guessed colours can be marked « Seen » (or « All seen ») and leave the list; the colour stays and can still be changed in the Journal.',
  },
  wn_process_papers_t: {
    fr: 'Pipeline : rattacher un scan ou un papier du Coffre à son dossier',
    en: 'Pipeline: attach a scan or a Vault paper to its dossier',
  },
  wn_process_papers_d: {
    fr: 'Un scan ou un papier du Coffre se rattache à un dossier (« → Dossier » : candidature, exposition, édition…), et chaque dossier liste ses « Papiers ». Ceux d’une candidature suivent son statut (dossier Applications/En cours ou Passées) ; ceux des autres dossiers restent où ils sont.',
    en: 'A scan or a Vault paper can be attached to a dossier (« → Dossier »: application, exhibition, edition…), and each dossier lists its « Papers ». An application’s papers follow its status (folder Applications/Pending or Past); other dossiers’ papers stay where they are.',
  },
  wn_sale_no_address_note_t: {
    fr: 'Ventes : une note discrète quand l’adresse manque',
    en: 'Sales: a quiet note when the address is missing',
  },
  wn_sale_no_address_note_d: {
    fr: 'Une vente sans adresse affiche une petite note ; l’adresse reste facultative, rien n’est bloqué.',
    en: 'A sale with no address shows a small note; the address stays optional, nothing is blocked.',
  },
  wn_scan_one_card_t: {
    fr: 'Journal : un scan s’affiche en une seule carte repliée',
    en: 'Journal: a scan shows as one folded card',
  },
  wn_scan_one_card_d: {
    fr: 'Un scan mis dans le Journal est une carte : son nom, « Ouvrir le PDF », et son texte replié sur deux lignes (« Lire la suite »). « Corriger » permet de corriger ce texte. Les longues notes se replient aussi.',
    en: 'A scan put in the Journal is one card: its name, « Open the PDF », and its text folded to two lines (« Read more »). « Correct » lets you fix that text. Long notes fold too.',
  },
  wn_old_day_screens_retired_t: {
    fr: 'Journal : l’ancien écran jour par jour disparaît, tout est dans le fil',
    en: 'Journal: the old day-by-day screen is gone, everything is in the stream',
  },
  wn_old_day_screens_retired_d: {
    fr: 'Le Journal s’ouvre toujours sur le fil des jours. Pour les outils d’une séance (retirer une photo ou une ligne, avant / après, détails, « + séance ») : « Séance → » sur la carte de la séance, ou ⋯ puis « Séances, jour par jour ».',
    en: 'The Journal always opens on the stream of days. For a session’s tools (remove a photo or a line, before / after, details, « + session »): « Session → » on the session card, or ⋯ then « Sessions, day by day ».',
  },
  wn_desk_text_drop_t: {
    fr: 'Ordinateur, Journal : glisser un fichier texte sur un jour en fait une note',
    en: 'Desk, Journal: dropping a text file on a day makes it a note',
  },
  wn_desk_text_drop_d: {
    fr: 'Un fichier .md ou .txt déposé sur un jour du Journal devient une note de ce jour (une par fichier), avec sa mise en forme Markdown.',
    en: 'A .md or .txt file dropped on a day in the Journal becomes a note on that day (one per file), with its Markdown formatting.',
  },
  wn_desk_scan_t: {
    fr: 'Ordinateur, Journal : le bouton « 📄 Scanner un document »',
    en: 'Desk, Journal: the « 📄 Scan a document » button',
  },
  wn_desk_scan_d: {
    fr: 'En haut du Journal, « 📄 Scanner un document » : plusieurs pages déposées ensemble forment un seul document ; une image seule reste une photo. Les PDF ne sont pas encore lus.',
    en: 'At the top of the Journal, « 📄 Scan a document »: several pages dropped together make one document; a single image stays a photo. PDFs are not read yet.',
  },
  wn_overview_reminders_name_t: {
    fr: 'Vue d’ensemble : la carte « Rappels » liste tous les rappels',
    en: 'Overview: the « Reminders » card lists every reminder',
  },
  wn_overview_reminders_name_d: {
    fr: 'En haut de la Vue d’ensemble, la carte « Rappels » liste les vôtres, ceux de l’équipe et ceux des candidatures. Un clic l’agrandit ; « + Rappel » en ajoute un.',
    en: 'At the top of the Overview, the « Reminders » card lists yours, the team’s and the applications’. A click enlarges it; « + Reminder » adds one.',
  },
  wn_kaizen_numbers_t: {
    fr: 'Kaizen : chaque entrée a un numéro, qu’on peut chercher',
    en: 'Kaizen: every entry has a number you can search',
  },
  wn_kaizen_numbers_d: {
    fr: 'Chaque entrée de Kaizen affiche son numéro (#62) avant son titre, et la recherche trouve une entrée par son numéro.',
    en: 'Every Kaizen entry shows its number (#62) before its title, and search finds an entry by its number.',
  },
  wn_ai_card_over_desk_t: { fr: 'Bureau IA : la fiche s’ouvre sur place', en: 'AI desk: the card opens in place' },
  wn_ai_card_over_desk_d: {
    fr: '« Ouvrir et vérifier » et « Accepter » ouvrent la fiche contact par-dessus Bureau IA, sans changer d’onglet. Ctrl-clic ouvre toujours Contacts.',
    en: '« Open and check » and « Accept » open the contact card over the AI desk, without switching tabs. Ctrl-click still opens Contacts.',
  },
  wn_contact_popup_truth_t: {
    fr: 'Fiche d’une personne en fenêtre : « Enregistré » seulement si c’est vrai',
    en: 'Person’s card in a pop-up: « Saved » only when true',
  },
  wn_contact_popup_truth_d: {
    fr: 'Ouverte depuis une œuvre ou le Bureau IA, la fiche dit « Contact enregistré » et se ferme seulement si l’enregistrement a eu lieu. Si c’est refusé, elle reste ouverte avec votre saisie et explique pourquoi.',
    en: 'Opened from a work or Bureau IA, the card says « Contact saved » and closes only if the save happened. If refused, it stays open with what you typed and says why.',
  },
  // 3.15 (2026-11-30) — the ideas list wraps its titles.
  wn_sale_takeaway_warning_t: {
    fr: 'Vente : la case « Emportée aujourd’hui » explique ce qu’elle déclenche',
    en: 'Sale: the « Taken away today » box explains what it triggers',
  },
  wn_sale_takeaway_warning_d: {
    fr: 'Cochée, la case explique : dès le paiement complet, la vente passe à « Livrée », l’acheteur devient propriétaire et dépositaire de l’œuvre, ses 14 jours de retour commencent, et cela ne s’annule pas.',
    en: 'When ticked, the box explains: once paid in full, the sale becomes « Delivered », the buyer becomes the work’s owner and custodian, their 14 return days start, and this cannot be undone.',
  },
  wn_ideas_tree_wrap_t: {
    fr: 'Idées : un long titre passe à la ligne au lieu d’être coupé',
    en: 'Ideas: a long title wraps instead of being cut',
  },
  wn_ideas_tree_wrap_d: {
    fr: 'Sur l’ordinateur, un long titre d’idée s’affiche sur plusieurs lignes, et la colonne des idées est un peu plus large.',
    en: 'On the computer, a long idea title shows on several lines, and the ideas column is a little wider.',
  },
  // 3.14 (2026-11-30) — stream colours on every Journal item, the Coffre's subfolders.
  wn_stream_colours_2_t: {
    fr: 'Journal : chaque ligne porte une couleur (Création, Affaires, Opérations)',
    en: 'Journal: every line carries a colour (Creation, Business, Operations)',
  },
  wn_stream_colours_2_d: {
    fr: 'Notes écrites, notes vocales, scans et notes de recherche ont leur couleur sur le bord. Pour la changer : cliquer le bord à l’ordinateur, appui long au téléphone ; votre changement attend l’accord de Pem. La barre du Journal reste en haut.',
    en: 'Written notes, voice notes, scans and research notes have their colour on the edge. To change it: click the edge on the computer, long-press on the phone; your change waits for Pem’s OK. The Journal bar stays at the top.',
  },
  wn_vault_subfolders_t: {
    fr: 'Coffre : un dossier qui ne contient que des sous-dossiers les montre',
    en: 'Vault: a folder holding only subfolders shows them',
  },
  wn_vault_subfolders_d: {
    fr: 'Sur l’ordinateur, ouvrir un tel dossier affiche ses sous-dossiers au lieu de « Aucun résultat ».',
    en: 'On the computer, opening such a folder shows its subfolders instead of « No results ».',
  },
  wn_contact_social_at_t: {
    fr: 'Fiche d’une personne : un compte Instagram ou LinkedIn s’affiche « @nom »',
    en: 'Person’s card: an Instagram or LinkedIn account shows as « @name »',
  },
  wn_contact_social_at_d: {
    fr: 'Un compte Instagram, LinkedIn ou Facebook s’affiche « @nom » au lieu de son adresse web complète ; le lien ouvre la même page.',
    en: 'An Instagram, LinkedIn or Facebook account shows as « @name » instead of its full web address; the link opens the same page.',
  },
  wn_ai_summary_fr_en_t: { fr: 'Bureau IA : descriptions en français ou en anglais', en: 'AI desk: descriptions in French or English' },
  wn_ai_summary_fr_en_d: {
    fr: 'La description proposée pour une fiche est en français ou en anglais. Une autre langue est traduite une fois, sinon laissée vide. En acceptant, elle remplit les notes vides de la fiche ; un point sur « À propos » le signale.',
    en: 'The description proposed for a card is in French or English. Another language is translated once, otherwise left empty. On accepting, it fills the card’s empty notes; a dot on « About » shows it.',
  },
  wn_map_work_pins_t: {
    fr: 'Carte, mode Œuvres : numéro, propriétaire et dépositaire de chaque œuvre',
    en: 'Map, Works mode: each work’s number, owner and custodian',
  },
  wn_map_work_pins_d: {
    fr: 'En mode Œuvres, chaque œuvre montre son numéro, son propriétaire et son dépositaire ; sa vignette ouvre sa fiche par-dessus la carte. Les filtres Thème et Technique se replient sur une ligne.',
    en: 'In Works mode, each work shows its number, owner and custodian; its thumbnail opens its card over the map. The Theme and Technique filters fold to one line.',
  },
  // 3.13 (2026-11-30) — Kaizen tools pinned, AI desk at a glance, studio access folded.
  wn_kaizen_sticky_t: {
    fr: 'Kaizen : les outils restent en haut quand la liste défile',
    en: 'Kaizen: the tools stay at the top while the list scrolls',
  },
  wn_kaizen_sticky_d: {
    fr: '« + Nouvelle entrée », la recherche et le choix « En cours » / « Faites » restent visibles en haut de Kaizen quand on fait défiler la liste.',
    en: '« + New entry », search and the « Live » / « Done » choice stay visible at the top of Kaizen while you scroll the list.',
  },
  wn_ai_desk_glance_t: { fr: 'Bureau IA : tout d’un coup d’œil', en: 'AI desk: everything at a glance' },
  wn_ai_desk_glance_d: {
    fr: 'En haut : ce qui attend, par file, et « Tout lancer ». Puis ce qui est à vérifier. Le détail des tâches est replié. Les comptes qu’un site cite seulement (des artistes d’une résidence, par exemple) sont rangés à part et ne vont jamais sur la fiche.',
    en: 'At the top: what is waiting, per queue, and « Run everything ». Then what is to check. The task details are folded. Accounts a site only cites (a residency’s artists, for example) are kept apart and never go on the card.',
  },
  wn_contact_access_folded_t: { fr: 'Fiche contact : « Accès atelier » en bas, replié', en: 'Contact card: « Studio access » at the bottom, folded' },
  wn_contact_access_folded_d: {
    fr: 'L’accès à l’atelier est en bas de l’onglet identité, replié. Il s’ouvre tout seul pour les membres de l’équipe.',
    en: 'Studio access is at the bottom of the identity tab, folded. It opens by itself for team members.',
  },
  // 3.12 (2026-11-30) — Kaizen #47.
  wn_idea_stage_icons_t: {
    fr: 'Idées : graine, pousse et arbre sont dessinés',
    en: 'Ideas: seed, sprout and tree are drawn',
  },
  wn_idea_stage_icons_d: {
    fr: 'Les trois étapes d’une idée sont dessinées sur une ligne de sol : une graine en terre, une pousse, un arbre. C’est pareil sur l’ordinateur et sur le téléphone.',
    en: 'An idea’s three stages are drawn on a ground line: a seed in the soil, a sprout, a tree. It is the same on the computer and the phone.',
  },
  // 3.11 (2026-11-30) — dictation language, the version button, long review texts, AI desk « Tout lancer ».
  wn_dictation_lang_t: {
    fr: 'Journal : choisir FR ou EN à côté de chaque « Dicter »',
    en: 'Journal: pick FR or EN beside each « Dictate »',
  },
  wn_dictation_lang_d: {
    fr: 'Le choix FR / EN à côté de « Dicter » est la langue que vous parlez, pas celle de l’app. Il est retenu sur cet appareil.',
    en: 'The FR / EN choice beside « Dictate » is the language you speak, not the app’s. It is remembered on this device.',
  },
  wn_version_button_t: {
    fr: 'Barre du haut : le numéro de version ouvre les nouveautés',
    en: 'Top bar: the version number opens what’s new',
  },
  wn_version_button_d: {
    fr: 'Le numéro de version est dans la barre du haut, avec sa date (v3.13 · 30/11 : la 13e mise à jour de la version 3). Un clic ouvre cette liste de nouveautés à tout moment.',
    en: 'The version number is in the top bar, with its date (v3.13 · 30/11: the 13th update of version 3). One click opens this list of what’s new at any time.',
  },
  wn_review_long_text_t: {
    fr: '⚑ Revue : un long message dicté n’est plus coupé',
    en: '⚑ Review: a long dictated message is no longer cut',
  },
  wn_review_long_text_d: {
    fr: 'Un signalement dicté d’une traite est gardé en entier : le titre reprend son début, le texte complet est dessous.',
    en: 'A report dictated in one go is kept whole: the title takes its start, the full text is below.',
  },
  wn_ai_run_all_t: { fr: 'Bureau IA : « Tout lancer »', en: 'AI desk: « Run everything »' },
  wn_ai_run_all_d: {
    fr: 'Un seul bouton lance tout ce qui attend, en un passage. Ce qu’il faut vérifier est en haut ; chaque site relu dit pourquoi il l’a été.',
    en: 'One button runs everything waiting, in one pass. What needs checking is at the top; each site re-read says why.',
  },
  // 3.10 (2026-11-30) — Kaizen #40–#42.
  wn_idea_paste_image_t: {
    fr: 'Idées : coller une capture d’écran, et #numéros du titre cliquables',
    en: 'Ideas: paste a screenshot, and clickable #numbers in the title',
  },
  wn_idea_paste_image_d: {
    fr: 'Dans une idée, une capture collée ou glissée dans « Écrire dans cette idée » devient une photo du jour liée à l’idée. Les #numéros du titre d’une idée sont de vrais liens, avec leur vignette. Sur le téléphone, « Rappels sans projet » ne serre plus le texte.',
    en: 'In an idea, a screenshot pasted or dropped into « Write in this idea » becomes a photo of the day linked to the idea. The #numbers in an idea’s title are real links, with their thumbnail. On the phone, « Reminders with no project » no longer squeezes the text.',
  },
  // 3.9 (2026-11-30) — the provenance box.
  wn_provenance_box_t: { fr: 'Provenance : le passé d’une œuvre, étape par étape', en: 'Provenance: a work’s past, step by step' },
  wn_provenance_box_d: {
    fr: 'Fiche de l’œuvre → Objet → Provenance : don, vente, succession, prêt, dépôt, perdu, retrouvé — de qui, à qui, une date (« c. » possible) et une note avec @ et #. La dernière étape met à jour le propriétaire et le détenteur ; une vente passée compte dans Revenus au prix noté, jamais au prix catalogue ; l’Historique et la Garde datent le changement par l’étape (« noté le »). « Supprimer » remet l’œuvre comme avant.',
    en: 'Work card → Object → Provenance: gift, sale, inheritance, loan, deposit, lost, found — from whom, to whom, a date (« c. » allowed) and a note with @ and #. The latest step updates the owner and holder; a past sale counts in Revenue at the price noted, never the catalogue price; the History and Custody date the change by the step (« noted on »). « Delete » puts the work back as it was.',
  },
  // 3.8 (2026-11-30) — « À faire » and « c. » dates.
  wn_todo_reminders_t: {
    fr: 'Journal et Vue d’ensemble : un rappel sur une ligne, avec une date',
    en: 'Journal and Overview: a reminder on a line, with a date',
  },
  wn_todo_reminders_d: {
    fr: '« + Rappel » sur la Vue d’ensemble, ou ⏰ sur une ligne du Journal : choisissez une date et « Pour » quelqu’un de l’équipe. La liste « À faire » est sur la Vue d’ensemble et sur Aujourd’hui ; ✓ le coche et une ligne « ✓ Fait » reste sur le jour. Le rappel d’une ligne en attente de validation se voit une fois la ligne acceptée.',
    en: '« + Reminder » on the Overview, or ⏰ on a Journal line: pick a date and « For » someone in the team. The « To do » list is on the Overview and on Today; ✓ ticks it and a « ✓ Done » line stays on the day. A reminder on a line waiting for approval shows once the line is accepted.',
  },
  wn_circa_dates_t: {
    fr: 'Dates « c. 1999 » et « années 1990 » pour une œuvre, une personne, une note',
    en: '« c. 1999 » and « 1990s » dates for a work, a person, a note',
  },
  wn_circa_dates_d: {
    fr: 'Une date peut être approximative (« c. 1999 ») ou une décennie (« années 1990 »), pour une œuvre, une personne, une note ou un document. Partout la même règle : « c. 1999 » se range en 1999 et sort en cherchant 1996 à 2002 ; une décennie se range à son année de fin. La Vue d’ensemble compte les dates à préciser.',
    en: 'A date can be approximate (« c. 1999 ») or a decade (« 1990s »), for a work, a person, a note or a document. The same rule everywhere: « c. 1999 » sorts in 1999 and shows up when you search 1996 to 2002; a decade sorts at its last year. The Overview counts the dates still to firm up.',
  },
  // 3.7 (2026-11-30) — @name looked up by the studio PC.
  wn_name_lookup_t: {
    fr: 'Journal : un @nom sans fiche est cherché par le PC de l’atelier',
    en: 'Journal: an @name with no card is looked up by the studio PC',
  },
  wn_name_lookup_d: {
    fr: 'Un @nom qui ne correspond à aucune fiche reste dans le texte, souligné en pointillé (« recherche en attente »). Le PC de l’atelier le cherche (Wikidata, OpenStreetMap, son site) ; quand la fiche est acceptée, le nom devient un lien cliquable.',
    en: 'An @name that matches no card stays in the text, dotted underline (« lookup pending »). The studio PC looks it up (Wikidata, OpenStreetMap, its website); once the card is accepted, the name becomes a clickable link.',
  },
  wn_name_lookup_desk_t: { fr: 'Bureau IA : fiches trouvées sur le web', en: 'AI desk: cards found on the web' },
  wn_name_lookup_desk_d: {
    fr: 'Pour chaque @nom cherché : la fiche proposée, chaque valeur avec la page où elle a été lue, « Accepter », « C’est une fiche existante » (proposé d’abord si une fiche porte déjà ce nom) ou « Ignorer ». Les sites des contacts sont relus peu à peu, et « Relire son site » sur demande.',
    en: 'For each @name looked up: the proposed card, each value with the page it was read on, « Accept », « It’s an existing card » (offered first when a card already has that name) or « Ignore ». Contacts’ websites are re-read a few at a time, and « Re-read its site » on demand.',
  },
  // 3.6 (2026-11-29 evening) — the big builds.
  wn_test_stamp_t: {
    fr: 'Journal : l’interrupteur « Test » marque un essai pour qu’il ne compte pas',
    en: 'Journal: the « Test » switch marks a trial so it does not count',
  },
  wn_test_stamp_d: {
    fr: 'Sur chaque saisie (note, voix, photo), l’interrupteur « Test » la marque : elle s’affiche grisée avec TEST dans le Journal. On peut aussi la marquer ou non après coup, avec « Marquer comme test » / « Ce n’est pas un test » dans son menu ⋯.',
    en: 'On every capture (note, voice, photo), the « Test » switch marks it: it shows greyed with TEST in the Journal. You can also mark or unmark it afterwards, with « Mark as test » / « Not a test » in its ⋯ menu.',
  },
  wn_test_purge_t: { fr: '« Supprimer les tests » : tous les essais partent d’un coup', en: '« Delete tests »: every trial goes at once' },
  wn_test_purge_d: {
    fr: 'Dans le menu ⋯ du Journal (☰ sur le téléphone), l’administrateur voit la liste des tests et les supprime ensemble ; leurs fichiers vont à la corbeille. Une note test qu’une vraie note cite, que le Laboratoire utilise ou dont le document est classé reste, avec la raison.',
    en: 'In the Journal ⋯ menu (☰ on the phone), the admin sees the list of tests and deletes them together; their files go to the recycle bin. A test note a real note cites, the Laboratory uses, or whose document is filed stays, with the reason.',
  },
  wn_phone_outbox_t: {
    fr: 'Téléphone, menu ☰ : garder les envois jusqu’au Wi-Fi',
    en: 'Phone, ☰ menu: hold uploads until Wi-Fi',
  },
  wn_phone_outbox_d: {
    fr: '« Garder les envois jusqu’au Wi-Fi » garde sur le téléphone les lignes écrites, les notes vocales et les photos ; « Envoyer » les envoie en une fois, et chaque ligne arrive au jour où elle a été écrite.',
    en: '« Hold uploads until Wi-Fi » keeps written lines, voice notes and photos on the phone; « Send » sends them all at once, and each line lands on the day it was written.',
  },
  wn_edition_copies_t: {
    fr: 'Pipeline : une vente ou un dépôt d’édition montre les numéros de ses exemplaires',
    en: 'Pipeline: an edition’s sale or deposit shows its copies’ numbers',
  },
  wn_edition_copies_d: {
    fr: 'Sur la carte d’une vente ou d’un dépôt qui porte des exemplaires d’une édition, les numéros de chaque tirage sont affichés sur toute l’édition (n° 1–20 · n° 21–30), et chaque colis liste ses propres exemplaires.',
    en: 'On the card of a sale or deposit carrying copies of an edition, each printing’s numbers are shown across the whole edition (no. 1–20 · no. 21–30), and each box lists its own copies.',
  },
  wn_first_note_line_t: {
    fr: 'Nouvelle œuvre : le texte tapé devient la première ligne de ses notes',
    en: 'New work: the text typed becomes the first line of its notes',
  },
  wn_first_note_line_d: {
    fr: 'Le texte saisi en créant une œuvre devient la première ligne de ses notes ; les rapports, l’export, les fiches de sélection et la comparaison lisent ces notes. Si la note n’a pas pu être enregistrée, un message le dit.',
    en: 'The text typed when creating a work becomes the first line of its notes; reports, export, selection cards and compare read those notes. If the note could not be saved, a message says so.',
  },
  wn_active_studios_t: { fr: 'Ateliers actifs : une adresse devient un atelier, avec ses dates', en: 'Active studios: an address becomes a studio, with its dates' },
  wn_active_studios_d: {
    fr: '« En faire un atelier » sur une adresse d’un contact ; dans Équipement, les dates d’usage d’un atelier ; les anciens se rangent sous « Anciens ateliers », et un lieu n’est proposé qu’aux dates où il servait.',
    en: '« Make it a studio » on a contact’s address; in Equipment, a studio’s dates in use; former ones fold under « Former studios », and a place is offered only for the dates it was in use.',
  },
  // 3.5 (2026-11-29) — the inputs day.
  wn_inv_select_in_sight_t: {
    fr: 'Téléphone, Œuvres : la case ☐ « Sélectionner » à côté de liste / grille',
    en: 'Phone, Works: the ☐ « Select » box beside list / grid',
  },
  wn_inv_select_in_sight_d: {
    fr: 'La case ☐ à côté du choix liste / grille lance la sélection, aussi en grille (où un appui long montre l’image en grand). La barre du bas propose Tout, Source, Corbeille, puis Modifier · Diaporama · Export.',
    en: 'The ☐ box beside the list / grid choice starts selecting, in the grid too (where a long press shows the picture large). The bar below offers All, Source, Trash, then Edit · Slideshow · Export.',
  },
  wn_stream_reread_on_return_t: {
    fr: 'Journal : il se met à jour tout seul quand vous y revenez',
    en: 'Journal: it updates itself when you come back',
  },
  wn_stream_reread_on_return_d: {
    fr: 'Si vous revenez sur le Journal après 20 secondes ailleurs (une autre appli, un autre onglet), les jours affichés sont relus : ce qui a été ajouté, corrigé ou supprimé entre-temps apparaît sans recharger la page.',
    en: 'If you come back to the Journal after 20 seconds elsewhere (another app, another tab), the days on screen are read again: what was added, corrected or deleted meanwhile shows without reloading the page.',
  },
  wn_one_link_box_t: {
    fr: 'Journal : # cite une œuvre, @ une personne, partout où l’on écrit',
    en: 'Journal: # names a work, @ a person, wherever you type',
  },
  wn_one_link_box_d: {
    fr: 'Partout où l’on écrit dans le Journal (et dans l’« Essai » du Laboratoire), # propose une œuvre ou une idée et @ une personne ; le choix devient un lien cliquable, affiché pareil sur toutes les cartes. Chaque vignette d’œuvre (Journal, recherche ☰, Diffusion, Tri) s’agrandit au survol, ou à l’appui long sur le téléphone.',
    en: 'Wherever you type in the Journal (and in the Laboratory « Trial »), # offers a work or an idea and @ a person; the choice becomes a clickable link, shown the same way on every card. Every work thumbnail (Journal, ☰ search, Broadcast, Triage) enlarges on hover, or on long press on the phone.',
  },
  wn_move_to_day_t: {
    fr: 'Journal : « Placer sur un autre jour » demande une date et vous y emmène',
    en: 'Journal: « Place on another day » asks for a date and takes you there',
  },
  wn_move_to_day_d: {
    fr: 'Le champ du jour est vide (plus de mois ni d’année à régler) ; le Journal s’ouvre sur ce jour, entoure la note, et le message reste jusqu’à « OK ». Après un saut dans le passé, remonter recharge les jours plus récents.',
    en: 'The day field is empty (no month or year to set); the Journal opens on that day, rings the note, and the message stays until « OK ». After a jump into the past, scrolling up loads the newer days again.',
  },
  wn_team_inputs_wait_t: {
    fr: 'Journal : ce que vous ajoutez attend l’accord de Pem',
    en: 'Journal: what you add waits for Pem’s OK',
  },
  wn_team_inputs_wait_d: {
    fr: 'Une note, un vocal, une photo, un scan ou un partage que vous ajoutez au Journal attend que Pem l’accepte ; vous le voyez marqué « En attente de Pem ». Les fichiers d’un partage (PDF…) vont tout de suite au Coffre ; seule la ligne du Journal attend.',
    en: 'A note, voice note, photo, scan or share you add to the Journal waits for Pem to accept it; you see it marked « Waiting for Pem ». A share’s files (PDF…) go to the Vault at once; only the Journal line waits.',
  },
  wn_team_inputs_decide_t: { fr: '« N à décider » : accepter, plus tard, refuser', en: '« N to decide »: accept, later, refuse' },
  wn_team_inputs_decide_d: {
    fr: '« N à décider » dans l’en-tête du Journal, le Fil et la Vue d’ensemble : Accepter, Plus tard (grisé pour l’auteur), Refuser. Accepter garde la suite et l’idée née de ce moment.',
    en: '« N to decide » in the Journal header, the Fil and the Overview: Accept, Later (greyed for the author), Refuse. Accepting keeps the suite and the idea born from that moment.',
  },
  wn_voice_subject_shown_t: {
    fr: 'Journal : le sujet d’une note vocale s’affiche en gras au-dessus du son',
    en: 'Journal: a voice note’s subject shows in bold above the sound',
  },
  wn_voice_subject_shown_d: {
    fr: 'Le sujet que vous avez tapé s’affiche en gras au-dessus du son, avec ses liens cliquables (#œuvre, site, mail, téléphone).',
    en: 'The subject you typed shows in bold above the sound, with its clickable links (#work, site, e-mail, phone).',
  },
  wn_kaizen_app_first_t: {
    fr: 'Kaizen : « App » en premier, et le nombre de remarques ouvertes',
    en: 'Kaizen: « App » first, and the number of open reports',
  },
  wn_kaizen_app_first_d: {
    fr: 'Kaizen s’ouvre sur « App », et le nombre à côté de « Opérations & Stratégie » est celui des remarques App pas encore vérifiées, sur le téléphone comme au bureau. Sur le téléphone, on colle une capture par appui long dans le texte puis « Coller ». Le titre du jour montre aussi la date (« Aujourd’hui · 29/11 »).',
    en: 'Kaizen opens on « App », and the number beside « Opérations & Stratégie » is the App reports not yet verified, on phone and desk. On the phone, paste a screenshot with a long press in the text then « Paste ». The day heading also shows the date (« Today · 29/11 »).',
  },
  wn_scans_by_words_t: {
    fr: 'Recherche ☰ et ⌘K : retrouver un scan par son nom ou son texte',
    en: '☰ and ⌘K search: find a scan by its name or its text',
  },
  wn_scans_by_words_d: {
    fr: 'Dans la recherche ☰ et ⌘K, un scan se trouve par son nom ou par le texte que le PC a lu ; un toucher ouvre son jour. Sur le téléphone, une note de recherche ou un scan montre ses boutons au-dessus du texte, et la page de lecture a un bouton « Retour ».',
    en: 'In the ☰ and ⌘K search, a scan is found by its name or by the text the PC read; a tap opens its day. On the phone, a research note or a scan shows its buttons above the text, and the reading page has a « Back » button.',
  },
  wn_notes_by_words_t: {
    fr: 'Recherche ☰ et ⌘K : retrouver une note ou un vocal par ses mots',
    en: '☰ and ⌘K search: find a note or a voice note by its words',
  },
  wn_notes_by_words_d: {
    fr: 'Dans la recherche du menu ☰ (⌘K au bureau), on trouve les notes écrites et les notes vocales dont le texte contient vos mots, les plus récentes d’abord ; un toucher ouvre le jour. Cela marche même PC éteint. Pour un administrateur : après avoir retiré une photo, « Remettre » l’annule pendant 8 secondes.',
    en: 'In the ☰ menu search (⌘K on the desk), you find written notes and voice notes whose text holds your words, newest first; a tap opens the day. It works even with the PC off. For an admin: after removing a photo, « Remettre » undoes it for 8 seconds.',
  },
  wn_journal_auto_links_t: {
    fr: 'Journal : adresses web, e-mails et numéros de téléphone deviennent cliquables',
    en: 'Journal: web addresses, e-mails and phone numbers become clickable',
  },
  wn_journal_auto_links_d: {
    fr: 'Dans toutes les cartes du Journal, même sans « https:// » (lequipe.fr) : un toucher ouvre le site, écrit le mail ou appelle. Après « Écrire », le Journal descend jusqu’à la note que vous venez d’enregistrer.',
    en: 'On every Journal card, even without « https:// » (lequipe.fr): a tap opens the site, writes the e-mail or calls. After « Écrire », the Journal scrolls to the note you just saved.',
  },
  wn_share_to_journal_t: { fr: 'Partager vers PEM met la chose sur la page du jour', en: 'Sharing to PEM puts it on today’s page' },
  wn_share_to_journal_d: {
    fr: 'Une photo partagée devient une photo d’inspiration du jour (avec le titre et le texte partagés), un lien ou un texte une note, un PDF va au Coffre et est cité dans une note. Rien n’attend ; si le dépôt échoue, le partage reste 30 jours dans Réception partage. Le formulaire de Réception partage, lui, garde les choix (œuvre, contact, Coffre…).',
    en: 'A shared photo becomes an inspiration photo of the day (with the shared title and text), a link or text a note, a PDF goes to the Vault and is named in a note. Nothing waits; if it cannot land, the share stays 30 days in Share inbox. The form on the Share inbox screen keeps the choices (work, contact, Vault…).',
  },
  wn_voice_empty_refused_t: {
    fr: 'Journal : une note vocale sans son est refusée, plus enregistrée vide',
    en: 'Journal: a voice note with no sound is refused, no longer saved empty',
  },
  wn_voice_empty_refused_d: {
    fr: 'Le téléphone le signale au lieu de garder une note muette. Et #equipe, sans accent, montre aussi la note vocale à l’équipe.',
    en: 'The phone says so instead of keeping a silent note. And #equipe, without the accent, also shows the voice note to the team.',
  },
  wn_stream_colours_t: {
    fr: 'Journal : trois filtres de couleur, Création, Affaires, Opérations',
    en: 'Journal: three colour filters, Creation, Business, Operations',
  },
  wn_stream_colours_d: {
    fr: 'Chaque élément d’une journée a un bord de couleur selon sa nature. Trois interrupteurs en haut du Journal montrent ou cachent chaque famille ; le choix reste sur l’appareil.',
    en: 'Each item of a day has a coloured edge by its kind. Three switches at the top of the Journal show or hide each family; the choice stays on the device.',
  },
  // 3.1.128 (2026-11-29) — research notes in the Journal stream.
  wn_research_in_stream_t: {
    fr: 'Journal : une note de recherche s’affiche en une ligne qu’on déplie',
    en: 'Journal: a research note shows as one line you unfold',
  },
  wn_research_in_stream_d: {
    fr: 'Une note de recherche apparaît sur sa journée, en une ligne. Touchez-la pour la lire sur place, mise en forme ; « Replier » revient au fil, « Ouvrir dans un onglet » l’affiche seule. Elle est aussi dans le Coffre, dossier « Recherche ».',
    en: 'A research note shows on its day, as one line. Tap it to read it in place, formatted; « Fold » goes back to the stream, « Open in a tab » shows it alone. It is also in the Vault, folder « Recherche ».',
  },
  wn_scan_to_journal_t: {
    fr: 'Journal : un document scanné s’affiche aussitôt, et le PC en lit le texte',
    en: 'Journal: a scanned document shows at once, and the PC reads its text',
  },
  wn_scan_to_journal_d: {
    fr: 'Sur le téléphone, après « Générer le PDF », on revient à la journée et le scan y apparaît tout de suite. Le PC lit son texte à son prochain passage ; touchez le scan pour le lire sur place, puis « Mettre dans le Journal » pour en faire une ligne à relier à une idée, une œuvre ou une personne. Une page couchée est signalée « non lue ». Le PDF reste dans le Coffre.',
    en: 'On the phone, after « Générer le PDF », you return to the day and the scan shows there at once. The PC reads its text on its next pass; tap the scan to read it in place, then « Mettre dans le Journal » to make it a line you can link to an idea, a work or a person. A page lying on its side is marked « not read ». The PDF stays in the Vault.',
  },
  // 3.1.126 (2026-11-29) — document scan: pages straight.
  wn_scan_pages_straight_t: {
    fr: 'Téléphone, scan de document : touchez une page pour la tourner',
    en: 'Phone, document scan: tap a page to turn it',
  },
  wn_scan_pages_straight_d: {
    fr: 'Chaque page part dans le PDF comme sa vignette la montre : touchez-la pour la tourner d’un quart de tour. Une photo plus large que haute donne une page en paysage, et son texte n’est plus couché.',
    en: 'Each page goes into the PDF as its thumbnail shows it: tap it to turn it a quarter turn. A picture wider than tall gets a landscape page, and its text no longer lies on its side.',
  },
  // 3.1.126 (2026-11-29) — phone capture box (DoubleTapCapture.md).
  wn_capture_fork_box_t: {
    fr: 'Téléphone, Journal : toucher deux fois une zone vide ouvre la boîte de capture',
    en: 'Phone, Journal: double-tapping an empty area opens the capture box',
  },
  wn_capture_fork_box_d: {
    fr: 'Touchez deux fois une partie vide de l’écran : une petite boîte s’ouvre au-dessus de la barre, sans clavier ni micro. Touchez la ligne pour écrire, 🎙️ pour une note vocale, 📄 pour un document (photo, photothèque ou fichier). Le raccourci « Toucher le dos » ouvre la même boîte au lieu de la carte d’écriture.',
    en: 'Double-tap an empty part of the screen: a small box opens above the bar, with no keyboard and no microphone. Touch the line to write, 🎙️ for a voice note, 📄 for a document (photo, library or file). The « Back Tap » shortcut opens the same box instead of the writing card.',
  },
  // 3.1.125 (2026-11-29) — Production column manager behind a server door.
  wn_prod_column_keep_t: {
    fr: 'Production : une colonne qui contient encore des tâches ne se supprime plus',
    en: 'Production: a column that still holds tasks can no longer be deleted',
  },
  wn_prod_column_keep_d: {
    fr: 'Supprimer une colonne qui porte encore des tâches, cochées ou non, est refusé : un message donne leur nombre et rien n’est effacé.',
    en: 'Deleting a column that still holds tasks, ticked or not, is refused: a message gives their number and nothing is erased.',
  },
  // 3.1.124 (2026-11-29) — Journal idea changes as one card per session.
  wn_journal_idea_cards_t: {
    fr: 'Journal : les changements d’idées d’une même heure forment une carte « Idées »',
    en: 'Journal: idea changes within the same hour form one « Ideas » card',
  },
  wn_journal_idea_cards_d: {
    fr: 'Dans le Journal, les changements d’idées faits à moins d’une heure d’écart forment une seule carte « Idées », à l’heure du premier : une ligne par idée avec ce qui a changé (plantée, renommée, texte ×n). Votre nom n’y figure pas, celui d’un autre membre oui. Toucher la ligne ouvre ses changements heure par heure ; toucher le nom ouvre l’idée.',
    en: 'In the Journal, idea changes made less than an hour apart form one « Ideas » card, at the time of the first: one line per idea with what changed (planted, renamed, text ×n). Your own name is not shown; another member’s is. Tap the line to see its changes hour by hour; tap the name to open the idea.',
  },
  // 3.1.123 (2026-11-29) — before the freeze: MasterPlan §5 steps 7, 8, 9 + inline titles.
  wn_receipts_book_t: {
    fr: 'Revenus & dépenses : un « Livre des recettes » pour la déclaration',
    en: 'Revenue & expenses: a « Receipts book » for the tax return',
  },
  wn_receipts_book_d: {
    fr: '« Revenus & dépenses → Livre des recettes » liste chaque paiement reçu à sa date, les remboursements en négatif, un total par mois et pour l’année. On l’exporte en CSV ou PDF pour la déclaration micro-BNC.',
    en: '« Revenue & expenses → Receipts book » lists every payment received on its day, refunds as negatives, a total per month and for the year. Export it as CSV or PDF for the micro-BNC return.',
  },
  wn_record_post_t: {
    fr: 'Diffusion : « + Publication » note un post Instagram déjà publié',
    en: 'Broadcast: « + Post » records an Instagram post already published',
  },
  wn_record_post_d: {
    fr: 'Collez le lien du post, cochez les œuvres (celle de la fiche est déjà cochée) et la date. Chaque œuvre garde dans sa fiche la ligne « Publié sur Instagram — lien », et Diffusion la montre « à la main ».',
    en: 'Paste the post’s link, tick the works (the card’s work is already ticked) and the date. Each work keeps the line « Posted on Instagram — link » on its card, and Diffusion shows it « by hand ».',
  },
  wn_inline_title_t: {
    fr: 'Œuvres, ordinateur : modifier un titre directement dans la liste',
    en: 'Works, desk: edit a title right in the list',
  },
  wn_inline_title_d: {
    fr: 'Cliquez un titre dans la liste pour le changer. Entrée enregistre et ouvre le titre suivant, Tab passe à la ligne suivante tant que rien n’est tapé, Échap annule. Pour l’équipe, le changement est soumis à Pem pour accord.',
    en: 'Click a title in the list to change it. Enter saves and opens the next title, Tab moves to the next row while nothing is typed, Esc cancels. For the team, the change is sent to Pem for approval.',
  },
  wn_tab_usage_t: { fr: 'Onglets — 30 jours', en: 'Tabs — 30 days' },
  wn_tab_usage_d: {
    fr: 'Vue d’ensemble : une carte compte, pour chaque onglet, les jours où il a été ouvert et le nombre d’ouvertures sur 30 jours (toute l’équipe ; le téléphone /hub compte comme Journal). C’est la base de la liste « à retirer » de janvier.',
    en: 'Overview: a card counts, for each tab, the days it was opened and the number of opens over 30 days (the whole team; the phone /hub counts as Journal). It is the basis for January’s « to remove » list.',
  },
  // 3.1.115 (2026-11-28 night) — Œuvres and Suivi on the phone (PhonePattern.md).
  wn_production_phone_t: {
    fr: 'Téléphone, Production : une étape à la fois',
    en: 'Phone, Production: one stage at a time',
  },
  wn_production_phone_d: {
    fr: 'Touchez une étape en haut (avec son nombre d’œuvres) pour voir sa colonne en pleine largeur. Le bureau garde toutes les colonnes côte à côte.',
    en: 'Tap a stage at the top (with its number of works) to see its column full width. The desk keeps all the columns side by side.',
  },
  wn_safer_saves_t: {
    fr: 'Enregistrements plus sûrs : contacts, commandes, notes, photos',
    en: 'Safer saves: contacts, orders, notes, photos',
  },
  wn_safer_saves_d: {
    fr: 'La modification groupée des contacts enregistre toutes les fiches ou aucune, et nomme celle qui est refusée. Un texte partagé vers une œuvre (ou une note de modification groupée) devient une ligne de « Commentaires & notes » ; une note posée sur plusieurs œuvres à la fois apparaît une seule fois dans le Journal du jour, avec ses œuvres. Annuler une commande se fait d’un seul coup. Le compteur des contacts ne compte plus les fiches archivées ; le badge Commandes compte toutes les commandes ouvertes. Une photo ajoutée plus tard à un jour passé affiche « ajouté le … » sur le téléphone, et une photo en attente montre le jour où elle ira.',
    en: 'Editing several Contacts at once saves all the cards or none, and names the one refused. Text shared to a work (or a batch-edit note) becomes a line in « Commentaires & notes »; a note put on several works at once shows once on the Journal’s day, with its works. Cancelling an order happens in one go. The Contacts counter no longer counts archived cards; the Orders badge counts every open order. A photo added later to a past day shows « added on … » on the phone, and a photo waiting to be sent shows the day it will go to.',
  },
  wn_works_in_boxes_t: {
    fr: 'Une œuvre rangée dans une boîte de l’atelier indique où elle est, partout',
    en: 'A work stored in a studio box says where it is, everywhere',
  },
  wn_works_in_boxes_d: {
    fr: 'Une œuvre rangée dans une boîte de l’atelier dit où elle est partout : fiche (avec « sorti de … »), liste des œuvres, rapports, carte. Le Scanner range et sort les œuvres ; l’Équipement montre les sorties ; le menu ☰ du téléphone montre les scans en attente.',
    en: 'A work stored in a studio box says where it is everywhere: work card (with « out of … »), works list, reports, map. The Scanner stores and takes out works; Équipement lists the ones taken out; the phone’s ☰ menu shows scans waiting.',
  },
  wn_complete_pass_t: { fr: 'Compléter : une œuvre à la fois', en: 'Complete: one work at a time' },
  wn_complete_pass_d: {
    fr: 'Sur le téléphone, Vue d’ensemble → Santé des données : touchez Dimensions, Année, Technique, Support ou Titre — chaque œuvre arrive avec son image, vous tapez la valeur, « Je ne sais pas » passe à la suivante. La passe des années en fait partie. Les chiffres de « Santé des données » sont maintenant comptés par la base.',
    en: 'On the phone, Overview → Data health: tap Dimensions, Year, Technique, Support or Title — each work comes with its image, you type the value, « I don’t know » moves on. The year pass is part of it. The « Data health » numbers are now counted by the database.',
  },
  wn_qr_labels_places_t: {
    fr: 'Stock, Lieux : chaque lieu a un code et une étiquette QR à imprimer',
    en: 'Stock, Places: each place has a code and a QR label to print',
  },
  wn_qr_labels_places_d: {
    fr: 'Chaque lieu a un code (MRS-1-3…) et une étiquette QR à imprimer (feuille Avery J8160). La page d’un lieu montre ses objets, matériaux et œuvres, en liste PDF / CSV. Le Scanner lit les QR sur iPhone.',
    en: 'Each place has a code (MRS-1-3…) and a QR label to print (Avery J8160 sheet). A place’s page shows its equipment, materials and works, as a PDF / CSV list. The Scanner reads QR codes on the iPhone.',
  },
  wn_editions_t: {
    fr: 'Œuvres : une édition est une seule fiche, avec ses tirages et ses épreuves',
    en: 'Works: an edition is one entry, with its runs and its copies',
  },
  wn_editions_d: {
    fr: 'Une édition (gravure, tirage photo…) est une seule fiche : ses tirages, et les épreuves vendues, offertes ou en dépôt — au numéro quand on le connaît (7/30), sinon au nombre (10 chez la galerie). Épreuves d’artiste (EA), hors commerce (HC), épreuves d’imprimeur (EI) et bon à tirer (BAT) se comptent à part. La carte montre « 5 vendues · 7 sorties · 8 au studio ». Dans une commande, choisissez le numéro ou le nombre, et d’où viennent les épreuves.',
    en: 'An edition (print, photo run…) is one entry: its runs, and the copies sold, given or on deposit — by number when known (7/30), otherwise by count (10 at the gallery). Artist’s proofs (AP), hors commerce (HC), printer’s proofs (PP) and the bon à tirer (BAT) are counted apart. The card shows « 5 sold · 7 out · 8 in the studio ». In an order, pick the number or the count, and where the copies come from.',
  },
  wn_phone_works_t: {
    fr: 'Téléphone, Œuvres : recherche en haut, filtres, sélection par appui long',
    en: 'Phone, Works: search on top, filters, selection by long press',
  },
  wn_phone_works_d: {
    fr: 'La recherche reste en haut (#n, 1-20, texte) ; « Filtres » ouvre une feuille (État, Thème, Groupe, Période, Lieu, Source, Couleur, Trier) avec « Voir n œuvres ». Lignes avec vignette ou grille de 3. Appui long sur une ligne : sélection, puis Tout / Source / Corbeille (annulable). La case à droite = prêt à diffuser ; appui long sur la vignette = loupe.',
    en: 'Search stays at the top (#n, 1-20, text); « Filters » opens a sheet (State, Theme, Group, Period, Place, Source, Colour, Sort) with « Show n works ». Rows with a thumbnail or a 3-column grid. Long press a row to select, then All / Source / Trash (can be undone). The box on the right = ready to broadcast; long press the thumbnail = loupe.',
  },
  wn_phone_suivi_t: {
    fr: 'Téléphone, Suivi : les dossiers rangés par prochaine étape',
    en: 'Phone, Follow-up: projects ordered by next step',
  },
  wn_phone_suivi_d: {
    fr: 'Les rappels sont en haut (✓ pour marquer lu), puis les dossiers rangés par prochaine étape (en rouge si en retard). Recherche, « En retard » / « Cette semaine », « Filtres » (Statut, Échéance, Type). Un dossier s’ouvre en feuille : statut, étapes à cocher, « ignorer le retard », liens, Modifier. « … » → le mois en liste.',
    en: 'Reminders are on top (✓ to mark read), then projects ordered by next step (red when overdue). Search, « Overdue » / « This week », « Filters » (Status, Due, Type). A project opens as a sheet: status, steps to tick, « ignore overdue », links, Edit. « … » → the month as a list.',
  },
  // 3.1.112 (2026-11-28 eve) — review window; phone pattern on Coffre, Rapports, Fiscal, Audit, Contacts; « Envoyer au PC »; Laboratoire.
  wn_phone_journal_pinned_t: {
    fr: 'Téléphone, Journal : ☰ et « ✦ n » restent en haut quand on défile',
    en: 'Phone, Journal: ☰ and « ✦ n » stay at the top while you scroll',
  },
  wn_phone_journal_pinned_d: {
    fr: '☰ → Journal ouvre le Journal du jour (plus l’ancienne liste). En faisant défiler, ☰ et le bouton « ✦ n » restent en haut ; « ✦ » ouvre le jour le plus ancien qui a des suggestions du PC à décider. Les adresses web des notes s’ouvrent aussi sur la page d’un jour.',
    en: '☰ → Journal opens today’s Journal (not the old list). While scrolling, ☰ and the « ✦ n » button stay at the top; « ✦ » opens the oldest day with PC suggestions to decide. Web addresses in notes open on a day page too.',
  },
  wn_review_paste_drop_t: {
    fr: '⚑ Revue : coller ou glisser une capture d’écran',
    en: '⚑ Review: paste or drop a screenshot',
  },
  wn_review_paste_drop_d: {
    fr: 'Dans la fenêtre ⚑ : Win+Maj+S puis Ctrl+V, ou glissez une image. Le bouton 📷 laisse Chrome demander quel onglet filmer : choisissez celui de l’app.',
    en: 'In the ⚑ window: Win+Shift+S then Ctrl+V, or drop an image. The 📷 button lets Chrome ask which tab to capture: pick the app’s tab.',
  },
  wn_pc_launch_link_t: { fr: '« Lancer sur ce PC » réparé', en: '« Run on this PC » fixed' },
  wn_pc_launch_link_d: {
    fr: 'Bureau IA et « Préparer les nouvelles » lancent l’IA du PC par un vrai clic ; la barre jaune ne reste plus bloquée. Une fois sur le PC : relancer scripts/register-ai-agent.ps1, puis Chrome demande « Ouvrir pem-ai ? » — cocher « toujours ».',
    en: 'Bureau IA and « Prepare the new ones » start the PC’s AI with a real click; the yellow bar no longer hangs. Once on the PC: re-run scripts/register-ai-agent.ps1, then Chrome asks « Open pem-ai? » — tick « always ».',
  },
  wn_year_pass_t: { fr: 'La passe des années', en: 'The year pass' },
  wn_year_pass_d: {
    fr: 'Menu ☰ → Catalogue → « Passe des années » : les œuvres sans année, une à une sur le téléphone, avec les années déjà connues de leurs thèmes. La sélection Therapeia / Paréidolie d’abord, puis les dessins.',
    en: 'Menu ☰ → Catalogue → « Year pass »: works with no year, one at a time on the phone, with the years already known in their themes. The Therapeia / Paréidolie selection first, then the drawings.',
  },
  wn_contacts_phone_labels_list_t: {
    fr: 'Fiche d’une personne : le libellé d’un numéro se choisit dans une liste',
    en: 'Person’s card: a number’s label is chosen from a list',
  },
  wn_contacts_phone_labels_list_d: {
    fr: 'Le libellé d’un numéro de téléphone se choisit dans une liste : Mobile, Domicile, Travail, Autre.',
    en: 'A phone number’s label is chosen from a list: Mobile, Home, Work, Other.',
  },
  wn_review_phone_t: {
    fr: 'Téléphone, menu ☰ : le bouton ⚑ signale un bug ou note une idée',
    en: 'Phone, ☰ menu: the ⚑ button reports a bug or notes an idea',
  },
  wn_review_phone_d: {
    fr: 'Dans le menu ☰ : signaler un bug ou noter une idée sur l’écran ouvert, au clavier ou à la voix, avec des captures prises dans Photos.',
    en: 'In the ☰ menu: report a bug or note an idea about the open screen, typed or dictated, with screenshots from Photos.',
  },
  wn_equipment_photo_t: {
    fr: 'Stock, Équipement : une photo par objet',
    en: 'Stock, Equipment: a photo per item',
  },
  wn_equipment_photo_d: {
    fr: 'La fiche d’un objet prend une photo (« 📷 Photo ») ; la liste la montre en vignette.',
    en: 'An item’s card takes a photo (« 📷 Photo »); the list shows it as a thumbnail.',
  },
  wn_laboratoire_book_t: { fr: 'Laboratoire : « 📖 Livre »', en: 'Laboratoire: « 📖 Book »' },
  wn_laboratoire_book_d: {
    fr: 'Le Laboratoire se lit comme un livre, chapitre par chapitre : buts, règles, recettes, conjectures et leurs grilles.',
    en: 'The Laboratoire reads as a book, chapter by chapter: aims, rules, recipes, conjectures and their grids.',
  },
  wn_review_window_t: {
    fr: '⚑ Revue : signaler un bug ou noter une idée sans quitter la page',
    en: '⚑ Review: report a bug or note an idea without leaving the page',
  },
  wn_review_window_d: {
    fr: 'En haut de l’Atelier (ou Ctrl+Maj+K), une petite fenêtre reste au-dessus de Chrome : écrire ou dicter, montrer l’élément, ajouter des captures. Un bug va dans Kaizen « App » avec la page et la version ; une idée dans le Journal du jour. Un signalement de l’équipe attend l’accord de Pem.',
    en: 'At the top of the Atelier (or Ctrl+Shift+K), a small window stays on top of Chrome: write or dictate, point at the element, add screenshots. A bug goes to Kaizen « App » with the page and the build; an idea to today’s Journal. A team report waits for Pem’s OK.',
  },
  wn_phone_pattern_tabs_t: {
    fr: 'Téléphone, Contacts, Coffre, Rapports : recherche, puces, une ligne par élément',
    en: 'Phone, Contacts, Vault, Reports: search, chips, one row per item',
  },
  wn_phone_pattern_tabs_d: {
    fr: 'Contacts, Coffre, Rapports, Fiscal et Audit s’affichent comme le Stock : une recherche, des filtres en puces, une ligne par élément ; un toucher ouvre la fiche. Les actions secondaires sont sous « … ».',
    en: 'Contacts, Vault, Reports, Fiscal and Audit look like Stock: one search, filters as chips, one row per item; a tap opens the card. Secondary actions are under « … ».',
  },
  wn_equipment_send_pc_t: {
    fr: 'Stock, Équipement : « Envoyer au PC » nomme les objets dits',
    en: 'Stock, Equipment: « Send to the PC » names the items you said',
  },
  wn_equipment_send_pc_d: {
    fr: 'Après « 🎙️ Dire », le PC de l’atelier nomme les objets (IA locale, rien ne sort de l’atelier) ; ils reviennent sous « Suggéré par le PC », à cocher.',
    en: 'After « 🎙️ Say », the studio PC names the objects (local AI, nothing leaves the studio); they come back under « Suggested by the PC », to tick.',
  },
  wn_laboratoire_screens_t: { fr: 'Laboratoire : l’arbre, la fiche recette et « Essai »', en: 'Laboratoire: the tree, the recipe card and « Trial »' },
  wn_laboratoire_screens_d: {
    fr: 'Dans Idées → Laboratoire : chapitres, recettes et conjectures dans l’ordre ; la fiche (ingrédients, étapes, grille des limites) ; « Essai » depuis le téléphone, noté sur le jour et dans la grille.',
    en: 'In Ideas → Laboratoire: chapters, recipes and conjectures in order; the card (ingredients, steps, grid of limits); « Trial » from the phone, written on the day and in the grid.',
  },
  // 3.1.110 (2026-11-27) — phone bar tap / hold; found work: year + « Terminée ? »; contacts on the phone; theme / group changes everywhere.
  // 3.1.111 (2026-11-28) — phone labels by type; private cards; clearer save messages; Équipement; Fil « Revenir ».
  wn_contacts_phone_label_type_t: {
    fr: 'Fiche d’une personne : le libellé d’un numéro suit son type',
    en: 'Person’s card: a number’s label follows its type',
  },
  wn_contacts_phone_label_type_d: {
    fr: 'Un numéro tapé ou modifié sur une fiche prend « Mobile » si c’est un portable et « Home » si c’est un fixe (au lieu de « Mobile » par défaut) ; « Travail » et les libellés choisis restent.',
    en: 'A number typed or changed on a card gets « Mobile » if it is a mobile and « Home » if it is a landline (instead of « Mobile » by default); « Work » and chosen labels stay.',
  },
  wn_contacts_private_admin_t: {
    fr: 'Fiche privée : en lecture seule pour l’équipe',
    en: 'Private card: read-only for the team',
  },
  wn_contacts_private_admin_d: {
    fr: 'Une fiche marquée privée s’ouvre en lecture pour l’équipe : « Enregistrer » est désactivé avec « Fiche privée : seul un administrateur peut la modifier ».',
    en: 'A card marked private opens read-only for the team: « Save » is disabled with « Private card: only an admin can change it ».',
  },
  wn_work_save_clear_messages_t: {
    fr: 'Œuvres : messages d’enregistrement plus clairs',
    en: 'Works: clearer save messages',
  },
  wn_work_save_clear_messages_d: {
    fr: 'Si un contact choisi sur la fiche a été supprimé entre-temps, le message le dit. Au téléphone, une modification faite hors ligne dont la réponse s’était perdue dit « peut-être déjà enregistrée — ouvrez la fiche » au lieu de « Pas enregistré ».',
    en: 'If a contact chosen on the card was deleted meanwhile, the message says so. On the phone, an offline change whose answer was lost says « perhaps already saved — open the card » instead of « Not saved ».',
  },
  wn_stock_phone_list_t: {
    fr: 'Téléphone, Stock : la liste s’ouvre d’abord, avec recherche et filtres',
    en: 'Phone, Stock: the list opens first, with search and filters',
  },
  wn_stock_phone_list_d: {
    fr: 'Stock s’ouvre sur la liste : une recherche qui reste en haut, des filtres en une touche (Pigment, Liant, Équipement) ; « Filtres » ouvre une feuille avec catégories, fournisseurs et stock bas, puis « Voir n articles » ; « … » pour l’export, « + » pour un nouvel article. Le titre en haut ne chevauche plus le nombre d’œuvres.',
    en: 'Stock opens on the list: a search that stays at the top, one-tap filters (Pigment, Binder, Equipment); « Filters » opens a sheet with categories, suppliers and low stock, then « Show n items »; « … » for export, « + » for a new item. The title at the top no longer runs into the works count.',
  },
  wn_stock_equipment_view_t: {
    fr: 'Stock : la vue « Équipement » liste l’atelier lieu par lieu',
    en: 'Stock: the « Equipment » view lists the studio place by place',
  },
  wn_stock_equipment_view_d: {
    fr: 'Stock › Équipement montre l’atelier lieu par lieu (zone, meuble, boîte) et ce qui s’y trouve ; chaque objet a sa fiche (état, année d’arrivée, lieu, notes). Devant une étagère, « 🎙️ Dire » : dites ou tapez ce qu’il y a, cochez les lignes suggérées, « Ajouter ». Le découpage se fait sur l’appareil, rien n’est envoyé ailleurs.',
    en: 'Stock › Equipment shows the studio place by place (zone, furniture, box) and what sits there; each item has its card (condition, year it arrived, place, notes). At a shelf, « 🎙️ Say »: say or type what is there, tick the suggested lines, « Add ». The split happens on the device, nothing is sent anywhere.',
  },
  wn_stock_save_safe_t: {
    fr: 'Stock : un enregistrement ne recouvre plus un changement plus récent',
    en: 'Stock: a save no longer overwrites a more recent change',
  },
  wn_stock_save_safe_d: {
    fr: 'Si un article a changé ailleurs (Comptage, réception d’une commande, Équipement, un autre appareil) depuis que vous l’avez ouvert, l’enregistrement est refusé et la fiche se rouvre sur la dernière version. Comptage dit quelles lignes n’ont pas été enregistrées et les garde.',
    en: 'If an item changed elsewhere (Count, order received, Equipment, another device) since you opened it, the save is refused and the card reopens on the latest version. Count names the lines that were not saved and keeps them.',
  },
  wn_stock_equipment_t: {
    fr: 'Stock : une catégorie « Équipement » pour les outils durables',
    en: 'Stock: an « Equipment » category for durable tools',
  },
  wn_stock_equipment_d: {
    fr: 'Les outils durables de l’atelier (molette, balance, plaque chauffante…) se rangent dans le Stock sous « Équipement ».',
    en: 'Durable studio tools (muller, scale, hot plate…) go into Stock under « Equipment ».',
  },
  wn_fil_revert_safe_t: { fr: 'Fil : « Revenir » n’efface plus un changement plus récent', en: 'Fil: « Undo » no longer wipes a later change' },
  wn_fil_revert_safe_d: {
    fr: '« Revenir » sur un changement de fiche par l’équipe refuse si le champ a encore changé depuis (« Pas annulé : … »), au lieu de l’écraser.',
    en: '« Undo » on a team change to a card refuses if the field changed again since (« Not undone: … »), instead of overwriting it.',
  },
  wn_phone_bar_tap_hold_t: {
    fr: 'Téléphone, barre du bas : un toucher fait, un appui long propose d’autres choix',
    en: 'Phone, bottom bar: a tap does, a long press offers other choices',
  },
  wn_phone_bar_tap_hold_d: {
    fr: 'Un toucher fait l’action la plus courante, sans carte intermédiaire : 📷 Photo → inspiration du jour (ou document), 🖼️ Œuvre → nouvelle œuvre, 🎙️ Vocal → l’enregistrement démarre. Maintenir ½ s empile les autres choix au-dessus du bouton (document, carte de visite, QR ; reprise, session terrain ; 🎧 import de Dictaphone) : glissez le pouce sur l’un et relâchez. « maintenir : n choix » sous chaque bouton le rappelle.',
    en: 'A tap does the most common action, with no card in between: 📷 Photo → today’s inspiration (or document), 🖼️ Work → new work, 🎙️ Voice → recording starts. Holding ½ s stacks the other choices above the button (document, business card, QR; reprise, field session; 🎧 Voice Memos import): slide your thumb onto one and release. « hold: n choices » under each button is the reminder.',
  },
  wn_contacts_phone_form_t: {
    fr: 'Fiche d’une personne : les numéros de téléphone ont tous la même forme',
    en: 'Person’s card: phone numbers all have the same form',
  },
  wn_contacts_phone_form_d: {
    fr: 'Un numéro saisi ou modifié sur une fiche est rangé avec son indicatif, groupé comme dans son pays (« +33 6 74 89 02 54 ») ; le pays vient du numéro, sinon de l’adresse de la fiche, sinon la France. La recherche des Contacts et des fournisseurs trouve un numéro tapé de n’importe quelle façon (« 06 74… », « +33 6… », « 674890 »).',
    en: 'A number typed or changed on a card is stored with its country code, grouped as in its country (« +33 6 74 89 02 54 »); the country comes from the number, else the card’s address, else France. Contacts and supplier search find a number typed any way (« 06 74… », « +33 6… », « 674890 »).',
  },
  wn_voice_pause_import_t: {
    fr: 'Journal : mettre une note vocale en pause, importer un enregistrement du Dictaphone',
    en: 'Journal: pause a voice note, import a Voice Memos recording',
  },
  wn_voice_pause_import_d: {
    fr: 'Pendant une note vocale, « ⏸ Pause » puis « ▶ Reprendre » continuent la même note ; l’écran reste allumé, même en pause. « 🎧 Importer un enregistrement » (maintenir 🎙️ Vocal sur le téléphone, à côté de 🎤 dans le Journal du bureau) range un fichier de Dictaphone au jour où il a été enregistré, transcrit comme une note vocale.',
    en: 'During a voice note, « ⏸ Pause » then « ▶ Resume » continue the same note; the screen stays on, even when paused. « 🎧 Import a recording » (hold 🎙️ Voice on the phone, beside 🎤 in the desk Journal) files a Voice Memos recording on the day it was recorded, transcribed like a voice note.',
  },
  wn_found_work_flow_t: {
    fr: 'Œuvre retrouvée : l’app demande l’année et « Terminée ? »',
    en: 'Found work: the app asks the year and « Finished? »',
  },
  wn_found_work_flow_d: {
    fr: 'En choisissant « Ancienne — retrouvée » (nouvelle œuvre sur le téléphone ou le bureau ; dans la fiche pour un administrateur), l’app demande l’année si elle est connue et « Terminée ? ». Si oui, la production finit cette année-là et l’œuvre est cataloguée si elle a une photo (sinon un message le dit). L’historique commence par « Retrouvée — œuvre oubliée, jamais cataloguée (année) ».',
    en: 'When « Older — found » is chosen (new work on the phone or desk; in the card for an admin), the app asks the year if known and « Finished? ». If yes, production ends that year and the work is catalogued if it has a photo (otherwise a message says so). The history starts with « Retrouvée — œuvre oubliée, jamais cataloguée (year) ».',
  },
  wn_contacts_phone_list_t: {
    fr: 'Téléphone, Contacts : une liste de noms au lieu du tableau',
    en: 'Phone, Contacts: a list of names instead of the table',
  },
  wn_contacts_phone_list_d: {
    fr: 'La recherche des contacts prend toute la largeur et la liste devient une liste de noms (rôle, ville, œuvres) au lieu du tableau du bureau.',
    en: 'The contacts search takes the full width and the list becomes a list of names (role, city, works) instead of the desk table.',
  },
  wn_themes_refresh_everywhere_t: {
    fr: 'Thèmes et groupes : un changement se voit partout sans recharger la page',
    en: 'Themes and groups: a change shows everywhere without reloading',
  },
  wn_themes_refresh_everywhere_d: {
    fr: 'Un thème ou un groupe créé, renommé, supprimé ou copié dans Thèmes, une sélection d’exposition, ou une œuvre retirée dans la Constellation : les filtres de l’Inventaire, les choix de la fiche et les pastilles des œuvres suivent sans recharger la page.',
    en: 'A theme or group made, renamed, deleted or copied in Themes, an exhibition selection, or a work removed in the Constellation: Inventory filters, the card pickers and the works’ chips follow without reloading the page.',
  },
  // 3.1.109 (2026-11-27) — phone menu: Pipeline tile, « Ventes », « Tout le reste » open; « Tous les champs » goes back.
  wn_phone_menu_pipeline_t: {
    fr: 'Téléphone, menu « Aller à » : Pipeline remplace Logistique, Commandes devient Ventes',
    en: 'Phone, « Go to » menu: Pipeline replaces Logistics, Orders becomes Sales',
  },
  wn_phone_menu_pipeline_d: {
    fr: 'Dans « Aller à », une tuile Pipeline (dossiers en cours) remplace Logistique, qui passe dans « Tout le reste ». La tuile Commandes s’appelle Ventes. « Tout le reste » est ouvert : chaque page est à un geste.',
    en: 'In « Go to », a Pipeline tile (open dossiers) replaces Logistics, which moves into « Everything else ». The Orders tile is now called Sales. « Everything else » is open: every page is one tap away.',
  },
  wn_phone_all_fields_back_t: {
    fr: 'Téléphone, nouvelle œuvre : « ← Formulaire court » après « Tous les champs »',
    en: 'Phone, new work: « ← Short form » after « All fields »',
  },
  wn_phone_all_fields_back_d: {
    fr: 'Une nouvelle œuvre passée en « Tous les champs » revient au formulaire court avec « ← Formulaire court », en gardant titre, technique, support, format, dimensions, origine et photos. Le formulaire complet défile d’un seul bloc, n’a plus qu’un « Retour » en bas, et montre d’abord les thèmes qui ont des œuvres (les autres sous « + n autres »).',
    en: 'A new work moved to « All fields » goes back to the short form with « ← Short form », keeping title, technique, support, format, size, origin and photos. The full form scrolls as one block, has a single « Back » at the bottom, and shows the themes that have works first (the rest under « + n more »).',
  },
  // 3.1.108 (2026-11-26) — phone Journal shows a line / voice note at once; « Ancienne — retrouvée ».
  wn_journal_phone_at_once_t: {
    fr: 'Téléphone, Journal : une ligne ou un vocal apparaît dès l’enregistrement',
    en: 'Phone, Journal: a line or a voice note shows as soon as it is saved',
  },
  wn_journal_phone_at_once_d: {
    fr: 'Une ligne écrite ou une note vocale apparaît dans le Journal dès qu’elle est enregistrée : plus besoin d’ajouter une image pour la voir. En ajoutant une photo d’inspiration, le bouton dit « Envoi… » puis le résultat.',
    en: 'A written line or a voice note shows in the Journal as soon as it is saved: no need to add an image to see it. When adding an inspiration photo, the button says « Sending… » then the result.',
  },
  wn_work_found_t: {
    fr: 'Téléphone, nouvelle œuvre : choisir « Nouvelle » ou « Ancienne — retrouvée »',
    en: 'Phone, new work: pick « New » or « Older — found »',
  },
  wn_work_found_d: {
    fr: 'Comme sur l’ordinateur, une nouvelle œuvre est « Nouvelle » ou « Ancienne — retrouvée ». Une œuvre retrouvée n’est plus comptée comme commencée aujourd’hui. Pem peut corriger ce choix dans la fiche de l’œuvre.',
    en: 'As on the desk, a new work is « New » or « Older — found ». A found work no longer counts as started today. Pem can correct the choice in the work card.',
  },
  // 3.1.103 (2026-11-23) — desk Journal capture (admin).
  // 3.1.107 (2026-11-23) — custody and life dates in the person timeline; four-tab contact editor.
  wn_person_custody_tabs_t: {
    fr: 'Personne : l’historique de ses œuvres, et « Modifier » en onglets',
    en: 'Person: the history of their works, and « Edit » in tabs',
  },
  wn_person_custody_tabs_d: {
    fr: 'Sur la page d’une personne, la chronologie indique aussi quand elle est devenue propriétaire, gardienne ou acheteuse d’une œuvre, ainsi que ses dates de naissance et de décès. Le bouton « Modifier » s’ouvre en quatre onglets (Identité, Adresses, À propos, Relations) : on trouve plus vite ce qu’on cherche.',
    en: 'On a person’s page, the timeline now also shows when they became the owner, holder or buyer of a work, along with their birth and death dates. The « Edit » button opens in four tabs (Identity, Addresses, About, Relations), so you find what you need faster.',
  },
  // 3.1.106 (2026-11-23) — people: spheres, dates, links, timeline, moments, archive; capture date.
  wn_people_crm_t: {
    fr: 'Personne : sphères, liens, et « + Moment » pour noter un échange',
    en: 'Person: spheres, links, and « + Moment » to note an exchange',
  },
  wn_people_crm_d: {
    fr: 'Sur la page d’une personne, vous voyez ses sphères (collectionneur, galerie, ami…), ses dates de naissance et de décès, ses liens avec d’autres personnes et avec les œuvres qui l’intéressent, et la chronologie de tout ce qui s’est passé avec elle. « + Moment » note un appel, une visite ou un courrier, à la voix ou au clavier, et il apparaît aussi dans le Journal du jour ; une fiche qu’on ne suit plus s’archive (menu ⋯) au lieu d’être supprimée, et n’est plus proposée quand on choisit une personne.',
    en: 'On a person’s page you see their spheres (collector, gallery, friend…), birth and death dates, links to other people and to the works they are interested in, and the timeline of everything that happened with them. « + Moment » records a call, a visit or a letter, by voice or keyboard, and it also shows in that day’s Journal; a card you no longer follow is archived (⋯ menu) instead of deleted, and is no longer offered when you choose a person.',
  },
  wn_capture_new_work_t: {
    fr: 'Fiche œuvre : une œuvre créée sans origine compte comme nouvelle',
    en: 'Work card: a work created without an origin counts as new',
  },
  wn_capture_new_work_d: {
    fr: 'Quand vous créez une œuvre sans dire d’où elle vient (téléphone, séance, partage), elle compte comme nouvelle et commence aujourd’hui : sa période s’affiche. Si vous saisissez une année antérieure, elle est marquée comme ancienne.',
    en: 'When you create a work without saying where it comes from (phone, session, share), it counts as new and starts today, so its period shows. If you type an earlier year, it is marked as old.',
  },
  // 3.1.105 (2026-11-23) — the person page.
  wn_person_page_t: {
    fr: 'Contacts : ouvrir un contact montre la page de la personne',
    en: 'Contacts: opening a contact shows the person’s page',
  },
  wn_person_page_d: {
    fr: 'Ouvrir un contact montre sa page : les œuvres qu’il possède, garde ou a achetées, ses commandes et ses papiers (à déplier), « Dans le Journal » et ses coordonnées pour appeler ou écrire. Le bouton « Modifier » ouvre la fiche comme avant.',
    en: 'Opening a contact shows their page: the works they own, hold or bought, their orders and papers (unfold to see), « In the Journal » and their details to call or write. The « Edit » button opens the card as before.',
  },
  // 3.1.105 (2026-11-23) — reverse pricing (admin).
  wn_reverse_pricing_t: { fr: 'Prix inverse sur la fiche d’une œuvre', en: 'Reverse pricing on a work card' },
  wn_reverse_pricing_d: {
    fr: 'Dans la fiche d’une œuvre, « Prix inverse » (replié) part du net que vous voulez garder et donne le prix de liste par canal (atelier, galerie avec sa commission, foire, en ligne, mécène), le net gardé et la remise maximale de chacun, et le prix de vente en gros. Calcul seulement : rien n’est enregistré. Le taux de cotisations est à confirmer avec le comptable.',
    en: 'On a work card, « Reverse price » (folded) starts from the net you want to keep and gives the list price per channel (studio, gallery with its commission, fair, online, patron), the net kept and the largest discount for each, and the wholesale price. Calculation only: nothing is saved. The contributions rate is to be confirmed with the accountant.',
  },
  // 3.1.105 (2026-11-23) — the Overview at a glance.
  wn_overview_glance_t: {
    fr: 'Vue d’ensemble : tout d’un coup d’œil, chaque chiffre une seule fois',
    en: 'Overview: everything at a glance, each number only once',
  },
  wn_overview_glance_d: {
    fr: 'La page est une grille de cartes (cliquez sur une carte pour l’agrandir), avec vos lignes à gauche et un calendrier du mois où une exposition de plusieurs jours est marquée sur chacun de ses jours. Un chiffre n’apparaît qu’une fois, et il est le même sur le téléphone.',
    en: 'The page is a grid of cards (click a card to enlarge it), with your lines on the left and a month calendar where a multi-day exhibition is marked on each of its days. A number appears only once, and it is the same on the phone.',
  },
  // 3.1.104 (2026-11-23) — Journal Step B part 2: @ links a person, a photo's text is a Journal note.
  wn_journal_at_person_t: {
    fr: 'Journal : # relie une œuvre ou une idée, @ une personne',
    en: 'Journal: # links a work or an idea, @ a person',
  },
  wn_journal_at_person_d: {
    fr: 'En écrivant dans le Journal, tapez # puis un titre pour relier une œuvre ou une idée, ou @ puis un nom pour relier une personne, et choisissez dans la liste (« + Personne » si elle n’existe pas encore). La fiche de la personne montre alors « Dans le Journal », les notes qui la nomment ; une personne citée dans le Journal ne peut plus être supprimée, on la fusionne avec la bonne fiche.',
    en: 'When writing in the Journal, type # then a title to link a work or an idea, or @ then a name to link a person, and pick from the list (« + Person » if they do not exist yet). The person’s card then shows « In the Journal », the notes that name them; a person named in the Journal can no longer be deleted, you merge them into the right card instead.',
  },
  wn_journal_desk_capture_t: { fr: 'Le Journal sur l’ordinateur : images, voix, photos du téléphone', en: 'The Journal on the computer: images, voice, phone photos' },
  wn_journal_desk_capture_d: {
    fr: 'Collez une image (Ctrl+V) sur le jour affiché, ou glissez-la sur n’importe quel jour : elle devient la photo d’inspiration de ce jour, avec un texte dessous. Le 🎤 enregistre avec le micro de l’ordinateur ; le PC transcrit juste après. « Sur ce PC » montre les photos de l’iPhone arrivées par Syncthing, sur le jour où elles ont été prises : cochez celles à garder, seules celles-là partent. La première fois, « Relier le dossier » ouvre le dossier PEM-Tray.',
    en: 'Paste an image (Ctrl+V) onto the day on screen, or drag it onto any day: it becomes that day’s inspiration photo, with a text under it. The 🎤 records with the computer’s microphone; the PC transcribes right after. « On this PC » shows the iPhone photos synced by Syncthing, on the day they were taken: tick the ones to keep, only those are sent. The first time, « Link the folder » opens the PEM-Tray folder.',
  },
  // 3.1.102 (2026-11-23) — phone sale buyer step.
  wn_phone_sale_buyer_search_t: {
    fr: 'Téléphone, vente : chercher l’acheteur au lieu d’une longue liste',
    en: 'Phone, sale: search for the buyer instead of a long list',
  },
  wn_phone_sale_buyer_search_d: {
    fr: 'À l’étape « Acheteur » d’une vente, une recherche remplace la longue liste : tapez un nom, touchez la bonne ligne. Si la personne n’existe pas, « + Nouveau contact » la crée (en prévenant si une fiche semblable existe) et la choisit ; un compte de l’équipe ne peut pas être l’acheteur.',
    en: 'At the « Buyer » step of a sale, a search replaces the long list: type a name, tap the right row. If the person does not exist, « + New contact » creates them (warning if a similar card exists) and picks them; a team account cannot be the buyer.',
  },
  // 3.1.101 (2026-11-23) — similar contact warning; quick add / import in one go.
  wn_contact_similar_warning_t: {
    fr: 'Contacts : un avertissement avant de créer une fiche en double',
    en: 'Contacts: a warning before creating a duplicate card',
  },
  wn_contact_similar_warning_d: {
    fr: 'Où que vous créiez un contact (ajout rapide, commande, fiche œuvre…), l’application prévient si une fiche a déjà le même e-mail ou le même nom, et vous choisissez de créer quand même ou non. Si une adresse est refusée, la fiche n’est plus laissée à moitié écrite, et l’import Google compte à part les fiches non enregistrées.',
    en: 'Wherever you create a contact (quick add, an order, the work card…), the app warns if a card already has the same email or the same name, and you choose to create anyway or not. If an address is refused, the card is no longer left half-written, and the Google import counts the cards it could not save.',
  },
  // 3.1.100 (2026-11-23) — work-change badges (admin: the Journal's change lines are admin-only).
  wn_work_change_badges_t: { fr: 'Qui a modifié une œuvre', en: 'Who changed a work' },
  wn_work_change_badges_d: {
    fr: 'Dans le Journal (bureau et téléphone) et dans l’historique d’une œuvre, chaque modification porte les initiales de qui l’a faite, dans sa couleur (vous en doré). ⚙ = automatique (tâche planifiée, script, import) ; un ✓ dans le coin = une proposition que vous avez validée. Les modifications plus anciennes restent sans badge (« non enregistré »). Un enregistrement qui ne change rien n’ajoute plus de version.',
    en: 'In the Journal (desk and phone) and in a work’s history, each change carries the initials of who made it, in their colour (yours in gold). ⚙ = automatic (scheduled task, script, import); a ✓ in the corner = a proposal you approved. Older changes have no badge (« not recorded »). A save that changes nothing no longer adds a version.',
  },
  // 3.1.99 (2026-11-23) — phone menu: theme switch and the links of the old phone home.
  wn_phone_menu_theme_t: {
    fr: 'Téléphone, menu ☰ : choisir l’affichage jour, standard ou nuit',
    en: 'Phone, ☰ menu: choose day, standard or night display',
  },
  wn_phone_menu_theme_d: {
    fr: 'Dans le menu ☰, le bouton ☀ / 🌙 à côté de FR / EN change l’affichage entre jour, standard et nuit. Sous « Tout le reste », on retrouve « Suggestions 💡 », « Œuvres en ligne » et « Site public ».',
    en: 'In the ☰ menu, the ☀ / 🌙 button beside FR / EN switches the display between day, standard and night. Under « Everything else » you find « Suggestions 💡 », « Works online » and « Public site » again.',
  },
  // 3.1.98 (2026-11-23) — addresses become places (Places phase B).
  wn_addresses_are_places_t: {
    fr: 'Contacts : corriger une adresse la corrige pour tous ceux qui l’ont',
    en: 'Contacts: correcting an address corrects it for everyone who has it',
  },
  wn_addresses_are_places_d: {
    fr: 'Une adresse est partagée par toutes les personnes qui y habitent ou y travaillent : corriger la ligne la corrige pour tous. Un champ « Étage / appartement » s’ajoute ; retirer une adresse d’une fiche ne détache que cette personne, et la fiche d’une œuvre signale « ⚠ Lieu non relié au détenteur » quand son détenteur n’est plus lié au lieu où elle se trouve.',
    en: 'An address is shared by everyone who lives or works there: correcting the line corrects it for all of them. A « Floor / flat » field is added; removing an address from a card detaches only that person, and a work’s card shows « ⚠ Place not linked to the holder » when its holder is no longer linked to the place where it is.',
  },
  // 3.1.97 (2026-11-23) — one door for a contact; Journal links and sorted lists.
  wn_contact_save_door_t: {
    fr: 'Contacts : une fiche modifiée ailleurs n’est plus écrasée en silence',
    en: 'Contacts: a card changed elsewhere is no longer overwritten silently',
  },
  wn_contact_save_door_d: {
    fr: 'Si la fiche a changé ailleurs pendant que vous la modifiiez, rien n’est enregistré : un message vous le dit et la fiche se recharge à sa version actuelle, pour refaire votre changement. Une ligne e-mail ou téléphone laissée vide est simplement ignorée.',
    en: 'If the card changed elsewhere while you were editing it, nothing is saved: a message tells you and the card reloads with its current version, so you can make your change again. An email or phone line left empty is simply ignored.',
  },
  wn_journal_links_sorted_t: {
    fr: 'Journal : adresses web cliquables, listes « Relier » de A à Z',
    en: 'Journal: clickable web addresses, « Relier » lists from A to Z',
  },
  wn_journal_links_sorted_d: {
    fr: 'Une adresse web écrite dans une note (https://…, www.…) s’ouvre dans un nouvel onglet. Dans « Relier », les idées et les projets sont rangés de A à Z et le panneau se ferme avec « Fermer ».',
    en: 'A web address written in a note (https://…, www.…) opens in a new tab. In « Relier », ideas and projects are listed from A to Z and the panel closes with « Close ».',
  },
  // 3.1.96 (2026-11-23) — 🎤 inside an idea.
  wn_idea_mic_t: {
    fr: 'Idées : dicter une note avec le 🎤 depuis une idée',
    en: 'Ideas: dictate a note with the 🎤 from an idea',
  },
  wn_idea_mic_d: {
    fr: 'Dans une idée, le 🎤 ouvre l’enregistreur du Journal : la note va sur la page d’aujourd’hui et dans l’idée (une note tapée aussi, si le micro est bloqué). Les vues Mois et Années du Journal comptent aussi les changements d’idées, et sur la Vue d’ensemble une idée s’ouvre d’un clic.',
    en: 'In an idea, the 🎤 opens the Journal’s recorder: the note goes on today’s page and into the idea (a typed note too, if the microphone is blocked). The Journal’s Months and Years views also count idea changes, and on the Overview an idea opens in one click.',
  },
  // 3.1.95 (2026-11-23) — phone new work keeps the draft on « Tous les champs ».
  wn_work_record_all_fields_t: {
    fr: 'Téléphone, nouvelle œuvre : « Tous les champs » garde votre saisie',
    en: 'Phone, new work: « All fields » keeps what you typed',
  },
  wn_work_record_all_fields_d: {
    fr: 'Quand vous enregistrez une œuvre au téléphone, « Tous les champs » emporte le titre, la technique, le support, le format, les dimensions et les photos dans le formulaire complet, au lieu de les perdre. Le lieu, la source, la période et « peint sur » se complètent ensuite depuis la fiche, un message le rappelle.',
    en: 'When you record a work on the phone, « All fields » carries the title, technique, support, format, size and photos into the full form instead of losing them. The place, source, period and « painted on » are completed afterwards from the card, and a message says so.',
  },
  // 3.1.94 (2026-11-23) — the Journal day shows its ideas.
  wn_journal_idea_lines_t: {
    fr: 'Journal : les idées du jour apparaissent en une ligne discrète',
    en: 'Journal: the day’s ideas show as one quiet line',
  },
  wn_journal_idea_lines_d: {
    fr: 'Quand une idée est plantée, change d’étape, est retravaillée, renommée ou greffée sur une autre, une ligne discrète apparaît sur son jour dans le Journal, avec le nom de la personne ; un clic ouvre l’idée. Plusieurs enregistrements du même texte le même jour ne font qu’une ligne « ×n ».',
    en: 'When an idea is planted, changes stage, is reworked, renamed or grafted onto another, a quiet line appears on its day in the Journal, with the person’s name; a click opens the idea. Several saves of the same text on the same day make just one « ×n » line.',
  },
  // 3.1.93 (2026-11-23) — Idées as a tree fed by the Journal.
  wn_ideas_tree_t: {
    fr: 'Idées : chaque idée est une graine qui pousse, jusqu’à mûre',
    en: 'Ideas: each idea is a seed that grows until ripe',
  },
  wn_ideas_tree_d: {
    fr: 'L’onglet Idées montre chaque idée comme une graine qui pousse (graine, pousse, mûre) ; seule la personne qui l’a plantée change l’étape, et une idée peut pousser sur une autre. En ouvrant une idée, vous voyez son fil (les notes du Journal qui la nourrissent), son texte avec ses versions, ses documents, ses œuvres et ses idées liées ; écrire dedans écrit une note sur la page d’aujourd’hui.',
    en: 'The Ideas tab shows each idea as a seed that grows (seed, sprout, ripe); only the person who planted it changes the stage, and an idea can grow on another. Opening an idea shows its thread (the Journal notes that feed it), its text with its versions, its documents, works and linked ideas; writing in it writes a note on today’s page.',
  },
  wn_idea_from_moment_t: {
    fr: 'Journal : « En faire une idée » sur une note',
    en: 'Journal: « Make it an idea » on a note',
  },
  wn_idea_from_moment_d: {
    fr: 'Sur une note du Journal, « ⋯ » puis « En faire une idée » : la note reste sur son jour et devient la première note de la nouvelle idée. Il en va de même pour une note vocale envoyée vers une idée, un partage ajouté à une idée ou un rappel.',
    en: 'On a Journal note, « ⋯ » then « Make it an idea »: the note stays on its day and becomes the new idea’s first note. The same goes for a voice note sent to an idea, a share added to an idea or a reminder.',
  },
  // 3.1.92 (2026-11-23) — the stream is the default.
  wn_journal_stream_default_t: {
    fr: 'Journal : il s’ouvre sur le fil des jours, comme Aujourd’hui',
    en: 'Journal: it opens on the stream of days, like Today',
  },
  wn_journal_stream_default_d: {
    fr: 'Le Journal et la page Aujourd’hui s’ouvrent sur le fil des jours, sur l’ordinateur comme sur le téléphone. Un lien vers un jour (recherche, Chronologie) ouvre le fil à ce jour.',
    en: 'The Journal and the Today page open on the stream of days, on the computer and on the phone. A link to a day (search, Chronology) opens the stream at that day.',
  },
  // 3.1.91 (2026-11-23) — the Journal as one stream of days (to try), captures kept offline, voice note = entry at once, labels / suite / move.
  wn_journal_stream_t: {
    fr: 'Journal : tous les jours en un seul fil, pincez pour les mois',
    en: 'Journal: all days in one stream, pinch for months',
  },
  wn_journal_stream_d: {
    fr: 'Dans le Journal et sur Aujourd’hui, les jours se suivent en un seul fil, le plus récent en haut, avec une action principale par carte et le reste sous « ⋯ ». Pour passer aux mois et aux années, pincez à deux doigts sur le téléphone, ou touchez Mois / Années sur l’ordinateur, où une colonne montre aussi les œuvres du jour choisi.',
    en: 'In the Journal and on Today, the days follow one another in a single stream, newest on top, with one main action per card and the rest under « ⋯ ». To zoom out to months and years, pinch with two fingers on the phone, or use Months / Years on the computer, where a column also shows the works of the chosen day.',
  },
  wn_capture_offline_t: {
    fr: 'Téléphone, Journal : notes vocales et photos gardées sans réseau',
    en: 'Phone, Journal: voice notes and photos kept without network',
  },
  wn_capture_offline_d: {
    fr: 'Sans réseau, une note vocale ou une photo d’inspiration reste sur le téléphone, marquée « en attente d’envoi » sur la page du jour, et part toute seule au retour du réseau. Un envoi répété n’écrit jamais la même note deux fois.',
    en: 'Without network, a voice note or an inspiration photo stays on the phone, marked « waiting to be sent » on the day’s page, and goes by itself when the network returns. A repeated send never writes the same note twice.',
  },
  wn_voice_entry_at_once_t: {
    fr: 'Journal : une note vocale apparaît tout de suite, puis se précise',
    en: 'Journal: a voice note shows at once, then gets more accurate',
  },
  wn_voice_entry_at_once_d: {
    fr: 'Dès qu’une note vocale est enregistrée, elle entre dans le Journal avec les mots entendus par le téléphone (ou « transcription à venir »). Le texte plus précis de l’ordinateur arrive ensuite comme une correction ; si quelqu’un a déjà corrigé le texte, l’ordinateur le propose seulement : « Reprendre ces mots » ou « Garder mon texte ».',
    en: 'As soon as a voice note is recorded, it enters the Journal with the words the phone heard (or « transcript to come »). The computer’s more accurate text then arrives as a correction; if someone has already corrected the text, the computer only offers it: « Use these words » or « Keep my text ».',
  },
  wn_journal_labels_suite_move_t: {
    fr: 'Journal : étiquettes, suite à une note, note placée sur un autre jour',
    en: 'Journal: labels, a follow-up to a note, a note moved to another day',
  },
  wn_journal_labels_suite_move_d: {
    fr: 'Dans le Journal, « ⋯ » sur une note propose « Étiquettes » (processus, matériaux, étincelle…), « Ajouter une suite » (une note écrite aujourd’hui, montrée sous celle qu’elle prolonge) et « Placer sur un autre jour » (réservé à l’auteur ou à un admin ; l’ancien jour est gardé).',
    en: 'In the Journal, « ⋯ » on a note offers « Labels » (process, materials, spark…), « Add a follow-up » (a note written today, shown under the one it continues) and « Place on another day » (for the author or an admin; the old day is kept).',
  },
  // 3.1.90 (2026-11-23) — saving a contact keeps its addresses' links.
  wn_contact_save_keeps_addresses_t: {
    fr: 'Contacts : enregistrer une fiche ne détache plus ses œuvres de l’adresse',
    en: 'Contacts: saving a card no longer detaches its works from the address',
  },
  wn_contact_save_keeps_addresses_d: {
    fr: 'Enregistrer un contact ne détache plus les œuvres, commandes et envois de son adresse. Retirer une adresse encore utilisée est refusé, avec le nombre d’œuvres, de commandes et d’envois concernés : donnez-leur d’abord une autre adresse.',
    en: 'Saving a contact no longer detaches works, orders and shipments from its address. Removing an address still in use is refused, with the number of works, orders and shipments concerned: give them another address first.',
  },
  // 3.1.89 (2026-11-22) — « Corriger » a Journal transcript.
  wn_journal_correct_t: { fr: 'Corriger une transcription du Journal', en: 'Correct a Journal transcript' },
  wn_journal_correct_d: {
    fr: 'Sur un texte transcrit par la machine ou importé, « Vérifier · corriger » ouvre le texte : « Le texte est juste » le marque vérifié, ou corrigez-le et « Enregistrer la correction ». Le texte d’origine est gardé (« voir le texte d’origine ») ; la correction s’affiche partout à sa place, sur l’ordinateur comme sur le téléphone.',
    en: 'On a text transcribed by the machine or imported, « Check · correct » opens the text: « The text is right » marks it checked, or correct it and « Save the correction ». The original text is kept (« show the original text »); the correction shows everywhere in its place, on the computer and on the phone.',
  },
  // 3.1.89 (2026-11-22) — a deleted contact no longer breaks restore / approve; same-instant saves.
  wn_deleted_contact_restore_t: { fr: 'Restaurer une version ou approuver malgré un contact supprimé', en: 'Restore a version or approve despite a deleted contact' },
  wn_deleted_contact_restore_d: {
    fr: 'Restaurer une ancienne version d’une œuvre dont le contact a été supprimé garde le propriétaire, le dépositaire ou l’acheteur actuel et restaure le reste, en le disant. Une proposition qui nomme un contact supprimé est refusée avec une phrase claire. Et un enregistrement de fiche qui tombe au même instant qu’un autre changement n’écrit rien et recommence sur l’œuvre à jour.',
    en: 'Restoring an older version of a work whose contact was deleted keeps the current owner, custodian or buyer and restores the rest, and says so. A proposal naming a deleted contact is refused with a clear sentence. And a card save landing at the same instant as another change writes nothing and starts again on the up-to-date work.',
  },
  // 3.1.88 (2026-11-21) — the work card saves field by field.
  wn_work_save_field_by_field_t: { fr: 'Une fiche restée ouverte n’efface plus un autre changement', en: 'A card left open no longer undoes another change' },
  wn_work_save_field_by_field_d: {
    fr: 'Quand une commande, une modification en lot ou la production change une œuvre pendant que sa fiche est ouverte, « Enregistrer » n’écrit plus que ce que vous avez modifié dans la fiche : l’autre changement est gardé et la fiche le montre. Si vous avez changé le même champ, la fiche refuse et dit lequel.',
    en: 'When an order, a batch edit or production changes a work while its card is open, « Save » now writes only what you changed in the card: the other change is kept and the card shows it. If you changed the same field, the card refuses and says which one.',
  },
  // 3.1.87 (2026-11-21) — inspiration photos are found: in the list of days and by their text.
  wn_inspiration_found_t: {
    fr: 'Journal : retrouver une photo d’inspiration, par jour ou par recherche',
    en: 'Journal: find an inspiration photo again, by day or by search',
  },
  wn_inspiration_found_d: {
    fr: 'Un jour qui ne contient qu’une photo d’inspiration apparaît maintenant dans la liste des jours du Journal (« 1 photo d’inspiration »). La recherche trouve aussi une photo par son texte (Ctrl+K sur l’ordinateur, recherche du menu ☰ sur le téléphone) et ouvre son jour.',
    en: 'A day that holds only an inspiration photo now shows in the Journal’s list of days (« 1 inspiration photo »). Search also finds a photo by its text (Ctrl+K on the computer, the ☰ menu search on the phone) and opens its day.',
  },
  // 3.1.86 (2026-11-21) — a text beside an inspiration photo.
  wn_inspiration_text_t: {
    fr: 'Journal : ajouter un texte à une photo d’inspiration',
    en: 'Journal: add a text to an inspiration photo',
  },
  wn_inspiration_text_d: {
    fr: 'Chaque photo d’inspiration a son texte : « Ajouter un texte » ou « Modifier le texte », sur l’ordinateur comme sur le téléphone. Écrivez #123 pour citer une œuvre ; sur l’ordinateur, posez la souris sur la photo pour la voir en grand.',
    en: 'Each inspiration photo has its text: « Add a text » or « Edit the text », on the computer and on the phone. Write #123 to name a work; on the computer, rest the mouse on the photo to see it large.',
  },
  // 3.1.72 (2026-11-18) — Pem's evening pass + the Aide finished.
  wn_admin_ai_desk_t: { fr: 'Bureau IA (admin)', en: 'AI desk (admin)' },
  wn_admin_ai_desk_d: {
    fr: 'Kaizen → Bureau IA dit en une phrase si l’assistant IA de votre PC est allumé, et ce qu’il fait pour vous : transcrire les notes vocales, mettre la recherche à jour, décrire les images — avec « Faire maintenant ». Tout reste sur votre PC, aucune IA extérieure.',
    en: 'Kaizen → AI desk says in one sentence whether your PC’s AI assistant is on, and what it does for you: transcribe voice notes, update the search, describe images — with « Do it now ». Everything stays on your PC, no outside AI.',
  },
  wn_admin_works_bin_t: { fr: 'La corbeille des œuvres (admin)', en: 'The works bin (admin)' },
  wn_admin_works_bin_d: {
    fr: 'Audit → Corbeille liste les œuvres mises à la corbeille : « Restaurer » les remet dans les listes, « Supprimer définitivement » est refusé tant que l’œuvre figure sur une commande, un envoi, un lien du Journal ou un sinistre.',
    en: 'Audit → Bin lists the binned works: « Restore » puts them back in the lists; « Delete for good » is refused while the work is on an order, a shipment, a Journal link or a claim.',
  },
  wn_admin_approval_conflicts_t: { fr: 'Valider une proposition n’écrase plus vos changements (admin)', en: 'Approving no longer overwrites your changes (admin)' },
  wn_admin_approval_conflicts_d: {
    fr: 'En validant, seuls les champs que la personne a changés sont écrits. Si vous avez modifié l’un d’eux depuis, Audit le dit et propose « Appliquer quand même » ou « Rejeter ». L’auteur voit votre raison de refus dans sa Vue d’ensemble.',
    en: 'On approval only the fields the person changed are written. If you edited one of them since, Audit says so and offers « Apply anyway » or « Reject ». The author sees your rejection reason in their Overview.',
  },
  wn_layout_titles_phone_bar_t: {
    fr: 'Inventaire, Production : titres lisibles ; téléphone : barre de sélection',
    en: 'Inventory, Production: readable titles; phone: selection bar',
  },
  wn_layout_titles_phone_bar_d: {
    fr: 'Dans l’Inventaire, le titre reste lisible quand la fiche est ouverte (les colonnes secondaires se replient, « +n » dit lesquelles), et la Production replie ses colonnes vides et donne au titre sa propre ligne. Sur le téléphone, la sélection est une barre fine au-dessus de la barre du bas, que les messages ne cachent plus ; un contact ajouté vite s’ouvre bien, et un texte trop long dans le Journal est arrêté avant d’être coupé.',
    en: 'In Inventory, the title stays readable when the card is open (secondary columns fold, « +n » says which), and Production folds its empty columns and gives the title its own line. On the phone, the selection is a slim bar above the bottom bar, which messages no longer hide; a quickly added contact opens properly, and a Journal text that is too long is stopped before being cut.',
  },
  wn_proposals_reasons_t: {
    fr: 'Vue d’ensemble : vos propositions, validées ou refusées avec la raison',
    en: 'Overview: your proposals, approved or refused with the reason',
  },
  wn_proposals_reasons_d: {
    fr: 'Dans la Vue d’ensemble, « Pour vous » montre vos propositions de changement : en attente, validées, ou refusées avec la raison donnée par Pem. Une photo envoyée et pas encore validée est annoncée sur la fiche, et quand Pem valide, seuls les champs que vous avez changés sont écrits.',
    en: 'In the Overview, « For you » shows your change proposals: waiting, approved, or refused with the reason Pem gave. A photo sent and not yet approved is announced on the card, and when Pem approves, only the fields you changed are written.',
  },
  // 3.1.85 (2026-11-20) — voice note → idea with its text; Bureau IA launch.
  wn_voice_note_idea_text_t: {
    fr: 'Journal : relier une note vocale à une nouvelle idée copie son texte',
    en: 'Journal: linking a voice note to a new idea copies its text',
  },
  wn_voice_note_idea_text_d: {
    fr: 'Quand vous reliez une note vocale du Journal à « + nouvelle idée », sa transcription est copiée dans l’idée (votre version corrigée, si vous en avez enregistré une). Vous corrigez ensuite le texte dans Idées ; le Journal garde l’original.',
    en: 'When you link a Journal voice note to « + new idea », its transcript is copied into the idea (your corrected version, if you saved one). You then edit the text in Ideas; the Journal keeps the original.',
  },
  wn_ai_desk_launch_click_t: { fr: 'Bureau IA : « Lancer » démarre vraiment le PC', en: 'AI desk: « Run » really starts the PC' },
  wn_ai_desk_launch_click_d: {
    fr: 'Sur l’ordinateur, « Lancer » démarre l’agent du PC au moment du clic ; avant, le navigateur pouvait l’ignorer et la tâche restait « en attente ».',
    en: 'On the computer, « Run » starts the PC agent at the click; before, the browser could ignore it and the job stayed « waiting ».',
  },
  // 3.1.84 (2026-11-19) — contact merge in one step, admins only; Journal day lists.
  wn_journal_day_once_t: {
    fr: 'Journal : une œuvre travaillée deux fois par jour n’apparaît qu’une fois',
    en: 'Journal: a work handled twice a day shows only once',
  },
  wn_journal_day_once_d: {
    fr: 'Dans la liste des jours du Journal, une œuvre travaillée deux fois le même jour n’apparaît plus qu’une fois. Sur le téléphone, la page d’un jour montre aussi les peintures sans fiche (« pas encore de fiche »), comme sur l’ordinateur.',
    en: 'In the Journal’s list of days, a work handled twice the same day now appears only once. On the phone, a day’s page also shows paintings with no record (« no record yet »), as on the computer.',
  },
  wn_contact_merge_safe_t: {
    fr: 'Contacts : la fusion de deux fiches se fait en une seule étape',
    en: 'Contacts: merging two cards happens in one step',
  },
  wn_contact_merge_safe_d: {
    fr: 'Fusionner deux fiches se fait d’un bloc : tout passe sur la fiche gardée (œuvres, commandes, adresses, e-mails, liens, lectures de cartes) ou rien ne bouge, jamais une fiche coupée en deux. Une fiche « Privé » le reste après la fusion, et le bouton « Fusionner » est réservé aux admins.',
    en: 'Merging two cards happens in one go: everything moves to the kept card (works, orders, addresses, emails, links, card readings) or nothing moves, never a card split in two. A « Private » card stays private after the merge, and the « Merge » button is for admins only.',
  },
  // 3.1.83 (2026-11-19) — contact links in one row; AI contact fill in French.
  wn_contact_links_row_t: {
    fr: 'Contacts : une rangée de boutons en haut de la fiche',
    en: 'Contacts: a row of buttons at the top of the card',
  },
  wn_contact_links_row_d: {
    fr: 'En haut d’une fiche contact, une rangée de boutons permet d’écrire, d’appeler, d’ouvrir le site web, Instagram ou LinkedIn. Les sites et comptes enregistrés autrefois qui ne s’affichaient pas y sont maintenant, et les fiches remplies par l’IA (carte de visite, page web) arrivent en français, avec les noms tels qu’imprimés.',
    en: 'At the top of a contact card, a row of buttons lets you write, call, open the website, Instagram or LinkedIn. Websites and accounts saved earlier that did not show are there now, and cards filled in by the AI (business card, web page) come in French, with names as printed.',
  },
  wn_admin_ai_on_demand_t: { fr: 'L’IA du PC : un bouton pour la lancer, un badge pour ce qui attend', en: 'The PC’s AI: a button to start it, a badge for what waits' },
  wn_admin_ai_on_demand_d: {
    fr: 'Le badge de Bureau IA dans le menu compte ce qui attend. Sur le PC, « Lancer sur ce PC » (ou « Faire maintenant ») fait tout, puis l’IA s’arrête. Elle passe aussi à l’ouverture de session Windows.',
    en: 'The AI desk badge in the menu counts what waits. On the PC, « Start on this PC » (or « Do it now ») does it all, then the AI stops. It also runs when you sign in to Windows.',
  },
  wn_admin_ai_cards_t: { fr: 'Bureau IA : les cartes de visite lues par votre PC', en: 'Bureau IA: business cards read by your PC' },
  wn_admin_ai_cards_d: {
    fr: 'Une carte photographiée au téléphone est lue par l’IA de votre PC. Bureau IA → « Cartes lues, à vérifier » montre ce qu’elle ajouterait à la fiche ; « Ouvrir et vérifier » pose ces ajouts dans la fiche, vous corrigez puis Enregistrer. Rien n’est remplacé.',
    en: 'A card photographed on the phone is read by your PC’s AI. Bureau IA → « Cards read, to check » shows what it would add to the contact; « Open and check » puts those additions in the contact, you correct, then Save. Nothing is replaced.',
  },
  wn_private_contacts_pickers_t: {
    fr: 'Contacts « Privé » : absents des listes, nommés là où ils sont liés',
    en: '« Private » contacts: absent from lists, named where they are linked',
  },
  wn_private_contacts_pickers_d: {
    fr: 'Un contact marqué « Privé » par un admin n’apparaît plus dans la liste Contacts, dans la recherche ni dans les listes de choix (acheteur, propriétaire, client d’une commande…). Sur une œuvre, une commande ou un envoi où il figure déjà, son nom reste affiché et vous travaillez comme d’habitude.',
    en: 'A contact an admin marks « Private » no longer appears in the Contacts list, in search or in pickers (buyer, owner, order customer…). On a work, order or shipment where they already appear, their name stays shown and you work as usual.',
  },
  wn_pdf_from_group_t: {
    fr: 'PDF portfolio : partir d’un groupe de travail, dans son ordre',
    en: 'Portfolio PDF: start from a working group, in its order',
  },
  wn_pdf_from_group_d: {
    fr: 'Dans la fenêtre du PDF, la liste « Collections » propose aussi vos groupes de travail : choisissez-en un et le PDF reprend ses œuvres publiques dans l’ordre du groupe. Les chapitres du site ne changent pas.',
    en: 'In the PDF window, the « Collections » list also offers your working groups: pick one and the PDF takes its public works in the group’s order. The site’s chapters do not change.',
  },
  wn_theme_group_copy_t: {
    fr: 'Thèmes : copier un thème en groupe de travail, ou l’inverse',
    en: 'Themes: copy a theme into a working group, or the other way round',
  },
  wn_theme_group_copy_d: {
    fr: 'Les thèmes servent à la création, les groupes au commercial (kits, sélections, envois). Sur la page Thèmes, le bouton ⧉ copie un thème en groupe avec les mêmes œuvres, ou un groupe en thème ; si le nom existe déjà, on vous demande avant d’ajouter les œuvres manquantes.',
    en: 'Themes are for creation, groups for business (kits, selections, sending out). On the Themes page, the ⧉ button copies a theme into a group with the same works, or a group into a theme; if the name already exists, you are asked before the missing works are added.',
  },
  wn_retouch_shows_now_t: {
    fr: 'Image retouchée : la nouvelle version s’affiche partout aussitôt',
    en: 'Retouched image: the new version shows everywhere at once',
  },
  wn_retouch_shows_now_d: {
    fr: 'Quand vous remplacez une image par sa version retouchée, l’ancienne ne reste plus à l’écran, même après un rechargement : la liste, les diaporamas, le site public et l’image d’accueil montrent la nouvelle. L’ancienne est gardée de côté.',
    en: 'When you replace an image with its retouched version, the old one no longer stays on screen, even after a reload: the list, slideshows, the public site and the home image show the new one. The old one is kept aside.',
  },
  wn_two_tabs_safe_t: {
    fr: 'Fiche d’œuvre : un enregistrement ne défait plus celui d’un autre onglet',
    en: 'Work card: a save no longer undoes one from another tab',
  },
  wn_two_tabs_safe_d: {
    fr: 'Si l’œuvre a été enregistrée ailleurs (autre onglet, autre personne) depuis que vous avez ouvert sa fiche, votre enregistrement est refusé avec un message au lieu d’effacer l’autre en silence : rouvrez la fiche, puis refaites vos changements. Hors ligne sur le téléphone, deux enregistrements de la même fiche n’en font plus qu’un, le plus récent.',
    en: 'If the work was saved elsewhere (another tab, another person) since you opened its card, your save is refused with a message instead of silently erasing the other one: reopen the card, then make your changes again. Offline on the phone, two saves of the same card become one, the latest.',
  },
  wn_contact_names_one_way_t: {
    fr: 'Contacts : les noms s’écrivent partout de la même façon',
    en: 'Contacts: names are written the same way everywhere',
  },
  wn_contact_names_one_way_d: {
    fr: 'Dans les listes et les choix : « DUPONT Marie · Galerie X », triés par nom de famille (« de Kooning » sous D) ; sur les papiers : « Marie DUPONT ». Une galerie ou un musée s’écrit tel quel, une seule fois, et la liste des adresses se met à jour après une modification, une fusion ou une suppression.',
    en: 'In lists and pickers: « DUPONT Marie · Galerie X », sorted by family name (« de Kooning » under D); on papers: « Marie DUPONT ». A gallery or museum is written as typed, once, and the address list updates after an edit, a merge or a delete.',
  },
  wn_phone_fixes_1119_t: {
    fr: 'Petites corrections, surtout sur le téléphone',
    en: 'Small fixes, mostly on the phone',
  },
  wn_phone_fixes_1119_d: {
    fr: 'Revenus & Dépenses tient dans l’écran du téléphone (onglets qui défilent, montants jamais séparés de leur « € »). Plusieurs boutons sont plus faciles à toucher (⊕ de l’Inventaire, « Retirer du thème », zoom de la carte, flèches de la Chronologie), « envois à faire » de la Vue d’ensemble ne compte plus les colis déjà partis, et la photo d’une carte de visite n’est envoyée qu’une fois.',
    en: 'Revenus & Dépenses fits the phone screen (tabs scroll, amounts never split from their « € »). Several buttons are easier to tap (Inventory ⊕, « Retirer du thème », map zoom, Chronology arrows), « shipments to do » on the Overview no longer counts boxes already sent, and a business-card photo is sent only once.',
  },
  wn_contact_delete_safe_t: {
    fr: 'Contacts : impossible de supprimer une fiche encore utilisée',
    en: 'Contacts: a card still in use can no longer be deleted',
  },
  wn_contact_delete_safe_d: {
    fr: 'Un contact encore propriétaire ou détenteur d’une œuvre, ou lié à une commande, ne peut pas être supprimé : un message dit ce qui le retient et rien n’est effacé (avant, ses adresses disparaissaient). Les contacts que vous importez ne sont plus marqués « Privé ».',
    en: 'A contact who still owns or holds a work, or is on an order, cannot be deleted: a message says what holds it and nothing is erased (its addresses used to vanish). Contacts you import are no longer marked « Private ».',
  },
  wn_small_slips_1118_t: {
    fr: 'Petites corrections : fournitures, menu du téléphone, Logistique',
    en: 'Small fixes: supplies, phone menu, Logistics',
  },
  wn_small_slips_1118_d: {
    fr: 'Une commande de fournitures reçue en partie le dit, et une nouvelle ligne reprend le dernier prix HT. Sur le téléphone, le menu ☰ montre les nouveautés et la Logistique distingue « en route » et « en cours » ; le Journal compte chaque œuvre une seule fois.',
    en: 'A partly received supply order says so, and a new line takes the last price excluding VAT. On the phone, the ☰ menu shows what is new and Logistics tells « on the road » from « under way »; the Journal counts each work only once.',
  },
  wn_aide_complete_t: {
    fr: 'Aide : les guides d’équipe et admin sont complets, en PDF',
    en: 'Help: the team and admin guides are complete, as PDF',
  },
  wn_aide_complete_d: {
    fr: 'Dans Kaizen → Aide, le guide d’équipe dit ce qui attend la validation de Pem, détaille la fiche, les commandes et leurs papiers (facture comprise) et répond aux questions fréquentes avec les messages de l’application. Le guide admin couvre le reste, et les deux se téléchargent en PDF.',
    en: 'In Kaizen → Help, the team guide says what waits for Pem’s approval, details the card, the orders and their papers (invoice included) and answers frequent questions with the app’s own messages. The admin guide covers the rest, and both download as PDF.',
  },
  wn_map_back_card_names_t: {
    fr: 'Carte : le fond de carte est revenu, la fiche nomme le propriétaire',
    en: 'Map: the background is back, the card names the owner',
  },
  wn_map_back_card_names_d: {
    fr: 'La Carte affiche de nouveau son fond de carte, qui était bloqué sur le site depuis le matin. Une fiche ouverte depuis l’étiquette QR ou par ⌘K montre le propriétaire et le dépositaire, et propose tous les contacts.',
    en: 'The Map shows its background again; it had been blocked on the site since the morning. A card opened from the QR label or with ⌘K shows the owner and the custodian, and offers every contact.',
  },
  wn_contacts_badge_vault_tree_t: {
    fr: 'Contacts, Coffre, carte de visite : trois petites corrections',
    en: 'Contacts, Vault, business card: three small fixes',
  },
  wn_contacts_badge_vault_tree_d: {
    fr: 'Supprimer un contact met à jour le compteur et les listes des fiches. Dans le Coffre, les sous-dossiers s’affichent sous leur dossier. Pour une carte de visite, après la photo, l’écran vous rappelle d’ajouter le texte avec Live Text, car la photo seule n’est pas lue.',
    en: 'Deleting a contact updates the count and the cards’ lists. In the Vault, sub-folders show under their folder. For a business card, after the photo, the screen reminds you to add the text with Live Text, because the photo alone is not read.',
  },
  // 3.1.71 (2026-11-18) — guide PDF + « ? » help.
  wn_help_pdf_and_panel_t: {
    fr: 'Aide : guide en PDF, et un « ? » sur chaque écran',
    en: 'Help: guide as a PDF, and a « ? » on every screen',
  },
  wn_help_pdf_and_panel_d: {
    fr: 'Dans Kaizen → Aide, « Télécharger le guide (PDF) » donne le guide complet, à lire hors de l’ordinateur, avec le même texte que l’Aide. Sur chaque écran de l’Atelier, le bouton « ? » (ou la touche ?) ouvre l’aide de cet écran avec une recherche ; sur le téléphone, ☰ → « Aide pour cet écran ».',
    en: 'In Kaizen → Help, « Download the guide (PDF) » gives the whole guide, to read away from the computer, with the same text as Help. On every Atelier screen, the « ? » button (or the ? key) opens help for that screen with a search; on the phone, ☰ → « Help for this screen ».',
  },
  // 3.1.70 (2026-11-18) — Aide batch 6: the Studio Bible and the old guides retired.
  wn_bible_to_aide_t: {
    fr: 'La « Bible Atelier » est remplacée par l’Aide',
    en: 'The « Studio Bible » is replaced by Help',
  },
  wn_bible_to_aide_d: {
    fr: 'Le téléchargement « Bible Atelier » (⌘K, menu du téléphone) n’existe plus : tout est dans Kaizen → Aide, tenu à jour. Un ancien lien vers la Bible ouvre l’Aide.',
    en: 'The « Studio Bible » download (⌘K, phone menu) is gone: everything is in Kaizen → Help, kept up to date. An old link to the Bible opens Help.',
  },
  // 3.1.69 (2026-11-18) — stress-test fixes.
  wn_sign_out_this_device_t: {
    fr: '« Se déconnecter » ne déconnecte que l’appareil utilisé',
    en: '« Sign out » signs out only the device you are using',
  },
  wn_sign_out_this_device_d: {
    fr: 'Avant, se déconnecter sur l’ordinateur vous déconnectait aussi du téléphone. Maintenant, vos autres appareils restent connectés.',
    en: 'Signing out on the computer used to sign you out on your phone too. Now your other devices stay signed in.',
  },
  wn_scroll_keeps_numbers_t: {
    fr: 'Faire défiler la page ne change plus un montant',
    en: 'Scrolling the page no longer changes an amount',
  },
  wn_scroll_keeps_numbers_d: {
    fr: 'Faire défiler avec la souris au-dessus d’un champ chiffré (paiement, prix, quantité) changeait sa valeur : 300 € devenait 299 €. Maintenant le champ garde ce que vous avez tapé et la page défile.',
    en: 'Scrolling with the mouse over a number field (payment, price, quantity) used to change its value: 300 € became 299 €. Now the field keeps what you typed and the page scrolls.',
  },
  wn_light_controls_contact_popup_t: {
    fr: 'Mode Jour : cases lisibles ; fiche contact ouverte en grand',
    en: 'Day mode: readable checkboxes; contact card opened full size',
  },
  wn_light_controls_contact_popup_d: {
    fr: 'En mode Jour, les cases à cocher, les lecteurs audio et les champs de date ne s’affichent plus en sombre. La fiche contact ouverte depuis une œuvre prend toute la fenêtre et se ferme sur « Contact enregistré », et quelques boutons coupés passent à la ligne.',
    en: 'In Day mode, checkboxes, audio players and date fields no longer show dark. The contact card opened from a work fills the window and closes on « Contact saved », and a few cut-off buttons now wrap onto the next line.',
  },
  // 3.1.68 (2026-11-18) — Aide batch 4: team guide complete.
  wn_aide_team_complete_t: {
    fr: 'Aide : six derniers chapitres du guide d’équipe',
    en: 'Help: the last six chapters of the team guide',
  },
  wn_aide_team_complete_d: {
    fr: 'Dans Kaizen → Aide, six chapitres de plus : Contacts (avec la carte de visite), Fournitures, Rapports, Site public et Portfolio, ce que l’application fait d’elle-même, et un glossaire français / anglais.',
    en: 'In Kaizen → Help, six more chapters: Contacts (with the business card), Supplies, Reports, Public site and Portfolio, what the app does by itself, and a French / English glossary.',
  },
  // 3.1.67 (2026-11-18) — Aide batch 3.
  wn_aide_day_orders_events_t: {
    fr: 'Aide : chapitres sur la journée, les idées, les commandes',
    en: 'Help: chapters on the day, ideas, orders',
  },
  wn_aide_day_orders_events_d: {
    fr: 'Cinq chapitres de plus dans Kaizen → Aide : la journée et le Journal (Écrire, Vocal), les Idées, les Commandes (étapes selon le genre, argent, retour sous 14 jours, papiers), la Logistique, et les Expositions et événements.',
    en: 'Five more chapters in Kaizen → Help: the day and the Journal (Write, Voice), Ideas, Orders (steps by kind, money, 14-day return, papers), Logistics, and Exhibitions and events.',
  },
  // 3.1.66 (2026-11-18) — Aide batch 2, QR link.
  wn_aide_works_production_t: {
    fr: 'Aide : chapitres sur les œuvres et la Production',
    en: 'Help: chapters on works and Production',
  },
  wn_aide_works_production_d: {
    fr: 'Deux chapitres de fiches pratiques dans Kaizen → Aide : trouver une œuvre, lire et modifier la fiche, enregistrer une nouvelle œuvre ou une reprise au téléphone, ajouter des photos (iPhone et Android), faire un constat, l’étiquette QR ; puis le tableau Production, étape par étape.',
    en: 'Two chapters of how-to cards in Kaizen → Help: finding a work, reading and editing the card, recording a new work or a rework on the phone, adding photos (iPhone and Android), condition reports, the QR label; then the Production board, step by step.',
  },
  wn_qr_link_opens_work_t: {
    fr: 'Étiquette QR et « Copier le lien » ouvrent de nouveau l’œuvre',
    en: 'QR label and « Copy link » open the work again',
  },
  wn_qr_link_opens_work_d: {
    fr: 'Scanner une étiquette QR ou suivre « Copier le lien » ouvrait la Vue d’ensemble sans l’œuvre. La fiche de l’œuvre s’ouvre de nouveau.',
    en: 'Scanning a QR label or following « Copy link » opened the Overview without the work. The work’s card opens again.',
  },
  // 3.1.65 (2026-11-18) — in-app Aide.
  wn_aide_guides_t: {
    fr: 'Aide : le guide est dans l’application, en français et en anglais',
    en: 'Help: the guide is in the app, in French and English',
  },
  wn_aide_guides_d: {
    fr: 'Kaizen → Aide (sur le téléphone : ☰ → Tout le reste → Aide) contient pour commencer le projet, son périmètre et les premiers pas ; d’autres fiches pratiques suivront. Chaque chapitre dit quand il a été vérifié, et le bouton « Aide et guides » du Coffre y mène aussi.',
    en: 'Kaizen → Help (on the phone: ☰ → Everything else → Help) starts with the project, its scope and first steps; more how-to cards will follow. Each chapter says when it was checked, and the Vault’s « Help and guides » button leads there too.',
  },
  // 3.1.62 (2026-11-18) — paid from payments, order address + return to the gallery, ⌘K by number, faster tabs.
  wn_paid_from_payments_t: {
    fr: 'Commandes : « Payé » sur une œuvre suit les paiements de sa vente',
    en: 'Orders: « Paid » on a work follows its sale’s payments',
  },
  wn_paid_from_payments_d: {
    fr: '« Payé » sur une œuvre suit les paiements de sa vente : soldée, elle passe à payé ; après un retour, à non payé. La fiche dit d’où vient la valeur, et vous pouvez toujours la changer à la main.',
    en: '« Paid » on a work follows its sale’s payments: once fully paid it becomes paid; after a return, not paid. The card says where the value comes from, and you can still change it by hand.',
  },
  wn_order_address_return_t: {
    fr: 'Commandes : l’adresse de livraison, et le retour chez la galerie',
    en: 'Orders: the delivery address, and the return to the gallery',
  },
  wn_order_address_return_d: {
    fr: 'Une commande montre l’adresse où vont les œuvres, et vous la choisissez si elle manque. Le « Retour » d’une œuvre vendue depuis un dépôt, payée mais pas livrée, la remet en « Consigné » chez la galerie et le dépôt reprend.',
    en: 'An order shows the address the works go to, and you pick it if it is missing. The « Return » of a work sold out of a deposit, paid but not delivered, puts it back as « Consigned » at the gallery and the deposit reopens.',
  },
  wn_orders_double_click_t: {
    fr: 'Commandes : un double clic ne compte qu’une fois, jamais deux ventes',
    en: 'Orders: a double click counts once, never two sales',
  },
  wn_orders_double_click_d: {
    fr: 'Une œuvre ne peut pas être vendue deux fois, un paiement ne s’enregistre pas deux fois, et le total payé ne dépasse jamais le prix plus l’envoi. Sur une commande de fournitures, « Recevoir » se verrouille pendant l’envoi, et l’onglet Ventes fonctionne au-delà de 200 commandes.',
    en: 'A work cannot be sold twice, a payment is not recorded twice, and the total paid never goes above price plus shipping. On a supplies order, « Receive » locks while it saves, and the Sales tab works past 200 orders.',
  },
  wn_shipments_follow_orders_t: {
    fr: 'Logistique : un envoi suit sa commande annulée ou retournée',
    en: 'Logistics: a shipment follows its cancelled or returned order',
  },
  wn_shipments_follow_orders_d: {
    fr: 'Quand une vente est annulée ou retournée, ou qu’un dépôt ou un prêt est clos à la main, ses œuvres sortent d’un envoi pas encore parti et un carton resté vide est annulé. Un envoi déjà en route ne bouge pas.',
    en: 'When a sale is cancelled or returned, or a deposit or loan is closed by hand, its works leave a shipment that has not gone yet, and a box left empty is cancelled. A shipment already on the road is left as it is.',
  },
  wn_card_live_text_t: {
    fr: 'Téléphone, carte de visite : scanner le texte marche même dehors',
    en: 'Phone, business card: scanning the text works even outdoors',
  },
  wn_card_live_text_d: {
    fr: 'Touchez deux fois la case de texte, « Scanner le texte », visez la carte puis « Analyser » : le contact se remplit tout de suite, sans IA ni réseau de l’atelier. « Améliorer avec l’IA » est à part et abandonne après 30 s ; la photo de la carte reste avec le contact (Coffre › Business).',
    en: 'Tap the text box twice, « Scan Text », aim at the card then « Analyse »: the contact fills in at once, with no AI or studio network. « Improve with AI » is separate and gives up after 30 s; the card photo stays with the contact (Vault › Business).',
  },
  wn_search_by_number_t: {
    fr: '⌘K : retrouver une œuvre en tapant son numéro',
    en: '⌘K: find a work by typing its number',
  },
  wn_search_by_number_d: {
    fr: 'Tapez « 2405 » ou « #2405 » dans ⌘K : l’œuvre arrive en premier, même si elle n’est pas encore chargée.',
    en: 'Type « 2405 » or « #2405 » in ⌘K: the work comes first, even if it is not loaded yet.',
  },
  wn_faster_tabs_t: {
    fr: 'Atelier : les onglets s’ouvrent plus vite',
    en: 'Atelier: tabs open faster',
  },
  wn_faster_tabs_d: {
    fr: 'Les compteurs du menu arrivent avec la page, l’onglet que vous ouvrez passe en premier (Logistique par exemple), et la recherche d’une séance ne se relance plus à chaque note tapée.',
    en: 'The menu counts arrive with the page, the tab you open goes first (Logistics for example), and a session’s search no longer restarts at each note typed.',
  },
  // 3.1.61 (2026-11-18) — phone navigation, collector share kit, recording draft, old comments field gone.
  wn_phone_nav_t: {
    fr: 'Téléphone : Aujourd’hui est la journée, ☰ ouvre un vrai menu',
    en: 'Phone: Today is the day, ☰ opens a real menu',
  },
  wn_phone_nav_d: {
    fr: '« Aujourd’hui » est la journée, quel que soit le jour, et le Journal devient la liste des jours. « Écrire » ouvre une feuille sur la journée sans quitter l’écran, et ☰ ouvre un menu : chercher une œuvre par numéro ou titre, les grands écrans en tuiles avec leurs comptes, le reste replié en dessous.',
    en: '« Today » is the day, whichever day, and the Journal becomes the list of days. « Write » opens a sheet over the day without leaving the screen, and ☰ opens a menu: find a work by number or title, the main screens as tiles with their counts, the rest folded below.',
  },
  wn_share_kit_t: {
    fr: 'Partager une sélection d’œuvres avec un collectionneur, 14 jours',
    en: 'Share a selection of works with a collector, for 14 days',
  },
  wn_share_kit_d: {
    fr: 'Sur un groupe de travail (Thèmes / Groupes) ou la fiche d’un contact, « Partager à un collectionneur… » : vous choisissez le collectionneur, les œuvres et leur ordre, les prix à montrer, la langue et un message. Le lien privé et son PDF sont créés ensemble, valables 14 jours ; le collectionneur voit une page calme, une œuvre par écran, et peut écrire à l’atelier (sa demande arrive dans Triage à son nom), et la fiche du contact liste ses sélections (prolonger, retirer).',
    en: 'On a working group (Themes / Groups) or a contact’s card, « Share with a collector… »: you pick the collector, the works and their order, which prices to show, the language and a message. The private link and its PDF are created together, valid for 14 days; the collector sees a calm page, one work per screen, and can write to the studio (the enquiry arrives in Triage under their name), and the contact’s card lists their selections (extend, withdraw).',
  },
  wn_record_draft_t: {
    fr: 'Téléphone, Enregistrer : « Brouillon » garde ce que vous avez tapé',
    en: 'Phone, Record: « Draft » keeps what you typed',
  },
  wn_record_draft_d: {
    fr: 'Sur l’écran « Enregistrer », « Brouillon » garde ce que vous avez tapé (sans les photos) et ferme l’écran ; le texte revient la prochaine fois, avec « Effacer » si vous n’en voulez plus.',
    en: 'On the « Record » screen, « Draft » keeps what you typed (without the photos) and closes the screen; the text comes back next time, with « Clear » if you no longer want it.',
  },
  wn_old_comments_gone_t: {
    fr: 'Fiche d’œuvre : l’ancien champ « Commentaires » disparaît',
    en: 'Work card: the old « Comments » field is gone',
  },
  wn_old_comments_gone_d: {
    fr: 'Le texte de l’ancien champ « Commentaires » était déjà dans les lignes de notes de chaque œuvre. Les notes s’ajoutent en lignes, avec leur auteur et leur date, et la recherche les lit.',
    en: 'The text of the old « Comments » field was already in each work’s note lines. Notes are added as lines, with their author and date, and search reads them.',
  },
  // 3.1.60 (2026-11-18) — order leftovers, ideas visible.
  wn_order_leftovers_t: {
    fr: 'Commandes : valeur modifiable, « Partager » le papier, « Confié » visible',
    en: 'Orders: editable value, « Share » the paper, « Entrusted » visible',
  },
  wn_order_leftovers_d: {
    fr: 'La valeur d’une ligne de commande peut être changée après coup (en brouillon, ou signée avec un rappel de refaire le papier ; plus après paiement ou remise). « Partager » envoie le papier lui-même, sans lien : par la feuille de partage sur le téléphone, en téléchargement sur l’ordinateur. Une œuvre confiée (à un encadreur par exemple) apparaît sur le tableau de Production : « chez … depuis … ».',
    en: 'A line’s value can be changed afterwards (in draft, or signed with a reminder to remake the paper; not once paid or handed over). « Share » sends the paper itself, with no link: through the share sheet on the phone, as a download on the computer. An entrusted work (to a framer for example) shows on the Production board: « at … since … ».',
  },
  wn_ideas_visible_t: {
    fr: 'Idées : les rappels sans projet en haut, les idées sur la Vue d’ensemble',
    en: 'Ideas: reminders with no project on top, ideas on the Overview',
  },
  wn_ideas_visible_d: {
    fr: 'En haut d’Idées, vous voyez les rappels datés qui ne sont liés à aucun projet : « En faire une idée » la garde à sa date, « Vu » la range. Le panneau Idées de la Vue d’ensemble montre les dernières idées, les mûres d’abord.',
    en: 'At the top of Ideas you see the dated reminders tied to no project: « Make it an idea » keeps it at its date, « Seen » puts it away. The Ideas panel on the Overview shows the latest ideas, ripe ones first.',
  },
  // 3.1.59 (2026-11-18) — ideas in one place.
  wn_expense_year_t: {
    fr: 'Dépenses : rangées dans l’année de leur date',
    en: 'Expenses: filed under the year of their date',
  },
  wn_expense_year_d: {
    fr: 'Une dépense est rangée dans l’année de sa date à chaque enregistrement : une dépense saisie à la main ne disparaît plus de la liste, et changer sa date vers une autre année la déplace aussi.',
    en: 'An expense is filed under the year of its date on every save: an expense typed by hand no longer drops out of the list, and moving its date to another year moves it too.',
  },
  wn_ideas_one_place_t: {
    fr: 'Idées : le Kaizen « Création » rejoint l’onglet Idées',
    en: 'Ideas: the Kaizen « Creation » joins the Ideas tab',
  },
  wn_ideas_one_place_d: {
    fr: 'Les entrées de Kaizen « Création » sont devenues des idées ou des lignes sur leurs œuvres : rien n’est perdu. Neuf rappels qui étaient en fait des idées y sont aussi, à leur date d’origine, et Nouveautés est maintenant dans Opérations & Stratégie.',
    en: 'The entries of Kaizen « Creation » became ideas or lines on their works: nothing is lost. Nine reminders that were really ideas are there too, at their original date, and What’s new now sits in Operations & Strategy.',
  },
  // 3.1.58 (2026-11-18) — supply orders.
  wn_supply_orders_t: {
    fr: 'Fournitures : commandes à un fournisseur, achats en magasin',
    en: 'Supplies: orders to a supplier, shop purchases',
  },
  wn_supply_orders_d: {
    fr: 'Dans Studio → Fournitures → Commandes, vous notez une commande à un fournisseur ou un achat en magasin déjà reçu. « Recevoir » ajoute les quantités au stock et met à jour le coût et le fournisseur (une livraison partielle reste ouverte, « Clore » accepte un manque), et la dépense se crée depuis la commande avec sa facture ou son ticket.',
    en: 'In Studio → Supplies → Orders, you record an order to a supplier or a shop purchase already received. « Receive » adds the quantities to stock and updates cost and supplier (a partial delivery stays open, « Close » accepts a shortfall), and the expense is created from the order with its invoice or ticket.',
  },
  // 3.1.57 (2026-11-18) — order dates in the calendar.
  wn_order_calendar_t: {
    fr: 'Commandes : leurs dates arrivent dans votre agenda Google ou Microsoft',
    en: 'Orders: their dates land in your Google or Microsoft calendar',
  },
  wn_order_calendar_d: {
    fr: 'Les dates d’une commande (sortie, retour, livraison…) s’ajoutent à votre agenda relié à la création, à chaque étape et à l’annulation ; un bouton dans la commande le refait à la main. Sans agenda relié, rien ne change.',
    en: 'An order’s dates (out, back, delivery…) are added to your linked calendar on creation, at each step and on cancel; a button in the order does it by hand. With no calendar linked, nothing changes.',
  },
  // 3.1.56 (2026-11-18) — R7b order chain, menu counts, Overview strip.
  wn_order_cascade_t: {
    fr: 'Commandes : la suite s’enchaîne, de la signature à la facture',
    en: 'Orders: the next steps follow on, from signature to invoice',
  },
  wn_order_cascade_d: {
    fr: 'Une commande signée ouvre son envoi dans Logistique, une commande payée prépare le certificat, et la facture a son papier ; Logistique montre les envois en cours. Le menu compte les commandes, la production, le pipeline, les événements et les envois, et la Vue d’ensemble a une bande Commandes · Événements · Système.',
    en: 'A signed order opens its shipment in Logistics, a paid order prepares the certificate, and the invoice has its paper; Logistics shows shipments in progress. The menu counts orders, production, pipeline, events and shipments, and the Overview has a strip Orders · Events · System.',
  },
  // 3.1.55 (2026-11-18) — news where it happened (TODO 24).
  wn_theme_notes_t: {
    fr: 'Thèmes : un champ de notes, des noms plus courts',
    en: 'Themes: a notes field, shorter names',
  },
  wn_theme_notes_d: {
    fr: 'Chaque thème a un champ de notes (sens, source, texte de travail), donc son nom reste court : les quatre noms les plus longs ont été raccourcis et leur texte déplacé dans les notes. Les notes restent internes : le site public ne montre que le nom.',
    en: 'Each theme has a notes field (meaning, source, working text), so its name stays short: the four longest names were shortened and their text moved into the notes. Notes stay internal: the public site shows only the name.',
  },
  wn_news_where_it_happened_t: {
    fr: 'Nouveautés : un point sur l’onglet changé, un mot de Pem sur Aujourd’hui',
    en: 'What’s new: a dot on the changed tab, a word from Pem on Today',
  },
  wn_news_where_it_happened_d: {
    fr: 'Un point apparaît sur l’onglet du menu qui a changé ; en l’ouvrant, une ligne « Nouveau ici : … » avec « Compris ». Sur Aujourd’hui, une note vocale de Pem avec « #équipe » dans son sujet s’affiche pour toute l’équipe pendant 3 semaines, avec les dernières nouveautés en dessous.',
    en: 'A dot appears on the menu tab that changed; opening it shows a line « New here: … » with « Got it ». On Today, a voice note from Pem with « #équipe » in its subject shows to the whole team for 3 weeks, with the latest news under it.',
  },
  // 3.1.54 (2026-11-18) — image room, « Volée », voice notes, sale paper.
  wn_inputs_review_t: {
    fr: 'Journal et site : notes vocales, photos d’inspiration, motif des demandes',
    en: 'Journal and site: voice notes, inspiration photos, enquiry reasons',
  },
  wn_inputs_review_d: {
    fr: 'Une note vocale se supprime depuis le Journal, et un « #1234 » dit dans la note montre l’œuvre (vignette et titre). Une photo d’inspiration prise au téléphone rejoint le Journal du jour et peut être reliée à une œuvre ou une idée ; le formulaire du site enregistre le motif de la demande (acquérir, commande, exposition, presse), le mode Création de la carte s’affiche dès l’ouverture, et l’ancien champ Commentaires n’apparaît plus quand il est vide.',
    en: 'A voice note can be deleted from the Journal, and a « #1234 » said in the note shows the work (thumbnail and title). An inspiration photo taken on the phone joins that day in the Journal and can be linked to a work or an idea; the site form saves the reason for the enquiry (buy, commission, exhibition, press), the map’s Création mode shows as soon as it opens, and the old Commentaires field no longer shows when empty.',
  },
  wn_image_room_stolen_t: {
    fr: 'Fiche d’œuvre : image plus grande, sort « Volée », notes vocales',
    en: 'Work card: bigger image, « Stolen » fate, voice notes',
  },
  wn_image_room_stolen_d: {
    fr: 'Sur l’ordinateur, l’image de la fiche prend presque toute la hauteur de l’écran, en pleine définition. Une œuvre peut maintenant être « Volée » (puis « Retrouvée »), comme Détruite ou Perdue, avec sa ligne d’historique ; une note vocale courte ou sans parole n’attend plus « transcription à venir » (le texte dicté sur le téléphone est utilisé), le bon de vente précise les 48 h pour signaler un dommage à la livraison, et le titre des nouveautés montre la version en cours.',
    en: 'On the computer, the card’s image takes nearly the full screen height, at full resolution. A work can now be « Stolen » (then « Found »), like Destroyed or Lost, with its history line; a short or silent voice note no longer waits on « transcript to come » (the phone’s dictated text is used), the sale paper states the 48 h to report damage on delivery, and the What’s new title shows the current version.',
  },
  // 3.1.53 (2026-11-18) — R7, Pem's review.
  wn_orders_review_t: {
    fr: 'Commandes : les demandes de votre relecture sont faites',
    en: 'Orders: what your review asked for is done',
  },
  wn_orders_review_d: {
    fr: 'Dans une commande, un nouveau contact se crée depuis le formulaire, le prix final se calcule à la saisie (prix − remise) avec une ligne TVA « à définir », et « Remis » s’affiche sur les dons. On peut aussi « Créer la commande » depuis Pipeline et « Marquer remboursé » une vente retournée ; une vente « emportée aujourd’hui » à l’atelier passe « Livrée » dès le paiement (sauf commandes à faire et œuvres gardées), et une œuvre donnée ne revient plus en « Disponible ».',
    en: 'In an order, a new contact can be created from the form, the final price is worked out as you type (price − discount) with a VAT line « to be set », and « Handed over » shows on gifts. You can also « Create the order » from Pipeline and « Mark refunded » on a returned sale; a studio sale « taken away today » becomes « Delivered » as soon as it is paid (except commissions and held works), and a given work no longer goes back to « Available ».',
  },
  // 3.1.52 (2026-11-18) — R6.
  wn_events_tab_t: {
    fr: 'Expositions : un onglet par événement, avec œuvres, tâches et personnes',
    en: 'Exhibitions: one tab per event, with works, tasks and people',
  },
  wn_events_tab_d: {
    fr: 'Dans Studio → Expositions, la liste des événements montre pour chacun ses œuvres (et où est chacune maintenant), les cases de préparation datées (cartel, constat, emballage, accrochage, photo…), les personnes et leur rôle, et ce qu’il reste à préparer. Les sorties d’œuvres passent par un Prêt ou un Dépôt en brouillon créé depuis l’événement ; sur le téléphone, une vue « sur place » est disponible, et les pages du téléphone sont plus légères.',
    en: 'In Studio → Exhibitions, the event list shows for each one its works (and where each is now), the dated prep ticks (label, condition report, packing, hanging, photo…), the people and their roles, and what is left to prepare. Works go out through a draft Loan or Deposit made from the event; on the phone an « on site » view is available, and the phone pages are lighter.',
  },

  // 3.1.8 (2026-11-14) — export rebuilt with a live preview (B3); Constellation arrows.
  // 3.1.30 (2026-11-16) — the rest of the catalogue in one request (TODO 19).
  // 3.1.51 (2026-11-17) — work rules batch 2.
  wn_previews_everywhere_t: {
    fr: 'Œuvres : un numéro d’œuvre montre sa vignette et son titre',
    en: 'Works: a work number shows its thumbnail and title',
  },
  wn_previews_everywhere_d: {
    fr: 'Dans Commandes, Coffre, Production, Pipeline, Constellation, ⌘K et les listes de choix, chaque œuvre apparaît avec sa vignette et son titre ; un appui long ou le survol l’affiche en grand. Une œuvre détruite ou perdue ne peut plus être cochée « Montrable ».',
    en: 'In Orders, Vault, Production, Pipeline, Constellation, ⌘K and the pickers, each work now shows its thumbnail and title; a long press or hover shows it large. A destroyed or lost work can no longer be ticked « Showable ».',
  },
  wn_work_rules_checked_t: {
    fr: 'Fiche œuvre : l’historique ne se perd plus, la photo validée prévient',
    en: 'Work card: history is no longer lost, and validating a photo warns first',
  },
  wn_work_rules_checked_d: {
    fr: 'Enregistrer une fiche n’efface plus une ligne d’historique écrite entre-temps. Valider la photo d’une œuvre de l’atelier demande d’abord confirmation, car elle passera « Disponible » et sera visible sur le site ; la modification en lot refuse « Catalogué » sans photo.',
    en: 'Saving a card no longer erases a history line written in the meantime. Validating the photo of a studio work now asks first, because it will become « Available » and show on the website; batch edit refuses « Catalogued » without a photo.',
  },
  // 3.1.50 (2026-11-17) — R7 closes: Confié, 14-day return; work state batch 1.
  wn_work_state_one_rule_t: {
    fr: 'Fiche et Production : une seule règle pour l’état d’une œuvre',
    en: 'Card and Production: one rule for a work’s state',
  },
  wn_work_state_one_rule_d: {
    fr: 'Une œuvre cataloguée dont la photo est validée passe « Disponible » toute seule, sinon elle reste « En production ». Les tâches Cataloguer et Photographier s’ouvrent et se ferment seules, et l’historique note chaque changement de statut, de propriétaire ou de dépositaire.',
    en: 'A catalogued work with its photo approved becomes « Available » by itself, otherwise it stays « In production ». The Catalogue and Photograph tasks open and close by themselves, and the history notes every change of status, owner or holder.',
  },
  wn_return_14_days_confie_t: {
    fr: 'Commandes : 14 jours de retour sur chaque vente, et les œuvres « Confié »',
    en: 'Orders: a 14-day return on every sale, and « Entrusted » works',
  },
  wn_return_14_days_confie_d: {
    fr: 'Chaque vente a 14 jours de retour dès la livraison : la commande, la fiche et le téléphone montrent les jours restants, et l’argent reçu ne compte dans Revenus & dépenses qu’après ce délai. « Retour » annule la vente, remet les œuvres à l’atelier et affiche le montant à rembourser ; le nouveau type « Confié » suit une œuvre chez un encadreur, un restaurateur ou un photographe.',
    en: 'Every sale has 14 days to return from delivery: the order, the card and the phone show the days left, and received money only counts in Revenue & expenses after that period. « Return » cancels the sale, brings the works back to the studio and shows the amount to refund; the new « Entrusted » kind follows a work at a framer, restorer or photographer.',
  },
  // 3.1.49 (2026-11-17) — Archive = the shelf (archive_shelf.sql).
  wn_archive_shelf_t: {
    fr: 'Archive : une œuvre y entre une fois cataloguée, et peut en sortir',
    en: 'Archive: a work goes in once catalogued, and can come back out',
  },
  wn_archive_shelf_d: {
    fr: 'Une œuvre ne part en archive qu’une fois cataloguée (une fiche partielle suffit) ; ses tâches ouvertes sont alors mises en pause. Pour la ressortir, choisissez « Artiste » puis son étape : « En production » (les tâches reviennent) ou « Disponible » si la photo est faite.',
    en: 'A work goes to the archive only once catalogued (a partial card is enough); its open tasks are then paused. To bring it back, choose « Artist » then its stage: « In production » (the tasks come back) or « Available » if the photo is done.',
  },
  // 3.1.49 (2026-11-17) — R4 build v1; R7 values + gift at handover.
  wn_orders_values_gift_handover_t: {
    fr: 'Commandes : une valeur par œuvre, et le don se fait à la remise',
    en: 'Orders: a value per work, and a gift happens at handover',
  },
  wn_orders_values_gift_handover_d: {
    fr: 'Chaque œuvre d’une commande a sa valeur : assurance pour un prêt, prix convenu pour un dépôt, valeur de référence pour un don. Pour un don, signer l’acte ne change rien : à la remise, le bénéficiaire devient propriétaire et l’acte est refait à cette date.',
    en: 'Each work on an order has its value: insurance for a loan, agreed price for a deposit, reference value for a gift. For a gift, signing the deed changes nothing: at handover the recipient becomes the owner and the deed is remade with that date.',
  },
  wn_timeline_map_previews_t: {
    fr: 'Catalogue : un onglet Chronologie, et la carte « Création »',
    en: 'Catalogue: a Timeline tab, and the « Création » map',
  },
  wn_timeline_map_previews_d: {
    fr: 'Sur ordinateur, Catalogue → Chronologie montre vos œuvres, séances, jours du Journal et commandes dans le temps ; choisir une période ouvre ce qu’elle contient. La Carte gagne le mode « Création » (où les œuvres ont été faites), et chaque numéro #1234 s’affiche avec sa vignette et son titre.',
    en: 'On a computer, Catalogue → Timeline shows your works, sessions, Journal days and orders over time; picking a span opens what it holds. The Map gains a « Création » mode (where the works were made), and every #1234 number shows with its thumbnail and title.',
  },
  // 3.1.48 (2026-11-17) — destroyed / lost works on the card and in the history; R7 step 2.
  wn_orders_everywhere_t: {
    fr: 'Vente, dépôt, prêt ou don : toujours une commande',
    en: 'Sale, deposit, loan or gift: always an order',
  },
  wn_orders_everywhere_d: {
    fr: 'Le menu Commercial devient Business et Ventes devient Commandes. Un don, une vente, un dépôt ou un envoi pour une exposition crée une commande en brouillon avec son papier, et l’œuvre ne bouge qu’aux étapes de la commande ; sur une vente signée, « Encaisser » enregistre le paiement dans Revenus & dépenses.',
    en: 'The Commercial menu is now Business and Sales is now Orders. A gift, sale, deposit or shipment for an exhibition makes a draft order with its paper, and the work moves only at the order’s steps; on a signed sale, « Record a payment » adds it to Revenue & expenses.',
  },
  wn_fate_card_history_t: {
    fr: 'Fiche d’une œuvre détruite ou perdue : elle le dit',
    en: 'Card of a destroyed or lost work: it says so',
  },
  wn_fate_card_history_d: {
    fr: 'La ligne Production affiche « Détruite · date » au lieu de « En production », et le constat de destruction ou de perte s’écrit dans Historique / provenance (« Retrouvée » quand une perte est close). Enregistrer la fiche n’ajoute plus de fausse ligne de changement de statut.',
    en: 'The Production row shows « Destroyed · date » instead of « In production », and the destruction or loss report is written in History / provenance (« Found » when a loss is closed). Saving the card no longer adds a false status-change line.',
  },
  // 3.1.47 (2026-11-17) — one language per page; R8 first batch.
  wn_lighter_pages_site_t: {
    fr: 'Pages plus légères, et site public retouché',
    en: 'Lighter pages, and the public site touched up',
  },
  wn_lighter_pages_site_d: {
    fr: 'Chaque page n’envoie que la langue choisie : le téléphone charge environ un cinquième de moins. Sur le site public, la légende d’une œuvre donne son support, le formulaire de contact propose Acquérir une œuvre, Commande, Exposition ou Presse, et un lien partagé montre une grande image de l’œuvre.',
    en: 'Each page now sends only the chosen language: the phone loads about a fifth less. On the public site, a work’s caption gives its medium, the contact form offers Buy a work, Commission, Exhibition or Press, and a shared link shows a large image of the work.',
  },
  // 3.1.46 (2026-11-17) — R7 build step 1.
  wn_orders_papers_t: {
    fr: 'Commandes : chaque sortie d’œuvre a son papier',
    en: 'Orders: every work that leaves has its paper',
  },
  wn_orders_papers_d: {
    fr: 'Dans Ventes, « Commandes » réunit tout ce qui sort de l’atelier (vente, dépôt-vente, prêt, don) avec ses étapes. Chaque commande a son papier (bon de commande, bordereau, contrat de prêt ou acte de don) rangé dans le Coffre, la copie signée à côté ; un dépôt ou un prêt demande ses dates de sortie et de retour.',
    en: 'In Sales, « Orders » gathers everything that leaves the studio (sale, consignment, loan, gift) with its steps. Each order has its paper (order form, slip, loan contract or deed of gift) filed in the Vault, the signed copy beside it; a consignment or loan asks for its out and back dates.',
  },
  // 3.1.45 (2026-11-17) — R1 step 7.
  wn_voice_in_journal_t: {
    fr: 'Journal : les notes vocales apparaissent sur leur jour',
    en: 'Journal: voice notes show on their day',
  },
  wn_voice_in_journal_d: {
    fr: 'Une note vocale s’affiche sur son jour parmi les entrées, et « Relier… » la rattache à une œuvre, une idée, un projet, un constat ou un rappel daté. L’écran « Notes » disparaît (son ancien lien ouvre le Journal), l’enregistrement ne demande plus de type ni de projet, et le PC suggère moins de liens, les plus proches seulement.',
    en: 'A voice note shows on its day among the entries, and « Link… » ties it to a work, an idea, a project, a condition report or a dated reminder. The « Notes » screen is gone (its old link opens the Journal), recording no longer asks for a kind or a project, and the PC suggests fewer links, only the closest.',
  },
  // 3.1.44 (2026-11-17) — R2 speed safeguards.
  wn_today_cached_copy_t: {
    fr: 'Téléphone, Aujourd’hui : la page s’ouvre tout de suite',
    en: 'Phone, Today page: it opens at once',
  },
  wn_today_cached_copy_d: {
    fr: '« Aujourd’hui » s’affiche d’abord avec la dernière copie gardée par le téléphone, puis se met à jour ; au-delà d’une minute, « Mis à jour il y a N min » le dit. Se déconnecter efface ces copies, et les volets repliés s’ouvrent aussi plus vite.',
    en: '« Today » first shows the last copy the phone kept, then refreshes; past one minute, « Updated N min ago » says so. Signing out wipes these copies, and the folded sections also open faster.',
  },
  // 3.1.43 (2026-11-17) — R1 6.4b: work notes as lines, « Pour vous » (the Fil on Overview is admin-only: not here); readable field names.
  wn_work_note_lines_t: {
    fr: 'Fiche œuvre : une ligne de note par personne',
    en: 'Work card: one note line per person',
  },
  wn_work_note_lines_d: {
    fr: 'Les notes d’une œuvre deviennent des lignes séparées, chacune avec son auteur et sa date : on en ajoute une sans toucher aux autres. « Une idée pour Pem ? » lui envoie la ligne directement, et « Pour vous » dans la Vue d’ensemble montre vos lignes et ce qu’elles sont devenues.',
    en: 'A work’s notes become separate lines, each with its author and date: you add one without touching the others. « An idea for Pem? » sends the line straight to Pem, and « For you » in Overview shows your lines and what became of them.',
  },
  wn_field_names_readable_t: {
    fr: 'Champs modifiés : des noms lisibles',
    en: 'Changed fields: readable names',
  },
  wn_field_names_readable_d: {
    fr: 'Quand un champ d’une œuvre change (Aujourd’hui, Journal, comparaison de séance, historique des versions), son nom s’écrit en clair — Année, Statut, Dépositaire, Taux de TVA… — au lieu d’un nom technique.',
    en: 'When a work’s field changes (Today, Journal, session compare, version history), its name is written in plain words — Year, Status, Custodian, VAT rate… — instead of a technical name.',
  },
  // 3.1.42 (2026-11-17) — R2: days, ✦ rows, folds, phone menu.
  wn_today_days_menu_t: {
    fr: 'Téléphone, Aujourd’hui : passer d’un jour à l’autre',
    en: 'Phone, Today page: moving from day to day',
  },
  wn_today_days_menu_d: {
    fr: 'Les boutons ‹ › passent au jour précédent ou suivant, et la page montre les suggestions du PC du jour, les œuvres photographiées ce jour-là et deux volets repliés (champs d’œuvres modifiés, Création). Le menu commence par Aujourd’hui · Idées, et « Notes » est rangé dans le Journal.',
    en: 'The ‹ › buttons step to the previous or next day, and the page shows the day’s PC suggestions, the works photographed that day and two folded sections (changed work fields, Creation). The menu starts with Today · Ideas, and « Notes » is now in the Journal.',
  },
  // 3.1.41 (2026-11-17) — R1: Idées for the team.
  wn_ideas_team_t: {
    fr: 'Idées : proposer une idée et en discuter',
    en: 'Ideas: propose one and discuss it',
  },
  wn_ideas_team_d: {
    fr: 'Les « Concepts » s’appellent maintenant « Idées » : chacun peut lire celles de Pem et y ajouter une ligne, ce qui en fait une discussion. « Proposer une idée » (un texte, un numéro d’œuvre si besoin) l’envoie directement à Pem, qui la classe : petite ou recherche, graine, pousse ou mûre.',
    en: '« Concepts » are now called « Ideas »: everyone can read Pem’s ideas and add a line, which turns an idea into a discussion. « Propose an idea » (a text, a work number if needed) sends it straight to Pem, who sorts it: small or research, seed, sprout or ripe.',
  },
  // 3.1.40 (2026-11-17) — R2: Œuvre + Vocal sheets on the phone bar (the Fil is admin-only: admin guide, not here).
  wn_phone_work_voice_sheets_t: {
    fr: 'Téléphone : « Œuvre » et « Vocal » plus simples',
    en: 'Phone: « Work » and « Voice » made simpler',
  },
  wn_phone_work_voice_sheets_d: {
    fr: 'Le bouton « Œuvre » de la barre propose d’abord : nouvelle œuvre, reprise d’une œuvre ou photos de la séance. Dans « Vocal », les mots s’affichent pendant l’enregistrement quand le téléphone le permet (« Masquer les mots » pour les cacher) et restent comme premier texte de la note ; le choix « Mémo · Général » disparaît.',
    en: 'The bar’s « Work » button first offers: new work, resuming a work, or session photos. In « Voice », the words show while recording when the phone can (« Hide words » turns them off) and stay as the note’s first text; the « Memo · General » choice is gone.',
  },
  // 3.1.39 (2026-11-17) — Triage on the shared swipe deck.
  wn_triage_swipe_undo_t: {
    fr: 'Triage : balayer une carte, 6 secondes pour annuler',
    en: 'Triage: swipe a card, 6 seconds to undo',
  },
  wn_triage_swipe_undo_d: {
    fr: 'Le Triage (publications en attente, demandes du site) montre une carte à la fois : à gauche pour refuser ou classer, à droite pour valider, ou avec les boutons ✕ ✓ ou les flèches du clavier. « Annuler » ramène la carte pendant 6 secondes, et rien n’est envoyé avant.',
    en: 'Triage (posts waiting to go out, site enquiries) shows one card at a time: left to reject or file, right to approve, or use the ✕ ✓ buttons or the arrow keys. « Undo » brings the card back for 6 seconds, and nothing is sent before.',
  },
  // 3.1.38 (2026-11-17) — R2: « À revoir » actions on Aujourd'hui; « Plus tard ».
  wn_see_again_later_t: {
    fr: 'Téléphone, Aujourd’hui : « À revoir » une carte à la fois, et « Plus tard »',
    en: 'Phone, Today page: « See again » one card at a time, and « Later »',
  },
  wn_see_again_later_d: {
    fr: '« À revoir » montre une carte à la fois (« 1 / 3 › ») avec ses boutons : ouvrir, écrire à ce sujet, lier, sans rapport. « Ne plus montrer » devient « Plus tard » : l’entrée ou l’œuvre revient dans 7 jours, alors que « Sans rapport » reste définitif.',
    en: '« See again » shows one card at a time (« 1 / 3 › ») with its buttons: open, write about it, link, not related. « Don’t show again » becomes « Later »: the entry or work comes back in 7 days, while « Not related » stays final.',
  },
  // 3.1.37 (2026-11-17) — R2: the Hub opens on « Aujourd'hui », streamed; Bureau fold; Journal quick row → bar.
  wn_hub_opens_today_t: {
    fr: 'Téléphone : l’app s’ouvre sur « Aujourd’hui »',
    en: 'Phone: the app opens on « Today »',
  },
  wn_hub_opens_today_d: {
    fr: 'La date et la barre de saisie arrivent tout de suite, puis « À revoir », les œuvres et les écrits du jour. Pipeline, Vente, Triage, Contact, Document, Problème et « Se déconnecter » sont rangés dans « Bureau », replié en bas.',
    en: 'The date and the input bar come at once, then « See again », the works and the writings of the day. Pipeline, Sale, Triage, Contact, Document, Issue and « Sign out » are in « Desk », folded at the bottom.',
  },
  // 3.1.36 (2026-11-17) — R2: « Aujourd'hui » light phone page + one input bar on every phone screen.
  wn_phone_today_bar_t: {
    fr: 'Téléphone : « Aujourd’hui » plus léger et une seule barre en bas',
    en: 'Phone: a lighter « Today » and one bar at the bottom',
  },
  wn_phone_today_bar_d: {
    fr: 'La page « Aujourd’hui » affiche d’un coup la journée, « À revoir », les œuvres du jour et les écrits, sans charger tout l’atelier. En bas de chaque écran, une seule barre : Écrire · Vocal · Œuvre · Photo · doc (document, carte de visite, étiquette QR) ; les rappels restent dans le menu.',
    en: 'The « Today » page shows the day, « See again », the works of the day and the writings all at once, without loading the whole studio. At the bottom of every screen, one bar: Write · Voice · Work · Photo · doc (document, business card, QR label); reminders stay in the menu.',
  },
  // 3.1.35 (2026-11-17) — long-press preview (B13) + small GIF captions (B14).
  wn_loupe_gif_caption_fixes_t: {
    fr: 'Aperçu d’une œuvre au téléphone, et légende des petits GIF',
    en: 'Long-press preview on the phone, and small GIF captions',
  },
  wn_loupe_gif_caption_fixes_d: {
    fr: 'Au téléphone, l’aperçu d’une œuvre (appui long sur sa vignette) se ferme d’un toucher, ne revient plus tout seul et la liste ne défile plus dessous. Dans l’export de diaporama, la légende d’un petit GIF tient en bas de l’image (coupée par « … » si besoin) et disparaît sous 88 px.',
    en: 'On the phone, a work’s preview (long press on its thumbnail) closes with a tap, no longer comes back by itself, and the list no longer scrolls underneath. In the slideshow export, a small GIF’s caption fits at the bottom of the image (cut with « … » if needed) and is left out under 88 px.',
  },
  // 3.1.34 (2026-11-17) — R3 step 3: phone recording screen + card rules.
  wn_work_record_phone_t: {
    fr: 'Téléphone : enregistrer une œuvre avec « + œuvre »',
    en: 'Phone: record a work with « + œuvre »',
  },
  wn_work_record_phone_d: {
    fr: '« + œuvre » ouvre un écran court : « Nouvelle œuvre » (photo, titre, technique, support, format, lieu) ou « Reprise » (choisir l’œuvre, ajouter la photo et une ligne « Reprise » dans son historique, même numéro). Les boutons de la fiche se touchent plus facilement, et une œuvre en archive ne peut plus être « Disponible ».',
    en: '« + œuvre » opens a short screen: « Nouvelle œuvre » (photo, title, technique, support, format, place) or « Reprise » (pick the work, add the photo and a « Reprise » line in its history, same number). The card’s buttons are easier to tap, and an archived work can no longer be « Available ».',
  },
  // 3.1.33 (2026-11-17) — R3 step 2: the card's « Objet » part.
  wn_work_card_objet_t: {
    fr: 'Fiche œuvre, « Objet » : envois, commande et présentation',
    en: 'Work card, « Objet »: shipments, commission and presentation',
  },
  wn_work_card_objet_d: {
    fr: '« Objet » montre les envois de l’œuvre avec leurs dates de livraison et de retour (un repère en haut tant qu’un envoi est en cours), la « Commande » avec son client, et les étapes Montée / Encadrée / Exposable / Prêt à diffuser. Chaque pastille explique son sens au survol (appui long au téléphone), et « Montée » n’est plus effacée à l’enregistrement.',
    en: '« Objet » shows the work’s shipments with their delivery and return dates (a marker on top while a shipment is open), the « Commande » with its client, and the steps Mounted / Framed / Exhibitable / Ready to share. Each chip explains itself on hover (long press on the phone), and « Mounted » is no longer cleared on save.',
  },
  // 3.1.32 (2026-11-16) — R3 step 1: the work card re-laid out.
  wn_work_card_r3_t: {
    fr: 'Fiche œuvre réorganisée : l’essentiel en haut, deux tiroirs',
    en: 'Work card reorganised: essentials on top, two drawers',
  },
  wn_work_card_r3_d: {
    fr: 'En haut l’essentiel (image, étapes en couleur, propriété, gardien, technique, dimensions, période), puis deux tiroirs « Création » et « Objet » ; « Replié » regroupe les champs vides, « Développé » ouvre tout. Les images se réordonnent en les glissant, chaque couleur montre son code, et Annuler / Enregistrer restent en bas.',
    en: 'The essentials come first (picture, coloured stages, ownership, custodian, technique, dimensions, period), then two drawers, « Création » and « Objet »; « Replié » gathers the empty fields, « Développé » opens everything. Drag pictures to reorder them, each colour shows its code, and Cancel / Save stay at the bottom.',
  },
  // 3.1.31 (2026-11-16) — one card per work link; Overview counts from the start (TODO 18).
  wn_work_link_one_card_t: {
    fr: 'Un lien #1234 ouvre l’œuvre dans le panneau latéral',
    en: 'A #1234 link opens the work in the side panel',
  },
  wn_work_link_one_card_d: {
    fr: 'Sur ordinateur, un lien #1234 vers l’Inventaire (Journal, Notes, scan) montre l’œuvre dans le panneau latéral au lieu d’ouvrir une seconde fiche par-dessus.',
    en: 'On a computer, a #1234 link to the Inventory (Journal, Notes, scan) shows the work in the side panel instead of opening a second card on top.',
  },
  wn_overview_counts_server_t: {
    fr: 'Vue d’ensemble : les chiffres sont justes dès l’ouverture',
    en: 'Overview: the numbers are right from the start',
  },
  wn_overview_counts_server_d: {
    fr: 'Les chiffres comptent tout le catalogue dès l’ouverture, sans attendre qu’il soit chargé.',
    en: 'The numbers count the whole catalogue as soon as the page opens, without waiting for it to load.',
  },
  wn_catalogue_one_call_t: {
    fr: 'Inventaire : le catalogue complet arrive plus vite',
    en: 'Inventory: the full catalogue arrives sooner',
  },
  wn_catalogue_one_call_d: {
    fr: 'Après les premières œuvres, le reste du catalogue arrive d’un coup au lieu de tranche par tranche : l’Inventaire est complet bien plus tôt.',
    en: 'After the first works, the rest of the catalogue arrives in one go instead of slice by slice: the Inventory is complete much sooner.',
  },
  // 3.1.29 (2026-11-16) — batch 2: one read on open (TODO 18), Journal ✦ loupe (B12), Constellation panel (B11).
  wn_open_one_read_t: {
    fr: 'La fiche d’une œuvre et la Vue d’ensemble s’ouvrent plus vite',
    en: 'A work card and Overview open faster',
  },
  wn_open_one_read_d: {
    fr: 'Elles se chargent en une seule fois au lieu de plusieurs à la suite : la fiche est prête environ 3 fois plus vite.',
    en: 'They now load in one go instead of several in a row: the card is ready about 3 times faster.',
  },
  wn_journal_suggestion_loupe_t: {
    fr: 'Journal : aperçu et loupe sur les œuvres suggérées par le PC',
    en: 'Journal: preview and loupe on works the PC suggests',
  },
  wn_journal_suggestion_loupe_d: {
    fr: 'Les œuvres suggérées par le PC, celles de « Création » et la liste des modifications montrent l’aperçu et la loupe au survol, comme les liens confirmés ; une œuvre sans titre dit « Sans titre ». Dans Constellation, « Tout en groupe » reste dans le panneau et « Effacer tout » devient le bouton ⌫.',
    en: 'Works the PC suggests, the « Création » works and the changes list show the preview and loupe on hover, like confirmed links; a work with no title says « Untitled ». In Constellation, « Tout en groupe » stays inside the panel and « Clear all » becomes the ⌫ button.',
  },
  // 3.1.28 (2026-11-16) — parallel batch 1: B9 quick fixes, small round GIFs (21), Constellation tools (20).
  wn_constellation_tools_t: {
    fr: 'Constellation : annuler, sélection au rectangle, flèches',
    en: 'Constellation: undo, rectangle selection, arrows',
  },
  wn_constellation_tools_d: {
    fr: 'Ctrl+Z annule (Ctrl+Maj+Z rétablit) dessins, textes, déplacements et liens, et un lien supprimé revient avec sa note. Maj+glisser trace un rectangle de sélection, l’outil flèche dessine à main levée, et un mode d’emploi replié dans le panneau de droite explique les gestes ; « Tout ajouter » s’arrête exprès à 120 œuvres.',
    en: 'Ctrl+Z undoes (Ctrl+Shift+Z redoes) drawings, texts, moves and links, and a deleted link comes back with its note. Shift+drag draws a selection rectangle, the arrow tool draws freehand, and a folded how-to in the right panel explains the gestures; « Add all » stops at 120 works, on purpose.',
  },
  wn_slideshow_small_gifs_t: {
    fr: 'Diaporama : de très petits GIF et un cadre rond',
    en: 'Slideshow: very small GIFs and a round frame',
  },
  wn_slideshow_small_gifs_d: {
    fr: 'Un curseur règle le grand côté de l’image jusqu’à 40 px (40 × 40, 50 × 60…), et avec « Entière (fond autour) » un cadre rond met l’image dans un cercle. Sous 1 Mo, la taille du fichier s’affiche en Ko.',
    en: 'A slider sets the image’s long side down to 40 px (40 × 40, 50 × 60…), and with « Whole (background around) » a round frame puts the picture in a circle. Under 1 MB, the file size shows in KB.',
  },
  wn_inventory_card_fixes_t: {
    fr: 'Inventaire et fiche : petites corrections',
    en: 'Inventory and card: small fixes',
  },
  wn_inventory_card_fixes_d: {
    fr: 'La fiche dit « Catalogué » comme l’Inventaire pour une œuvre cataloguée qui attend sa photo, et le lien du QR mène toujours au site public. Dans le tableau, l’année « en cours » et la colonne Diffusion ne sont plus coupées, « Filtres + » ouvre directement une ligne de filtre, et « Historique des versions » devient « Historique des données ».',
    en: 'The card says « Catalogued » like the Inventory for a catalogued work waiting for its photo, and the QR link always leads to the public site. In the table, the « in progress » year and the Broadcast column are no longer cut, « Filters + » opens a filter row straight away, and « Version history » becomes « Data history ».',
  },
  // 3.1.27 (2026-11-16) — labels print the image; text never overlaps (TODO B7, Pem's screenshot).
  wn_labels_image_t: {
    fr: 'Étiquettes : imprimer l’image de l’œuvre',
    en: 'Labels: print the work’s image',
  },
  wn_labels_image_d: {
    fr: 'Avec « Image » cochée, chaque étiquette imprime l’image de l’œuvre à gauche du texte (PDF et HTML, en couleur ou noir et blanc). Sur les planches L7160 et L7651 l’image et le QR ne tiennent pas ensemble, donc l’image se grise quand le QR est coché ; chaque ligne de texte est coupée par « … » plutôt que de se chevaucher, et Statut et notes sont grisés car ils ne s’impriment pas.',
    en: 'With « Image » ticked, each label prints the work’s image left of the text (PDF and HTML, colour or black and white). On the L7160 and L7651 sheets the image and the QR do not fit together, so the image is greyed out when the QR is ticked; each line of text is cut with « … » instead of overlapping, and Status and notes are greyed out because they are not printed.',
  },
  // 3.1.26 (2026-11-15) — Constellation eraser: one whole object per click (TODO B6).
  wn_constellation_eraser_t: {
    fr: 'Constellation : la gomme efface un objet entier',
    en: 'Constellation: the eraser removes a whole object',
  },
  wn_constellation_eraser_d: {
    fr: 'Un clic avec la gomme efface en entier le trait ou le texte sous le curseur, ou à défaut le lien entre deux œuvres ; glisser n’efface plus tout sur son passage. Un lien effacé est supprimé, sans annulation possible.',
    en: 'One click with the eraser removes the whole stroke or text under the cursor, or else the link between two works; dragging no longer wipes everything it passes over. An erased link is deleted, with no undo.',
  },
  // 3.1.25 (2026-11-15) — Constellation keeps the blank canvas + selection for the session (TODO B5).
  wn_constellation_session_t: {
    fr: 'Constellation : le canevas libre reste en place',
    en: 'Constellation: the blank canvas stays in place',
  },
  wn_constellation_session_d: {
    fr: 'Les œuvres posées sur le canevas libre, leur place, vos dessins et la sélection restent quand vous changez d’onglet ou rechargez la page, jusqu’à la fermeture de l’onglet du navigateur.',
    en: 'Works placed on the blank canvas, their spots, your drawings and the selection stay when you switch tabs or reload the page, until you close the browser tab.',
  },
  // 3.1.24 (2026-11-15) — exhibition floor plan: groups, saved moves, open a work (TODO B4).
  wn_floor_plan_groups_t: {
    fr: 'Plan de salle : placer tout un groupe d’œuvres',
    en: 'Floor plan: place a whole group of works',
  },
  wn_floor_plan_groups_d: {
    fr: 'Dans Expositions → Plan de salle, choisissez un groupe d’œuvres au-dessus de la liste : ses œuvres s’affichent et « Tout placer » les pose sur le plan. Une œuvre déplacée garde maintenant sa place, et un double-clic ouvre sa fiche.',
    en: 'In Exhibitions → Floor plan, pick a group of works above the list: its works show and « Place all » puts them on the plan. A moved work now keeps its spot, and a double-click opens its card.',
  },
  // 3.1.22 → corrected 3.1.23 (2026-11-15) — Exhibitions list keeps new and past exhibitions (TODO B3; applications stay in Pipeline).
  wn_exhibitions_all_t: {
    fr: 'Expositions : une exposition créée sans date reste dans la liste',
    en: 'Exhibitions: one created without dates stays in the list',
  },
  wn_exhibitions_all_d: {
    fr: 'Une exposition créée sans dates disparaissait au rechargement ; elle reste maintenant, en tête de liste. L’onglet montre les expositions acceptées, en cours ou passées, et les candidatures (résidences, salons, prix, refusées comprises) restent dans Suivi.',
    en: 'An exhibition created without dates vanished on reload; it now stays, at the top of the list. The tab shows accepted exhibitions, current or past, and applications (residencies, salons, prizes, rejected ones included) stay in Pipeline.',
  },
  // 3.1.21 (2026-11-15) — palette = main colours (TODO B9 #6, docs/TODO_NOTES.md « palette-main-colours »).
  wn_palette_main_colours_t: {
    fr: 'Palette : les couleurs principales de l’œuvre',
    en: 'Palette: the work’s main colours',
  },
  wn_palette_main_colours_d: {
    fr: 'La palette nomme les couleurs de l’œuvre et non leur surface : une touche de rouge, même minuscule, compte comme rouge, et un trait de craie blanche sur fond sombre compte comme blanc. Le bord de la photo (scotch, table) est ignoré, toutes les palettes ont été recalculées et le filtre couleur en tient compte.',
    en: 'The palette names the work’s colours, not their area: a touch of red, even tiny, counts as red, and a white chalk mark on a dark ground counts as white. The photo’s edge (tape, table) is ignored, every palette was recomputed, and the colour filter uses them.',
  },
  // 3.1.20 (2026-11-15) — bug batch 1 (TODO B1, B2, B8, B10, 1f).
  wn_bug_batch_1_t: {
    fr: 'Corrections : Notes, tableaux croisés, Coffre',
    en: 'Fixes: Notes, pivot tables, Vault',
  },
  wn_bug_batch_1_d: {
    fr: 'Notes : la transcription faite par le PC s’affiche dans la note, marquée comme écrite par le PC, « Enregistrer » garde votre version, et changer de note ou d’onglet demande d’enregistrer une transcription modifiée. Les tableaux croisés (Inventaire, Ventes, Rapports, Revenus & Dépenses) et « Fournisseurs » s’ouvrent repliés, les boutons du panneau Coffre ne sont plus coupés et un fichier .txt montre son texte.',
    en: 'Notes: the transcript made by the PC shows in the note, marked as written by the PC, « Save » keeps your version, and switching note or tab asks to save an edited transcript. Pivot tables (Inventory, Sales, Reports, Income & Expenses) and « Suppliers » open collapsed, the Vault panel buttons are no longer cut off, and a .txt file shows its text.',
  },
  // 3.1.19 (2026-11-15) — QR code on labels.
  wn_labels_qr_t: {
    fr: 'Étiquettes : un QR code à imprimer',
    en: 'Labels: a QR code to print',
  },
  wn_labels_qr_d: {
    fr: 'Dans Exporter → Étiquettes, cochez « QR code » pour l’imprimer à droite de chaque étiquette de stockage ou d’inventaire. Scanné avec l’Atelier, il ouvre l’œuvre.',
    en: 'In Export → Labels, tick « QR code » to print it on the right of each storage or inventory label. Scanned with the Atelier, it opens the work.',
  },
  // 3.1.18 (2026-11-15) — slideshow export (docs/archive/PLAN_SLIDESHOW.md step 2).
  wn_slideshow_export_t: {
    fr: 'Diaporama : exporter en GIF ou en images',
    en: 'Slideshow: export as a GIF or images',
  },
  wn_slideshow_export_d: {
    fr: 'Dans les réglages ⚙ du diaporama, « Exporter » crée un GIF animé (une image par œuvre, pause réglable) ou les mêmes images en couleurs complètes (JPEG ou PNG, numérotées, dans un ZIP) pour en faire une vidéo plus tard. Au choix : 1:1, 4:5, 9:16 Reels, 16:9 ou sur mesure, l’image entière ou remplissant le cadre ; en 9:16 la légende reste hors des bandes d’Instagram, et tout se fait dans le navigateur.',
    en: 'In the slideshow settings ⚙, « Export » makes an animated GIF (one frame per work, adjustable pause) or the same frames in full colour (JPEG or PNG, numbered, in a ZIP) to make a video later. You choose 1:1, 4:5, 9:16 Reels, 16:9 or custom, the whole picture or filling the frame; in 9:16 the caption stays out of Instagram’s bands, and it all runs in the browser.',
  },
  // 3.1.17 (2026-11-15) — slideshow (TODO R5, docs/archive/PLAN_SLIDESHOW.md step 1).
  wn_slideshow_t: {
    fr: 'Diaporama d’une sélection d’œuvres',
    en: 'Slideshow of a selection of works',
  },
  wn_slideshow_d: {
    fr: 'Sélectionnez des œuvres puis « Diaporama » : chaque œuvre passe en plein écran, entière, sur fond noir, gris ou blanc (flèches ← →, ou glisser au téléphone ; Espace pour lecture / pause). Les réglages ⚙ fixent la durée, la transition, la légende et l’ordre, et « Enregistrer » garde le diaporama pour toute l’équipe dans Catalogue → Diaporamas.',
    en: 'Select works then « Slideshow »: each work goes full screen, whole, on black, grey or white (← → keys, or swipe on the phone; Space to play / pause). The ⚙ settings set the timing, transition, caption and order, and « Save » keeps the slideshow for the whole team in Catalogue → Slideshows.',
  },
  // 3.1.16 (2026-11-14) — Inventory états: Catalogué named, sort by stage, État filter, + filter list A→Z (Pem).
  wn_inventory_states_t: {
    fr: 'Inventaire : « Catalogué », et les états triés et filtrables',
    en: 'Inventory: « Catalogued », and states sorted and filterable',
  },
  wn_inventory_states_d: {
    fr: 'Le second stade de production s’appelle « Catalogué » (point jaune) ; trier par État suit l’ordre des stades, de En production à Perdue, et un menu « État » rejoint les filtres. La liste « + filter » donne un nom clair à chaque champ, cache les champs techniques et suit l’ordre alphabétique, comme toutes les listes.',
    en: 'The second production stage is now called « Catalogued » (yellow dot); sorting by State follows the stages, from In production to Lost, and a « State » menu joins the filters. The « + filter » list gives each field a clear name, hides technical fields and is alphabetical, like every list.',
  },
  // 3.1.16 (2026-11-14) — Inventory year cell, phone works dated, duplicate fix (Pem).
  wn_inventory_year_in_progress_t: {
    fr: 'Inventaire : « en cours » au lieu de « — » pour l’année',
    en: 'Inventory: « in progress » instead of « — » for the year',
  },
  wn_inventory_year_in_progress_d: {
    fr: 'Une œuvre encore en production et sans année affiche « en cours » sous ses dimensions (le « — » faisait croire à une date manquante). Les œuvres enregistrées depuis le téléphone avant le 8 novembre ont reçu leur année (2026), et enregistrer une ligne de session ne crée plus l’œuvre en double.',
    en: 'A work still in production with no year now reads « in progress » under its size (the « — » looked like a missing date). Works recorded from the phone before 8 November got their year (2026), and saving a session line no longer creates the work twice.',
  },
  // 3.1.15 (2026-11-14) — desktop sidebar order (Pem).
  wn_sidebar_catalogue_up_t: {
    fr: 'Menu de gauche : Catalogue remonte',
    en: 'Left menu: Catalogue moves up',
  },
  wn_sidebar_catalogue_up_d: {
    fr: 'Sur ordinateur, le menu de gauche suit cet ordre : Kaizen, Catalogue (Inventaire en tête), Terrain (Production, Journal, Notes vocales), Studio, Commercial, Public. Le menu du téléphone ne change pas.',
    en: 'On a computer, the left menu now reads: Kaizen, Catalogue (Inventory first), Field (Production, Journal, Voice notes), Studio, Commercial, Public. The phone menu does not change.',
  },
  // 3.1.14 (2026-11-14) — staged session photos shown; production dates partial + end by hand; new / found in WorkForm (TODO 2–4).
  wn_staged_photos_dates_t: {
    fr: 'Photos de session en attente, et dates de production',
    en: 'Waiting session photos, and production dates',
  },
  wn_staged_photos_dates_d: {
    fr: 'Une photo de session pas encore sur son œuvre est marquée « en attente » dans la journée du Journal et sur la fiche (section Sessions), avec « Ouvrir la session ». Sur la fiche, le début et la fin de production acceptent une année, un mois ou un jour (2021, 06/2024, 22/08/2026), et « Nouvelle œuvre » demande si elle est nouvelle ou ancienne.',
    en: 'A session photo not yet on its work is marked « waiting » on the Journal day and on the card (Sessions section), with « Open the session ». On the card, production start and end take a year, a month or a day (2021, 2024-06, 2026-08-22), and « New work » asks whether it is new or older.',
  },
  // 3.1.13 (2026-11-14) — Journal on the phone (Pem, opening the Journal on his phone).
  wn_journal_phone_tidy_t: {
    fr: 'Téléphone, Journal : on reste sur la journée',
    en: 'Phone, Journal: you stay on the day',
  },
  wn_journal_phone_tidy_d: {
    fr: 'Le Journal s’ouvre plus vite, directement sur la page du jour depuis le Hub. Dans « À revoir » et les œuvres du jour, toucher une vignette montre l’image en grand ; un toucher la ferme, et « Ouvrir » mène toujours à la fiche. Le « + » (nouvelle œuvre) passe dans le menu, et la fenêtre « Quoi de neuf » ne s’ouvre plus seule : la liste est dans Kaizen.',
    en: 'The Journal opens faster, straight on today’s page from the Hub. In « See again » and the day’s works, tapping a thumbnail shows the picture large; a tap closes it, and « Open » still goes to the card. The « + » (new work) moves into the menu, and the « What’s new » window no longer opens by itself: the list is in Kaizen.',
  },
  // 3.1.13 (2026-11-14) — « Historique de création » (Pem: "a history for the creation where 'place' is just like 'history'").
  wn_creation_history_t: {
    fr: 'Fiche œuvre : le lieu de création devient un historique daté',
    en: 'Work card: the place made becomes a dated history',
  },
  wn_creation_history_d: {
    fr: '« Lieu de création » devient une liste datée (« 2021 · Commencée · Tooreeney », « 2026 · Terminée · Marseille Atelier ») : chaque ligne a une date, une étape, un lieu et une note, et « + Ligne » en ajoute une. Une session de terrain tenue à l’un de vos lieux propose sa ligne (« Ajouter »), l’Inventaire affiche le parcours, et « Modifier par lot » ajoute une ligne à chaque œuvre sans rien effacer.',
    en: '« Place made » becomes a dated list (« 2021 · Started · Tooreeney », « 2026 · Finished · Marseille Atelier »): each line has a date, a step, a place and a note, and « + Line » adds one. A field session held at one of your places offers its line (« Add »), the Inventory shows the route, and « Batch modify » adds a line to each work without erasing anything.',
  },
  // 3.1.12 (2026-11-14) — place suggested from the field session.
  wn_place_from_session_t: {
    fr: 'Fiche œuvre : le lieu de création suggéré par la session de terrain',
    en: 'Work card: place made suggested by the field session',
  },
  wn_place_from_session_d: {
    fr: 'Si l’œuvre a été photographiée en session avec sa position, la fiche cherche le lieu enregistré le plus proche (moins de 2 km) et le propose avec « Utiliser » ; s’il est déjà le bon, elle écrit « Confirmé par la session de terrain ». Rien n’est posé tout seul, et un lieu choisi à la main n’est jamais remplacé.',
    en: 'If the work was photographed in a session with its position, the card looks for the nearest saved place (under 2 km) and offers it with « Use it »; if it is already right, it says « Confirmed by the field session ». Nothing is set by itself, and a place picked by hand is never replaced.',
  },
  // 3.1.11 (2026-11-14) — voice notes: record first (Pem, after a morning in the field).
  wn_voice_record_first_t: {
    fr: 'Téléphone, note vocale : on enregistre d’abord',
    en: 'Phone, voice note: record first',
  },
  wn_voice_record_first_d: {
    fr: 'Ouvrir une note vocale lance l’enregistrement tout de suite (gros bouton rouge, minuteur, niveau du micro), et « Arrêter et enregistrer » l’envoie aussitôt avec sa réécoute ; titre, type, œuvre, texte et rappel s’ajoutent après, si besoin. Si l’envoi échoue, c’est écrit en rouge avec « Réessayer » ; si le micro est refusé, la fenêtre dit où l’autoriser.',
    en: 'Opening a voice note starts recording at once (big red button, timer, mic level), and « Stop and save » sends it straight away with a replay; title, kind, work, text and reminder are added after, if needed. If the upload fails it says so in red with « Retry »; if the mic is refused, the window says where to allow it.',
  },
  wn_place_from_period_t: {
    fr: 'Le lieu de création suit la période (l’atelier du moment)',
    en: 'The place made follows the period (the studio of the time)',
  },
  wn_place_from_period_d: {
    fr: 'Donnez un lieu à une période (Gérer périodes et sources → Lieu de la période) : ses œuvres sans lieu propre s’y rangent, en gris « d’après la période ». Choisir un autre lieu sur la fiche sort l’œuvre de la règle, « Revenir au lieu de la période » l’y remet, et l’Inventaire affiche le lieu avec un filtre Lieu ; « Trouver les coordonnées » place un lieu sur la carte.',
    en: 'Give a period a place (Manage periods and sources → Period’s place): its works without a place of their own sit there, greyed « from the period ». Picking another place on the card takes the work out of the rule, « Back to the period’s place » puts it back, and the Inventory shows the place with a Place filter; « Find coordinates » puts a place on the map.',
  },
  wn_place_add_from_card_t: {
    fr: 'Fiche œuvre : ajouter un lieu de création sans quitter la fiche',
    en: 'Work card: add a place made without leaving the card',
  },
  wn_place_add_from_card_d: {
    fr: 'Le choix « Lieu de création » était vide tant qu’aucun lieu n’était enregistré ; il propose maintenant « + Lieu » : nom, ville, pays et coordonnées si vous les avez. Le lieu est créé et posé sur l’œuvre en un geste.',
    en: 'The « Place made » choice was empty until a place had been saved; it now offers « + Place »: name, town, country and coordinates if you have them. The place is created and set on the work in one go.',
  },
  wn_export_panel_light_t: {
    fr: 'Export : tous les réglages sur un écran, et un noir & blanc clair',
    en: 'Export: every setting on one screen, and a light black & white',
  },
  wn_export_panel_light_d: {
    fr: 'Les réglages tiennent sur un écran sans défiler (Page, Champs, Image) ; la ligne « Cadre » donne la place de l’image sur la page en cm et, à côté, les pixels qui la remplissent : changer la résolution ne change jamais le cadre. Nouveau en Couleur : « N&B clair », un gris adouci qui met environ 35 % d’encre en moins sur les images.',
    en: 'The settings fit on one screen with no scrolling (Page, Fields, Image); the « Frame » line gives the image’s space on the page in cm and, beside it, the pixels that fill it: changing the resolution never changes the frame. New in Colour: « Light B&W », a softened grey that puts about 35 % less ink on the images.',
  },
  wn_export_image_quality_t: {
    fr: 'Export : écran ou impression, résolution, noir & blanc',
    en: 'Export: screen or print, resolution, black & white',
  },
  wn_export_image_quality_d: {
    fr: 'Dans Exporter, choisissez Écran (72 dpi, fichier léger) ou Impression (300 dpi), changez la résolution et passez en noir & blanc : 550 œuvres en fiches passent d’environ 326 Mo à 5 Mo pour l’écran. La taille estimée du fichier s’affiche au-dessus de l’aperçu, et en fiches la taille de l’image suit le nombre de fiches par page.',
    en: 'In Export, pick Screen (72 dpi, a light file) or Print (300 dpi), change the resolution and switch to black & white: 550 works as cards go from about 326 MB to 5 MB for screen. The estimated file size shows above the preview, and in Cards the image size follows the cards per page.',
  },
  wn_constellation_arrows_t: {
    fr: 'Constellation : les liens orientés ont une flèche',
    en: 'Constellation: directed links get an arrow',
  },
  wn_constellation_arrows_d: {
    fr: 'Pour « Peinte sur », « Dérivée de » et « Répond à », la carte dessine une petite flèche de l’œuvre d’origine vers la nouvelle. Série, diptyque, influence et proximité restent des traits simples.',
    en: 'For « Painted on », « Derived from » and « Answers », the map draws a small arrow from the original work to the new one. Series, diptych, influence and proximity stay plain lines.',
  },
  wn_export_preview_t: {
    fr: 'Export : on voit le fichier avant de l’exporter, et des étiquettes',
    en: 'Export: see the file before you export it, and labels',
  },
  wn_export_preview_d: {
    fr: 'L’export de la sélection s’ouvre en grand : le type en haut (Fiches, Grille, Liste rapide, Étiquettes, CSV / XLSX), les réglages à gauche et au centre le vrai fichier, refait à chaque changement. Nouveau : des planches d’étiquettes A4 (avec le numéro de la première étiquette libre pour une planche entamée) et un tableau CSV / XLSX des champs cochés ; dans la Vue d’ensemble, le signal Argent passe au ■ si le net de l’année est négatif.',
    en: 'The selection export opens large: the type on top (Cards, Grid, Quick list, Labels, CSV / XLSX), settings on the left and the real file in the middle, redone at every change. New: A4 label sheets (with the first free label number for a partly used sheet) and a CSV / XLSX table of the ticked fields; in Overview, the Money signal turns ■ when the year’s net is negative.',
  },
  // 3.1.7 (2026-11-14) — periods by date + place made (A3).
  wn_periods_dates_places_t: {
    fr: 'Périodes au jour près, et le lieu de création de chaque œuvre',
    en: 'Periods to the day, and where each work was made',
  },
  wn_periods_dates_places_d: {
    fr: 'Une période a maintenant une date de début et de fin (Galway finit le 12 juin 2024, Marseille commence le 13), et une œuvre datée tombe dans la bonne période ; avec l’année seule, la fiche signale quand elle couvre deux périodes. Nouveau : le lieu de création de chaque œuvre (fiche, modification en lot, Rapports, recherche), dont la liste se gère avec les périodes.',
    en: 'A period now has a start and end date (Galway ends on 12 June 2024, Marseille starts on the 13th), and a dated work lands in the right period; with a year alone, the card says when it spans two periods. New: the place each work was made (card, batch modify, Reports, search), whose list is managed with the periods.',
  },
  // 3.1.6 (2026-11-14) — AI descriptions rated for usefulness (A2); field place + weather automatic (A4).
  wn_field_context_auto_t: {
    fr: 'Téléphone, session de terrain : lieu et météo enregistrés seuls',
    en: 'Phone, field session: place and weather recorded on their own',
  },
  wn_field_context_auto_d: {
    fr: 'Ouvrir la session du jour enregistre seul le lieu et la météo (température, vent, humidité) ; le navigateur demande l’accès une fois. Jamais sur un jour passé ni par-dessus une mesure déjà faite, et refuser ne bloque rien : le bouton « Lieu et météo » relance la mesure à la main.',
    en: 'Opening today’s session records the place and the weather (temperature, wind, humidity) on its own; the browser asks for access once. Never on a past day or over a reading already taken, and refusing blocks nothing: the « Location & weather » button takes the reading by hand.',
  },
  wn_ai_description_rating_t: {
    fr: 'Fiche œuvre : noter l’utilité de la description faite par l’IA',
    en: 'Work card: rate how useful the AI’s description is',
  },
  wn_ai_description_rating_d: {
    fr: 'Dans la fiche d’une œuvre, la section repliée « Vu par l’IA » montre la description écrite par le modèle local ; notez son utilité de 0 (inutile) à 4 (très juste), la note garde qui et quand. Une description notée 0 sort de la recherche, et Rapports a un champ « Utilité de la description IA ».',
    en: 'In a work’s card, the folded « Seen by AI » section shows the description written by the local model; rate its usefulness from 0 (useless) to 4 (spot on), and the rating keeps who and when. A description rated 0 leaves search, and Reports has an « AI description usefulness » field.',
  },
  // 3.1.5 (2026-11-13) — Overview dashboard (B1) + batch modify (B2), rebuilt from the design pass.
  wn_overview_dashboard_t: {
    fr: 'Vue d’ensemble : l’atelier d’un coup d’œil',
    en: 'Overview: the studio at a glance',
  },
  wn_overview_dashboard_d: {
    fr: 'Tout tient sur un écran sans défiler : en haut une rangée de signaux (■ à corriger, ▲ à surveiller, ● OK, ○ info), dont un clic mène à l’onglet qui le corrige. Dessous, quatre colonnes : à traiter et santé du catalogue, échéances et rappels, argent et collection, tâches locales, idées, à revoir et dernières œuvres ; sur téléphone, les signaux en liste, le pire d’abord.',
    en: 'Everything fits one screen with no scrolling: on top a row of signals (■ wrong, ▲ attention, ● OK, ○ info), and a click goes to the tab that fixes it. Below, four columns: to do and catalogue health, deadlines and reminders, money and collection, local jobs, ideas, see again and latest works; on the phone, the signals as a list, worst first.',
  },
  // 3.1.5 (2026-11-13) — batch modify rebuilt from the design pass (B2).
  wn_batch_modify_mixer_t: {
    fr: 'Modification en lot : tous les champs d’un coup d’œil',
    en: 'Batch modify: every field at a glance',
  },
  wn_batch_modify_mixer_d: {
    fr: 'La fenêtre montre tous les champs sans défiler, en trois colonnes : un champ inchangé reste gris, un champ qui va changer passe en doré avec ✕ pour l’annuler. En bas, le nombre de champs qui vont changer ; pour les thèmes, n/N dit combien d’œuvres de la sélection l’ont déjà, et sur téléphone la barre « Appliquer » reste en bas.',
    en: 'The window shows every field without scrolling, in three columns: an unchanged field stays grey, a field that will change turns gold with ✕ to undo it. At the bottom, how many fields will change; for themes, n/N shows how many works in the selection already have it, and on the phone the « Apply » bar stays at the bottom.',
  },

  // 3.1.4 (2026-11-13) — inventory table tidy + overview thumbnails.
  wn_inventory_table_tidy_t: {
    fr: 'Inventaire : un tableau qui ne déborde plus',
    en: 'Inventory: a table that no longer overflows',
  },
  wn_inventory_table_tidy_d: {
    fr: 'Plus rien ne déborde ni ne se chevauche : les gros prix s’écrivent en court (180 M €) avec le montant exact au survol, titre et médium tiennent sur deux lignes, et l’état est une pastille de couleur. Quand la liste est étroite (fiche ouverte), dimensions + année et contact + emplacement partagent une colonne.',
    en: 'Nothing overflows or overlaps any more: big prices are written short (€180m) with the exact amount on hover, title and medium fit on two lines, and the status is a colour dot. When the list is narrow (card open), dimensions + year and contact + location share a column.',
  },

  // 3.0.3 (2026-11-12) — owner bug review + journal entries.
  wn_batch_modify_t: {
    fr: 'Modification en lot : notes ajoutées, période, plus compact',
    en: 'Batch modify: notes added, period, more compact',
  },
  wn_batch_modify_d: {
    fr: 'Une note écrite en lot s’ajoute sous les commentaires de chaque œuvre, sur une nouvelle ligne datée : plus rien n’est écrasé. Nouveau champ « Période » (automatique, aucune ou une période) pour toutes les œuvres choisies, et le panneau tient sur trois colonnes.',
    en: 'A note written in batch is added under each work’s comments, on a new dated line: nothing is overwritten any more. New « Period » field (automatic, none or a period) for all the selected works, and the panel fits on three columns.',
  },
  wn_inventory_loupe_t: {
    fr: 'Inventaire : agrandir une vignette',
    en: 'Inventory: enlarge a thumbnail',
  },
  wn_inventory_loupe_d: {
    fr: 'Sur ordinateur, laissez la souris sur une vignette : l’image s’affiche en grand, entière, sur le côté libre de l’écran. Sur téléphone, un appui long l’ouvre en plein écran et un toucher la ferme ; le double-clic qui élargissait le panneau est retiré.',
    en: 'On a computer, rest the mouse on a thumbnail: the picture shows large and whole on the free side of the screen. On a phone, a long press opens it full screen and a tap closes it; the double-click that widened the panel is gone.',
  },
  wn_see_again_link_type_t: {
    fr: '« À revoir » : choisir le type et le sens d’un lien',
    en: '« See again »: choose a link’s type and direction',
  },
  wn_see_again_link_type_d: {
    fr: 'Dans « À revoir aujourd’hui », « Lier » propose peinte sur, dérivée de, répond à, même série, diptyque, influence ou proche de, et ⇄ inverse le sens (#A → #B). Ce sont les mêmes liens que sur la fiche de l’œuvre et dans la Constellation.',
    en: 'In « See again today », « Link » offers painted on, derived from, answers, same series, diptych, influence or close to, and ⇄ swaps the direction (#A → #B). They are the same links as on the work card and in the Constellation.',
  },
  wn_journal_jump_t: {
    fr: 'Journal : aller directement à une date',
    en: 'Journal: go straight to a date',
  },
  wn_journal_jump_d: {
    fr: 'Au-dessus de la liste des jours, « Aller au » + une date ouvre ce jour, ou le jour le plus proche qui a quelque chose. Plus besoin de faire défiler.',
    en: 'Above the list of days, « Go to » + a date opens that day, or the nearest day that has something. No more long scrolling.',
  },
  wn_sign_out_t: {
    fr: 'Se déconnecter et changer son mot de passe',
    en: 'Sign out and change your password',
  },
  wn_sign_out_d: {
    fr: '« Se déconnecter » est en haut de l’Atelier (dans le menu sur téléphone) et en bas du Hub. Les comptes e-mail + mot de passe ont aussi « Changer le mot de passe » ; pas les comptes Google, dont Google garde le mot de passe.',
    en: '« Sign out » is at the top of the Atelier (in the menu on a phone) and at the bottom of the Hub. Email + password accounts also get « Change password »; Google accounts don’t, since Google holds the password.',
  },
  wn_see_again_t: {
    fr: '« À revoir aujourd’hui » : de quoi relire et relier',
    en: '« See again today »: something to reread and link',
  },
  wn_see_again_d: {
    fr: 'En haut du Journal du jour et dans la Vue d’ensemble : une entrée de la même semaine d’une autre année, une œuvre sans aucun lien, et deux œuvres proches pas encore liées. Vous pouvez « Lier », dire « Sans rapport » ou « Écrire à ce sujet » (le formulaire s’ouvre avec le #numéro) ; rien n’est écrit par une IA.',
    en: 'At the top of today’s Journal and in Overview: an entry from the same week in another year, a work with no link at all, and two close works not linked yet. You can « Link », say « Not related » or « Write about it » (the form opens with the #number); nothing is written by an AI.',
  },
  wn_contact_popup_t: {
    fr: 'Fiche œuvre : le contact s’ouvre par-dessus l’œuvre',
    en: 'Work card: the contact opens over the work',
  },
  wn_contact_popup_d: {
    fr: 'Dans la fiche d’une œuvre, ↗ à côté du propriétaire, du lieu ou de l’acheteur ouvre la fiche du contact par-dessus : on la modifie, on la ferme, et l’œuvre est toujours là. Plus d’aller-retour vers Contacts.',
    en: 'In a work’s card, ↗ next to the owner, location or buyer opens the contact’s card on top: edit it, close it, and the work is still there. No more round trip to Contacts.',
  },
  wn_work_preview_t: {
    fr: 'Un #numéro d’œuvre montre un aperçu au survol',
    en: 'A work #number shows a preview on hover',
  },
  wn_work_preview_d: {
    fr: 'Partout où un #numéro d’œuvre est un lien (Journal, entrées, Kaizen, capture, contacts), le survol à la souris ou un appui long sur téléphone ouvre une petite fiche : image, titre, année, technique, statut. Un clic ouvre toujours l’œuvre, et dans le texte d’une entrée #1234 devient un lien.',
    en: 'Wherever a work #number is a link (Journal, entries, Kaizen, capture, contacts), hovering with the mouse or a long press on a phone opens a small card: image, title, year, technique, status. A click still opens the work, and in an entry’s text #1234 becomes a link.',
  },
  wn_work_links_t: {
    fr: 'Fiche œuvre : relier une œuvre à d’autres',
    en: 'Work card: link a work to others',
  },
  wn_work_links_d: {
    fr: 'Dans « Liens avec d’autres œuvres », choisissez peinte sur, dérivée de, répond à, même série, diptyque, influence ou proche de, avec le numéro de l’autre œuvre. Ce sont les mêmes liens que dans la Constellation.',
    en: 'In « Links to other works », choose painted on, derived from, answers, same series, diptych, influence or close to, with the other work’s number. They are the same links as in the Constellation.',
  },
  wn_production_drag_t: {
    fr: 'Production : glisser une carte en arrière',
    en: 'Production: drag a card back',
  },
  wn_production_drag_d: {
    fr: 'Sur ordinateur, glissez une carte vers une autre colonne pour déplacer la tâche : vers « Cataloguer », l’œuvre revient en production (non cataloguée, statut « En production »). Avancer vers « Photographier » passe toujours par ✓.',
    en: 'On a computer, drag a card to another column to move the task: onto « Catalogue », the work goes back to production (not catalogued, status « In production »). Moving forward to « Photograph » still goes through ✓.',
  },
  wn_voice_transcripts_t: {
    fr: 'Notes vocales : le texte apparaît dans le Journal',
    en: 'Voice notes: the text appears in the Journal',
  },
  wn_voice_transcripts_d: {
    fr: 'Une note vocale enregistrée (🎤) est transcrite sur le PC de l’atelier et apparaît au jour de la note avec son audio, marquée « transcription · non vérifiée ». L’audio reste la référence, et le texte se retrouve avec ⌘K.',
    en: 'A recorded voice note (🎤) is transcribed on the studio PC and appears on the note’s day with its audio, marked « transcript · unverified ». The audio stays the reference, and the text is found with ⌘K.',
  },
  wn_search_wider_t: {
    fr: 'La recherche (⌘K) connaît mieux les œuvres',
    en: 'Search (⌘K) knows the works better',
  },
  wn_search_wider_d: {
    fr: 'Elle tient compte, pour chaque œuvre, du support, de l’année, des thèmes, de la période, de la source et des couleurs dominantes, et plus seulement du titre, des commentaires et de la technique. Une œuvre sans titre se retrouve (« pierre noire Marseille », « huile bleu »).',
    en: 'For each work it now uses the support, year, themes, period, source and main colours, not just the title, comments and technique. An untitled work can be found (« black chalk Marseille », « oil blue »).',
  },
  wn_contact_bounce_t: {
    fr: 'De l’œuvre au contact, et retour',
    en: 'From work to contact and back',
  },
  wn_contact_bounce_d: {
    fr: 'Dans la fiche d’une œuvre (Propriété), ↗ à côté du propriétaire, du lieu ou de l’acheteur ouvre la fiche du contact, et « ← Retour à l’œuvre #… » en haut rouvre l’œuvre. Dans Production, le crayon ✎ d’une carte ouvre maintenant l’œuvre sur place au lieu de la Vue d’ensemble.',
    en: 'In a work’s card (Ownership), ↗ next to the owner, location or buyer opens the contact’s card, and « ← Back to work #… » at the top reopens the work. In Production, a card’s ✎ pencil now opens the work in place instead of Overview.',
  },
  wn_journal_day_tidy_t: {
    fr: 'Journal : page du jour plus claire',
    en: 'Journal: a clearer day page',
  },
  wn_journal_day_tidy_d: {
    fr: 'Les sections repliées (Création, notes vocales, œuvres modifiées) ont une flèche ▸, et un jour vide affiche « Rien encore ». Dans la liste des jours, les admins voient « n à valider » : les suggestions du PC pour les entrées de l’Atlas sont sur le mercredi 10 juin 2026.',
    en: 'Folded sections (Création, voice notes, works changed) have a ▸ arrow, and an empty day reads « Nothing yet ». In the day list, admins see « n to review »: the PC’s suggestions for the Atlas entries are on Wednesday 10 June 2026.',
  },
  wn_journal_search_t: {
    fr: 'Le Journal dans la recherche et dans la Constellation',
    en: 'The Journal in search and in the Constellation',
  },
  wn_journal_search_d: {
    fr: 'La recherche (⌘K) trouve aussi les entrées du Journal et un clic ouvre le jour ; dans la Constellation, le panneau d’une œuvre liste ses entrées validées. Les suggestions du PC sont plus strictes (29 gardées sur 75, rien n’est effacé), et ouvrir la capture d’un jour sans rien ajouter ne laisse plus de jour vide.',
    en: 'Search (⌘K) also finds Journal entries and a click opens the day; in the Constellation, a work’s panel lists its confirmed entries. The PC’s suggestions are stricter (29 kept out of 75, nothing is erased), and opening capture on a day without adding anything no longer leaves an empty day.',
  },
  wn_phone_drawer_inventory_t: {
    fr: 'Téléphone, fiche et Inventaire : plus légers',
    en: 'Phone, card and Inventory: lighter',
  },
  wn_phone_drawer_inventory_d: {
    fr: 'Sur la fiche, seuls les thèmes choisis s’affichent (« Modifier les thèmes » ouvre la liste) et la barre du bas garde Enregistrer et 📷, le reste (Supprimer compris) étant sous « ⋯ ». Dans l’Inventaire, un seul bouton « Filtres & vues » au-dessus de la liste, et la grille remplace le tableau large.',
    en: 'On the card, only the chosen themes show (« Edit themes » opens the list) and the bottom bar keeps Save and 📷, the rest (Delete included) being under « ⋯ ». In the Inventory, one « Filters & views » button above the list, and the grid replaces the wide table.',
  },
  wn_capture_tidy_t: {
    fr: 'Capture photo : une page plus nette',
    en: 'Photo capture: a tidier page',
  },
  wn_capture_tidy_d: {
    fr: '« Appliquer sur l’œuvre » n’apparaît que s’il y a quelque chose à appliquer (il recouvrait le texte). « Prendre une photo » et « Bibliothèque » passent avant « Lieu & météo », désormais replié et coché une fois relevé.',
    en: '« Apply to work » only shows when there is something to apply (it covered the text). « Take photo » and « Library » come before « Location & weather », now folded and ticked once taken.',
  },
  wn_journal_main_tab_t: {
    fr: 'Téléphone : le Journal devient l’entrée du terrain',
    en: 'Phone: the Journal becomes the field entry point',
  },
  wn_journal_main_tab_d: {
    fr: 'Le Hub commence par « Journal », qui ouvre la page d’aujourd’hui avec quatre boutons : Écrire, Dicter, Note vocale et Capture (admins). Les photos d’œuvres se prennent dans « Œuvres du jour », replié tant qu’on ne l’ouvre pas ; Création, notes vocales et fiches modifiées sont repliées en bas, et les lignes « Session » et « Note » du Hub disparaissent.',
    en: 'The Hub starts with « Journal », which opens today’s page with four buttons: Write, Dictate, Voice note and Capture (admins). Work photos are taken in « Works of the day », folded until opened; Création, voice notes and changed cards are folded at the bottom, and the Hub’s « Session » and « Note » rows are gone.',
  },
  wn_journal_links_t: {
    fr: 'Journal : entrées plus lisibles, idées reliées, suggestions du PC',
    en: 'Journal: readable entries, linked ideas, PC suggestions',
  },
  wn_journal_links_d: {
    fr: 'Les entrées s’affichent avec titres, gras, listes et tableaux (le texte enregistré ne change pas), Atlas du 10 juin 2026 compris, et « Nouvelle entrée » peut relier un concept de Recherche. Le PC relit les entrées et suggère des œuvres ou concepts proches ; seul un admin les confirme ou les rejette, et rien n’est relié sans confirmation.',
    en: 'Entries show with headings, bold, lists and tables (the saved text does not change), the Atlas of 10 June 2026 included, and « New entry » can link a Research concept. The PC reads the entries and suggests nearby works or concepts; only an admin confirms or rejects them, and nothing is linked without confirmation.',
  },
  wn_new_work_field_mode_t: {
    fr: 'Téléphone, nouvelle œuvre : le terrain d’abord',
    en: 'Phone, new work: field first',
  },
  wn_new_work_field_mode_d: {
    fr: 'Le formulaire « Nouvelle œuvre » montre d’abord photo, commentaires, titre, technique, support et dimensions, comme la fiche. Thèmes, historique, production, propriété et prix sont sous « Tous les champs » et s’enregistrent comme avant.',
    en: 'The « New work » form shows photo, comments, title, technique, support and size first, like the card. Themes, history, production, ownership and price are under « All fields » and save as before.',
  },
  wn_drawer_field_mode_t: {
    fr: 'Téléphone, fiche d’œuvre : le terrain d’abord',
    en: 'Phone, work card: field first',
  },
  wn_drawer_field_mode_d: {
    fr: 'Une fiche s’ouvre sur l’essentiel (photo, titre, technique, support, dimensions, commentaires) avec Enregistrer et 📷 en bas. Statut, propriété, prix, constats, groupes et séances sont repliés sous « Tous les champs », et « Terrain seulement » les replie à nouveau.',
    en: 'A card opens on the essentials (photo, title, technique, support, size, comments) with Save and 📷 at the bottom. Status, ownership, price, condition reports, groups and sessions are folded under « All fields », and « Field fields only » folds them again.',
  },
  wn_journal_phone_t: {
    fr: 'Téléphone, Journal : la liste des jours, une journée, la dictée',
    en: 'Phone, Journal: the list of days, one day, dictation',
  },
  wn_journal_phone_d: {
    fr: 'Le Journal montre soit la liste des jours, soit une journée en plein écran (« ← Jours » pour revenir). Dans « Nouvelle entrée », « 🎙 Dicter » écrit ce que vous dites dans le texte ; relisez avant d’ajouter, car l’entrée est marquée « Dictée · Non vérifiée ».',
    en: 'The Journal shows either the list of days or one day full screen (« ← Days » to go back). In « New entry », « 🎙 Dictate » writes what you say into the text; read it before adding, because the entry is marked « Dictated · Unverified ».',
  },
  wn_journal_entries_t: {
    fr: 'Journal : toute la journée sur une page',
    en: 'Journal: the whole day on one page',
  },
  wn_journal_entries_d: {
    fr: 'Chaque journée rassemble ce qui a été noté ce jour-là : les « Entrées du jour » (étincelle, déclencheur, réflexion ou note ; « #2399 » relie l’œuvre), ce qui a été ajouté dans Kaizen → Création, les notes vocales, la séance photo et les fiches modifiées (admins). « Écrire aujourd’hui » ouvre la page du jour, curseur dans le texte ; une entrée ne se modifie ni ne s’efface, pour corriger on en ajoute une nouvelle.',
    en: 'Each day gathers what was logged that day: the « Entries of the day » (a spark, a trigger, a reflection or a note; « #2399 » links the work), what was added in Kaizen → Création, voice notes, the photo session and changed cards (admins). « Write today » opens today’s page with the cursor in the text; an entry is never edited or erased, to correct it you add a new one.',
  },
  wn_drawer_lists_t: {
    fr: 'Fiche œuvre : Technique, Support et Format toujours remplis',
    en: 'Work card: Technique, Support and Format always filled',
  },
  wn_drawer_lists_d: {
    fr: 'Une fiche ouverte juste après l’arrivée dans l’Atelier (ou par un lien) pouvait montrer des listes Technique / Support / Format vides, avec seulement « — ». Elles se remplissent maintenant dès qu’elles sont chargées, et aucune donnée n’avait été perdue.',
    en: 'A card opened right after reaching the Atelier (or from a link) could show empty Technique / Support / Format lists, with only « — ». They now fill as soon as they are loaded, and no data had been lost.',
  },
  wn_history_fields_t: {
    fr: 'Historique d’une œuvre : tous les changements apparaissent',
    en: 'A work’s history: every change shows',
  },
  wn_history_fields_d: {
    fr: 'La comparaison avant / après du journal de terrain et l’historique des versions d’une œuvre montrent maintenant aussi la technique, le support, le format, la TVA, la commission et l’anonymat, qui étaient oubliés.',
    en: 'The before / after view in the field journal and a work’s version history now also show technique, support, format, VAT, commission and anonymity, which had been left out.',
  },
  wn_production_cascade_t: {
    fr: 'Production : une œuvre n’est que dans une colonne à la fois',
    en: 'Production: a work sits in one column at a time',
  },
  wn_production_cascade_d: {
    fr: 'Une œuvre suit Cataloguer → Photographier → Disponible : tant qu’elle n’est pas cataloguée, elle reste dans la colonne Catalogue, même si « à photographier » est coché. Encadrer, monter, expédier… peuvent toujours se cumuler.',
    en: 'A work goes Catalogue → Photograph → Available: until it is catalogued it stays in the Catalogue column, even with « needs photo » ticked. Framing, mounting, shipping… can still stack.',
  },
  wn_vault_types_t: {
    fr: 'Coffre : un type montre tous ses fichiers',
    en: 'Vault: a type shows all its files',
  },
  wn_vault_types_d: {
    fr: 'Cliquer un type (Factures, Contrats…) liste ses fichiers de tous les dossiers, avec le dossier de chacun. Les compteurs ne comptent que les vrais fichiers, et les types personnalisés (CV, scan…) ont leur ligne.',
    en: 'Clicking a type (Invoices, Contracts…) lists its files from every folder, with each file’s folder. Counters count real files only, and custom types (CV, scan…) have their own row.',
  },
  wn_period_start_t: {
    fr: 'Une œuvre sans année trouve sa période par sa date de début',
    en: 'A work without a year finds its period from its start date',
  },
  wn_period_start_d: {
    fr: 'Une œuvre sans année prend sa période depuis sa date de début de production (par exemple une œuvre commencée en session de terrain le 9 novembre 2026 va dans Marseille).',
    en: 'A work without a year takes its period from its production start date (for example a work started in a field session on 9 November 2026 goes to Marseille).',
  },
  wn_single_address_t: {
    fr: 'L’adresse d’un dépositaire se relie toute seule',
    en: 'A custodian’s address links itself',
  },
  wn_single_address_d: {
    fr: 'Quand un dépositaire n’a qu’une adresse, ses œuvres la prennent automatiquement, même ajoutée après coup. « Adresse absente » dans la Vue d’ensemble ne compte plus ces œuvres à tort.',
    en: 'When a custodian has a single address, their works take it automatically, even if it is added later. « No address set » in Overview no longer counts these works by mistake.',
  },
  wn_fate_report_only_t: {
    fr: 'Détruite ou perdue : seulement par un constat',
    en: 'Destroyed or lost: only through a report',
  },
  wn_fate_report_only_d: {
    fr: 'Une œuvre ne devient Détruite ou Perdue que par un constat de destruction ou de perte, jamais par une modification directe : une seule façon d’enregistrer son destin.',
    en: 'A work becomes Destroyed or Lost only through a destruction or loss report, never through a direct edit: one single way to record its fate.',
  },

  // 3.0.1 (2026-11-03 pm) — plain language for the whole team.
  wn_custody_t: { fr: 'Propriétaire, dépositaire et adresse : chacun à sa place', en: 'Owner, custodian and address: each in its place' },
  wn_custody_d: {
    fr: 'Chaque œuvre dit maintenant à qui elle appartient, qui la garde et à quelle adresse. Chez Pem, l’adresse suit l’étape : Atelier pendant la production, Principal dès qu’elle est disponible. Une œuvre ne quitte l’atelier que par une commande (vente, dépôt, prêt — les expositions comprises) : la propriété passe à l’acheteur quand le paiement est réglé, la garde à la livraison. Pour un don, c’est vous qui décidez, et vous pouvez garder l’œuvre jusqu’à la remise. La liste montre « dépositaire · adresse ».',
    en: 'Each work now says who owns it, who holds it and at which address. At Pem, the address follows the stage: Atelier while in production, Principal once available. A work leaves the studio only through an order (sale, consignment, loan — exhibitions included): ownership moves to the buyer when payment is cleared, custody on delivery. For a gift you decide, and you can keep the work until it is handed over. The list shows "custodian · address".',
  },
  wn_safety_t: { fr: 'Vos données sont protégées', en: 'Your data is protected' },
  wn_safety_d: {
    fr: 'Chaque modification d’une œuvre garde l’ancienne version : un admin peut revenir en arrière. Les photos et fichiers supprimés restent 90 jours dans une corbeille avant de disparaître. Une copie complète de la base est faite chaque nuit. Les changements qu’un membre de l’équipe fait dans la fiche d’une œuvre existante attendent la validation d’un admin.',
    en: 'Every change to a work keeps the previous version: an admin can go back. Deleted photos and files stay 90 days in a bin before they disappear. A full copy of the database is made every night. Changes a team member makes in an existing work’s drawer wait for an admin to approve them.',
  },
  wn_lifetime_rules_t: { fr: 'Des garde-fous sur la vie d’une œuvre', en: 'Safeguards across a work’s life' },
  wn_lifetime_rules_d: {
    fr: 'Une œuvre vendue, donnée, archivée, détruite ou perdue ne peut plus être réservée, vendue ou mise en dépôt par erreur. Une vente demande un acquéreur, un dépôt ou un prêt un dépositaire — jamais Pem ; en dépôt, Pem reste propriétaire. Une vente annulée remet l’œuvre « Disponible » si elle était prête. Seul un admin peut supprimer définitivement une œuvre, mettre à la corbeille une œuvre vendue ou donnée, ou changer statut / prix sur plusieurs œuvres à la fois.',
    en: 'A sold, given, archived, destroyed or lost work can no longer be reserved, sold or consigned by mistake. A sale needs an acquirer, a consignment or loan a custodian — never Pem; on consignment, Pem stays the owner. A cancelled sale puts the work back to "Available" if it was ready. Only an admin can delete a work for good, move a sold or given work to the bin, or change status / price on several works at once.',
  },
  wn_destroyed_lost_t: { fr: 'Œuvre détruite ou perdue', en: 'Destroyed or lost work' },
  wn_destroyed_lost_d: {
    fr: 'Dans la fiche, un constat peut maintenant être une « Destruction » ou une « Perte », avec la date où c’est arrivé — même approximative : juste l’année, ou le mois. L’œuvre quitte alors le site public, les ventes et la production, et ses étapes sont verrouillées. Une œuvre perdue puis retrouvée reprend son statut d’avant avec « Retrouvée ». Une œuvre vendue ou donnée reste « Vendu » / « Don », avec la mention « détruite » ou « perdue ». Réservé aux admins.',
    en: 'In the work drawer, a condition report can now be a "Destruction" or a "Loss", with the date it happened — even roughly: just the year, or the month. The work then leaves the public site, sales and production, and its stages are locked. A lost work that turns up again gets its previous status back with "Found". A sold or given work stays "Sold" / "Gift", marked "destroyed" or "lost". Admins only.',
  },
  wn_live_list_t: { fr: 'La liste suit vos modifications', en: 'The list follows your changes' },
  wn_live_list_d: {
    fr: 'Après « Enregistrer » dans la fiche, la ligne de l’Inventaire se met à jour tout de suite — couleur du statut, lieu — sans recharger la page.',
    en: 'After "Save" in the work drawer, the Inventory row updates straight away — status colour, location — without reloading the page.',
  },
  wn_private_archive_gone_t: { fr: 'Statut « Archive privée » retiré', en: '"Private archive" status removed' },
  wn_private_archive_gone_d: {
    fr: 'Aucune œuvre ne l’utilisait : une œuvre chez un particulier est vendue ou donnée, et l’archive de Pem reste « Archive artiste ».',
    en: 'No work used it: a work held by a private person is sold or given, and Pem’s own archive stays "Artist archive".',
  },
  wn_drawer_clearer_t: { fr: 'Fiche plus lisible', en: 'Clearer work drawer' },
  wn_drawer_clearer_d: {
    fr: 'Une œuvre cataloguée mais pas encore prête (photo à faire) s’affiche en jaune. Le bouton « Enregistrer » reste visible quand on fait défiler, et l’image s’ouvre en grand dans un nouvel onglet.',
    en: 'A work that is catalogued but not ready yet (photo to take) shows in yellow. The "Save" button stays visible while you scroll, and the image opens full size in a new tab.',
  },
  wn_holder_address_t: { fr: 'L’adresse exacte du lieu', en: 'The exact address of the location' },
  wn_holder_address_d: {
    fr: 'Quand un contact a plusieurs adresses (par exemple Pem : Principal, Atelier, Rutali), la fiche dit à laquelle se trouve l’œuvre.',
    en: 'When a contact has several addresses (Pem, for example: Principal, Atelier, Rutali), the drawer says which one holds the work.',
  },
  wn_image_download_t: { fr: 'Télécharger les images', en: 'Download the images' },
  wn_image_download_d: {
    fr: 'Inventaire : un bouton télécharge en ZIP les images des œuvres affichées (ou sélectionnées), par lots de 100.',
    en: 'Inventory: one button downloads the images of the works shown (or selected) as a ZIP, 100 at a time.',
  },
  wn_overview_t: { fr: 'Vue d’ensemble sur un écran', en: 'Overview on one screen' },
  wn_overview_d: {
    fr: 'L’accueil de l’Atelier tient sur un écran d’ordinateur, avec les rappels à traiter et ce qui demande une action.',
    en: 'The Atelier home fits on one computer screen, with the reminders to deal with and what needs action.',
  },
  wn_planning_zoom_t: { fr: 'Suivi : se déplacer dans le temps', en: 'Pipeline: move through time' },
  wn_planning_zoom_d: {
    fr: 'Dans le planning du Suivi, on fait glisser et on zoome pour voir d’autres semaines ou mois ; aucun nom n’est coupé.',
    en: 'In the Pipeline timeline, drag and zoom to see other weeks or months; no name is cut off.',
  },
  wn_map_filters_t: { fr: 'Carte : filtres plus rapides', en: 'Map: quicker filters' },
  wn_map_filters_d: {
    fr: 'Boutons « Tous » et « Aucun » ; Alt-clic (ou appui long sur téléphone) sur un filtre pour ne garder que lui.',
    en: '"All" and "None" buttons; Alt-click (or long-press on a phone) a filter to keep only that one.',
  },
  wn_no_field_wipe_t: { fr: 'Enregistrer n’efface plus rien', en: 'Saving no longer erases anything' },
  wn_no_field_wipe_d: {
    fr: 'Avant, enregistrer une œuvre depuis certains formulaires pouvait vider des informations que ce formulaire n’affichait pas. C’est corrigé.',
    en: 'Before, saving a work from some forms could empty information that form did not show. That is fixed.',
  },

  wn_status_colours_t: { fr: 'Couleurs des statuts', en: 'Status colours' },
  wn_status_colours_d: {
    fr: 'Réservé, consigné, prêt : magenta. Vendu : turquoise. Don : noir & blanc.',
    en: 'Reserved, consigned, loan: magenta. Sold: turquoise. Gift: black & white.',
  },
  wn_rules_t: { fr: 'Règles automatiques sur les œuvres', en: 'Automatic rules on works' },
  wn_rules_d: {
    fr: 'Archive artiste = cataloguée. Sans lieu, une œuvre est à l’atelier. Profondeur 0,1 cm pour les œuvres à plat (pas encadrées, pas montées, pas de sculpture).',
    en: 'Artist archive = catalogued. With no location, a work is at the atelier. Depth 0.1 cm for flat works (not framed, not mounted, not a sculpture).',
  },
  wn_production_dates_t: { fr: 'Dates de production', en: 'Production dates' },
  wn_production_dates_d: {
    fr: 'Dans la fiche : début → fin et nombre de jours. La fin se remplit seule quand l’œuvre est cataloguée ou archivée.',
    en: 'In the work drawer: start → end and the number of days. The end fills itself in when the work is catalogued or archived.',
  },
  wn_period_source_t: { fr: 'Période & source', en: 'Period & source' },
  wn_period_source_d: {
    fr: 'Chaque œuvre a sa période (d’après l’année) et ses sources — Mémoire, Sur le motif, Photo, Lieu… — avec une ligne de précision. Filtres et colonne dans l’Inventaire.',
    en: 'Each work has its period (from its year) and its sources — Memory, From life, Photo, Place… — with a one-line detail. Filters and a column in Inventory.',
  },
  wn_bulk_source_t: { fr: 'Une source pour plusieurs œuvres', en: 'One source for several works' },
  wn_bulk_source_d: {
    fr: 'Inventaire : sélectionnez des œuvres, puis « Source… ».',
    en: 'Inventory: select works, then "Source…".',
  },
  wn_colours_t: { fr: 'Palette et filtre couleurs', en: 'Palette and colour filter' },
  wn_colours_d: {
    fr: 'Les couleurs de chaque photo par famille. Inventaire → Couleurs : avec / sans une couleur, puis « Affiner » pour les nuances claires ou foncées.',
    en: 'Each photo’s colours by family. Inventory → Colours: with / without a colour, then "Refine" for light or dark shades.',
  },
  wn_constats_t: { fr: 'Constats d’état', en: 'Condition reports' },
  wn_constats_d: {
    fr: 'Dans la fiche : un constat (date, état, actions) avec des problèmes et leurs photos.',
    en: 'In the work drawer: a report (date, condition, action) with issues and their photos.',
  },
  wn_reports_t: { fr: 'Rapports', en: 'Reports' },
  wn_reports_d: {
    fr: 'Choisir les champs, filtrer, trier, enregistrer un rapport, imprimer ou exporter. Bouton « Rapport » dans l’Inventaire, la Production, Kaizen, les Ventes et les Contacts.',
    en: 'Pick fields, filter, sort, save a report, print or export. "Report" button in Inventory, Production, Kaizen, Sales and Contacts.',
  },
  wn_kaizen_t: { fr: 'Kaizen', en: 'Kaizen' },
  wn_kaizen_d: {
    fr: 'Idées et améliorations : Création, et Opérations & Stratégie (Système, Business). Un badge compte ce que les autres ont ajouté. Captures d’écran possibles sur chaque entrée.',
    en: 'Ideas and improvements: Creation, and Operations & Strategy (System, Business). A badge counts what others added. Screenshots can go on each entry.',
  },
  wn_notes_t: { fr: 'Trier les notes vocales', en: 'Sorting voice notes' },
  wn_notes_d: {
    fr: 'Notes → Trier : rattacher une note à une recherche, une œuvre, un projet, ou en faire un rappel.',
    en: 'Notes → Sort: link a note to a research concept, a work, a project, or make it a reminder.',
  },
  wn_qr_t: { fr: 'Étiquette QR', en: 'QR label' },
  wn_qr_d: {
    fr: 'Le lien de l’étiquette ouvre bien l’œuvre, et « Imprimer » affiche l’étiquette.',
    en: 'The label’s link opens the work, and "Print" shows the label.',
  },
  wn_sidebar_t: { fr: 'Menu réorganisé', en: 'Reorganised menu' },
  wn_sidebar_d: {
    fr: 'Kaizen en tête ; Contacts et Carte dans Commercial ; le comptage des fournitures dans Studio → Fournitures.',
    en: 'Kaizen at the top; Contacts and Map under Commercial; supplies counting in Studio → Supplies.',
  },
  wn_fiscal_t: { fr: 'Revenus & dépenses par année', en: 'Income & expenses by year' },
  wn_fiscal_d: {
    fr: 'Chaque année, l’année en cours comparée à la même période l’an dernier, et un tableau croisé.',
    en: 'Every year, this year against the same dates last year, and a pivot table.',
  },
})
