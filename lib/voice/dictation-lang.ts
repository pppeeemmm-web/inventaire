'use client'

// The language the browser listens in when dictating (Kaizen #44, Pem 2026-11-30): it followed the app's language,
// so English spoken with the app in French came out as French words. One choice per device, shared by every
// « Dicter » (review sheet, Journal, voice sheet, moments, equipment); until it is set, the app's language.

import { useCallback, useSyncExternalStore } from 'react'

export type DictationLang = 'fr' | 'en'

const KEY = 'pem.dictation.lang'
const listeners = new Set<() => void>()

function read(): DictationLang | null {
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'fr' || v === 'en' ? v : null
    // eslint-disable-next-line pem-i18n/no-silent-catch -- private window / blocked storage: fall back to the app's language
  } catch {
    return null
  }
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) cb() }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(cb)
    window.removeEventListener('storage', onStorage)
  }
}

/** BCP-47 tag for the Web Speech API. */
export function speechTagOf(lang: DictationLang): string {
  return lang === 'fr' ? 'fr-FR' : 'en-GB'
}

/** The device's dictation language (the app's language until chosen) and its setter. */
export function useDictationLang(appLang: string): [DictationLang, (next: DictationLang) => void] {
  const stored = useSyncExternalStore(subscribe, read, () => null)
  const lang: DictationLang = stored ?? (appLang === 'fr' ? 'fr' : 'en')
  const set = useCallback((next: DictationLang) => {
    try {
      window.localStorage.setItem(KEY, next)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- not kept on this device; the choice still applies until reload
    } catch {}
    listeners.forEach((l) => l())
  }, [])
  return [lang, set]
}
