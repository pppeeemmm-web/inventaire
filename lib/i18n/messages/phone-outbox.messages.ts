import { defineMessages } from '../message-core'

/** Phone outbox (docs/archive/design/2026-11-29/PhoneOutbox.md): the « hold until Wi-Fi » switch, the bar on /hub, written lines held. */
export const phoneOutboxMessages = defineMessages({
  ob_hold_label: { fr: 'Garder les envois jusqu’au Wi-Fi', en: 'Hold uploads until Wi-Fi' },
  ob_hold_hint: {
    fr: 'Sur données mobiles : notes, photos et lignes restent sur le téléphone jusqu’à « Envoyer ».',
    en: 'On mobile data: notes, photos and lines stay on the phone until « Send ».',
  },
  ob_bar_held: { fr: 'Envois gardés jusqu’au Wi-Fi', en: 'Uploads held until Wi-Fi' },
  ob_waiting: { fr: '{n} en attente', en: '{n} waiting' },
  ob_send: { fr: 'Envoyer', en: 'Send' },
  ob_held_toast: { fr: 'Gardé sur le téléphone — part à « Envoyer ».', en: 'Kept on the phone — goes with « Send ».' },
  ob_kind_entry: { fr: 'Ligne écrite', en: 'Written line' },
  ob_links_failed: { fr: 'Ligne envoyée ; ses liens # / @ n’ont pas été enregistrés : {why}', en: 'Line sent; its # / @ links were not saved: {why}' },
})
