'use client'

// « FR | EN » beside every « Dicter »: the language the browser listens in (lib/voice/dictation-lang.ts).
// One shared piece, one choice per device.

import { useI18n } from '@/lib/i18n/context'
import { useDictationLang, type DictationLang } from '@/lib/voice/dictation-lang'

export default function DictationLangToggle({ disabled = false }: { disabled?: boolean }) {
  const { t, lang: appLang } = useI18n()
  const [lang, setLang] = useDictationLang(appLang)
  const opt = (value: DictationLang) => {
    const on = lang === value
    return (
      <button
        type="button"
        aria-pressed={on}
        disabled={disabled}
        title={t(value === 'fr' ? 'dictation_lang_fr_title' : 'dictation_lang_en_title')}
        onClick={() => setLang(value)}
        style={{
          minWidth: 44,
          minHeight: 44,
          padding: '0 8px',
          border: 'none',
          background: on ? 'var(--tx)' : 'transparent',
          color: on ? 'var(--bg0)' : 'var(--tx2)',
          opacity: disabled ? 0.5 : 1,
          fontSize: 12,
          letterSpacing: '0.06em',
          cursor: disabled ? 'default' : 'pointer',
        }}
      >
        {t(value === 'fr' ? 'dictation_lang_fr' : 'dictation_lang_en')}
      </button>
    )
  }
  return (
    <span
      role="group"
      aria-label={t('dictation_lang_label')}
      data-testid="dictation-lang"
      style={{ display: 'inline-flex', border: '1px solid var(--bd)', flexShrink: 0 }}
    >
      {opt('fr')}
      {opt('en')}
    </span>
  )
}
