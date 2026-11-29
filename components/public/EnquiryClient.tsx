'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { sendEnquiry } from '@/app/enquiry/actions'
import { ENQUIRY_MAX } from '@/lib/enquiry-limits'
import { instagramProfile } from '@/lib/public-instagram'
import {
  ENQUIRY_CATEGORIES_SQL_LIVE,
  PROSPECT_REASONS,
  PROSPECT_REASON_KEYS,
  isProspectReason,
} from '@/lib/enquiry-categories'
import { trackPublicView } from '@/lib/track-public'
import type { PublicSiteTheme } from '@/lib/public-site-theme'
import { publicSiteBaseCss } from '@/lib/public-site-theme'
import { useMediaQuery } from '@/lib/useMediaQuery'
import {
  landingChromeTextShadowNow,
  type LandingChromeTextShadow,
  type LandingShadowTuning,
} from '@/lib/landing-text-shadow'
import type { CSSProperties } from 'react'

/** Contact details from the Site module (`general`) — read on the server (`app/enquiry/page.tsx`). */
export type PublicEnquiryContact = {
  email: string
  phone: string
  instagram: string
}

type EnquiryClientProps = {
  siteTheme: PublicSiteTheme
  shadowTuning: LandingShadowTuning
  contact: PublicEnquiryContact
}

export default function EnquiryClient({
  siteTheme,
  shadowTuning,
  contact,
}: EnquiryClientProps) {
  const { lang, setLang, t } = useI18n()
  const searchParams = useSearchParams()
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  // Why the last send did not go (the door's code): one line under the button, the form stays filled for a retry.
  const [sendError, setSendError] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [category, setCategory] = useState(() =>
    /^\d+$/.test(searchParams.get('oeuvre_id') ?? '') ? 'buy' : 'question',
  )
  const [chromeShadow, setChromeShadow] = useState<LandingChromeTextShadow>(() =>
    landingChromeTextShadowNow(new Date(), { tuning: shadowTuning }),
  )
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

  useEffect(() => {
    trackPublicView('/enquiry')
  }, [])

  useEffect(() => {
    const apply = () => {
      setChromeShadow(
        landingChromeTextShadowNow(new Date(), {
          compact: window.matchMedia('(max-width: 767px)').matches,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          tuning: shadowTuning,
        }),
      )
    }
    apply()
    const onVisible = () => {
      if (document.visibilityState === 'visible') apply()
    }
    document.addEventListener('visibilitychange', onVisible)
    const mqNarrow = window.matchMedia('(max-width: 767px)')
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    mqNarrow.addEventListener('change', apply)
    mqMotion.addEventListener('change', apply)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      mqNarrow.removeEventListener('change', apply)
      mqMotion.removeEventListener('change', apply)
    }
  }, [shadowTuning.topTintHex, shadowTuning.bottomTintHex, shadowTuning.heroBevelPx])

  const contactEmail = contact.email.trim()
  const contactPhone = contact.phone.trim()
  const instagram = instagramProfile(contact.instagram)

  const oeuvreParam = searchParams.get('oeuvre_id')
  // R7: an enquiry about an order (`/enquiry?order=<work_order id>`); was `sale_order_id`.
  const orderParam = searchParams.get('order')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name || !form.email || !form.message) return
    setLoading(true)
    setSendError(null)
    // Buy / commission / show / press: real categories once supabase/sql/enquiry_categories.sql runs;
    // before that, `general` + « Motif : … » first line (lib/enquiry-categories.ts).
    const asGeneral = isProspectReason(category) && !ENQUIRY_CATEGORIES_SQL_LIVE
    const message = asGeneral
      ? `${t('enquiry_reason_message_prefix').replace('{reason}', t(PROSPECT_REASON_KEYS[category]))}\n\n${form.message}`
      : form.message
    // The door checks lengths, the email, the category and both ids (app/enquiry/actions.ts).
    let ok = false
    let code = 'failed'
    try {
      const res = await sendEnquiry({
        name: form.name,
        email: form.email,
        message,
        category: asGeneral ? 'general' : category,
        oeuvreId: oeuvreParam,
        orderId: orderParam,
      })
      ok = 'ok' in res
      if ('error' in res) code = res.error
    // eslint-disable-next-line pem-i18n/no-silent-catch -- public page: no Atelier toast; the door logs its own refusals, the form stays open for a retry
    } catch (e) {
      console.error('[enquiry] not sent', e)
    }
    setLoading(false)
    if (ok) setSent(true)
    else setSendError(code === 'email' || code === 'too_long' || code === 'empty' ? code : 'failed')
  }

  return (
    <>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { width: 100%; height: 100%; overflow: hidden; }
        ${publicSiteBaseCss(siteTheme)}
        .stage {
          position: fixed; top: 0; left: 0; right: 0; bottom: 0;
          display: flex; flex-direction: column;
          padding: 0;
          padding-top: env(safe-area-inset-top, 0px);
          padding-bottom: env(safe-area-inset-bottom, 0px);
          padding-left: env(safe-area-inset-left, 0px);
          padding-right: env(safe-area-inset-right, 0px);
        }
        .stage-scroll {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          overflow-x: hidden;
          -webkit-overflow-scrolling: touch;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: flex-start;
          padding: clamp(72px, 14vw, 104px) clamp(16px, 5vw, 40px) clamp(32px, 8vh, 64px);
        }
        .enquiry-chrome-shadow {
          text-shadow: var(--landing-chrome-text-shadow);
        }
        .enquiry-body-shadow {
          text-shadow: var(--landing-chrome-text-shadow-soft);
        }
        .wordmark {
          position: absolute; top: clamp(16px, 3.5vw, 28px); left: clamp(16px, 4vw, 32px);
          font-size: clamp(8px, 1.2vw, 9px); letter-spacing: 3px; text-transform: uppercase;
          color: ${siteTheme.chromeText}; text-decoration: none;
          padding-inline-start: var(--landing-shadow-pad-inline-start, 0px);
        }
        .lang-btn {
          position: absolute; top: clamp(14px, 3vw, 24px); right: clamp(16px, 4vw, 32px);
          font-size: clamp(8px, 1.2vw, 9px); letter-spacing: 2px; text-transform: uppercase;
          color: ${siteTheme.chromeText}; background: rgba(255,255,255,0.35); border: 1px solid ${siteTheme.chromeBorder};
          padding: 4px 10px; cursor: pointer; transition: all .15s;
          font-family: inherit;
          min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center;
          padding-inline-end: var(--landing-shadow-pad-inline-end, 0px);
        }
        .lang-btn:hover { color: ${siteTheme.chromeTextHover}; border-color: ${siteTheme.chromeTextHover}; }
        .form-container { width: 100%; max-width: 440px; animation: fadeIn 0.8s ease-out; }
        .enquiry-category-select {
          width: 100%;
          background: none;
          border: 1px solid #dedad4;
          padding: 12px 8px;
          font-family: inherit;
          font-size: 13px;
          color: #6b6760;
          border-radius: 4px;
          min-height: 44px;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .label {
          font-size: 9px; letter-spacing: 3px; text-transform: uppercase;
          color: #b0aca6; margin-bottom: 32px; display: block;
        }
        .contact-info { margin-bottom: 40px; font-size: 11px; color: #9a9690; line-height: 2; }
        .contact-info a { color: inherit; text-decoration: none; border-bottom: 1px solid #dedad4; }
        input, textarea {
          width: 100%; background: none; border: none;
          border-bottom: 1px solid #dedad4;
          padding: 12px 0; margin-bottom: 24px;
          font-family: inherit; font-size: 13px; color: #6b6760;
          outline: none; transition: border-color 0.3s;
        }
        input:focus, textarea:focus { border-bottom-color: #9a9690; }
        textarea { resize: none; min-height: 120px; }
        .btn-submit {
          background: none; border: 1px solid #b0aca6; color: #b0aca6;
          padding: 14px 32px; font-size: 9px; letter-spacing: 2px;
          text-transform: uppercase; cursor: pointer; transition: all 0.25s;
          margin-top: 12px; font-family: inherit; min-height: 44px;
        }
        .btn-submit:hover { background: #5a5650; border-color: #5a5650; color: #edeae4; }
        .btn-submit:disabled { opacity: 0.5; cursor: default; }
        .success-msg { font-style: italic; font-size: 14px; color: #9a9690; line-height: 1.8; }
        .back-link {
          margin-top: 28px;
          align-self: flex-start;
          font-size: 9px; letter-spacing: 2px; text-transform: uppercase;
          color: #b0aca6; text-decoration: none;
          min-height: 44px; display: inline-flex; align-items: center;
        }
        .back-link:hover { color: #6b6760; }
      `}</style>

      <div
        className="stage"
        style={{
          '--landing-chrome-text-shadow': chromeShadow.chrome,
          '--landing-chrome-text-shadow-soft': chromeShadow.chromeSoft,
          '--landing-shadow-pad-inline-start': `${chromeShadow.padInlineStart}px`,
          '--landing-shadow-pad-inline-end': `${chromeShadow.padInlineEnd}px`,
        } as CSSProperties}
      >
        <Link href="/" className="wordmark enquiry-chrome-shadow">the pem workshop</Link>
        <button
          className="lang-btn enquiry-body-shadow"
          onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
          aria-label={t('pub_aria_switch_language')}
        >
          {t(lang === 'fr' ? 'pub_lang_target_en' : 'pub_lang_target_fr')}
        </button>

        <div className="stage-scroll pem-grain" data-testid="enquiry-scroll">
          <div className="form-container">
            <span className="label enquiry-chrome-shadow">{t('pub_enquiry')}</span>

            {(contactEmail || contactPhone || instagram) && (
              <div className="contact-info enquiry-body-shadow">
                {contactEmail && (
                  <div>
                    {t('enquiry_kicker_email')} &nbsp; <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
                  </div>
                )}
                {contactPhone && (
                  <div>
                    {t('enquiry_kicker_phone')} &nbsp; {contactPhone}
                  </div>
                )}
                {instagram && (
                  <div>
                    {t('enquiry_kicker_instagram')} &nbsp;{' '}
                    <a href={instagram.url} target="_blank" rel="noopener noreferrer">{instagram.handle}</a>
                  </div>
                )}
              </div>
            )}

            {(oeuvreParam || orderParam) && (
              <div className="contact-info enquiry-body-shadow" style={{ marginBottom: 16 }}>
                {t('enquiry_optional_ids_hint')}
                {oeuvreParam && <div>{t('enquiry_ref_work_fmt').replace('{n}', oeuvreParam)}</div>}
                {orderParam && (
                  <div>
                    {t('enquiry_ref_order_prefix')} {orderParam}
                  </div>
                )}
              </div>
            )}

            {sent ? (
              <div className="success-msg enquiry-body-shadow">{t('pub_thank_you')}</div>
            ) : (
              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: 20 }}>
                  <label className="label enquiry-body-shadow" style={{ display: 'block', marginBottom: 8 }}>{t('enquiry_category_label')}</label>
                  <select
                    className="enquiry-category-select enquiry-body-shadow"
                    data-testid="enquiry-category-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {PROSPECT_REASONS.map((r) => (
                      <option key={r} value={r}>{t(PROSPECT_REASON_KEYS[r])}</option>
                    ))}
                    <option value="question">{t('enquiry_category_question')}</option>
                    {orderParam && (
                      <>
                        <option value="shipping">{t('enquiry_category_shipping')}</option>
                        <option value="complaint">{t('enquiry_category_complaint')}</option>
                      </>
                    )}
                    <option value="other">{t('enquiry_category_other')}</option>
                  </select>
                </div>
                <input
                  placeholder={t('pub_name').toUpperCase()}
                  value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                  required maxLength={ENQUIRY_MAX.name}
                />
                <input
                  type="email" placeholder={t('pub_email').toUpperCase()}
                  value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}
                  required maxLength={ENQUIRY_MAX.email}
                />
                <textarea
                  placeholder={t('pub_message').toUpperCase()}
                  value={form.message} onChange={e => setForm({ ...form, message: e.target.value })}
                  required maxLength={ENQUIRY_MAX.message}
                />
                <button type="submit" className="btn-submit" disabled={loading}>
                  {loading ? t('pub_sending').toUpperCase() : t('pub_send').toUpperCase()}
                </button>
                {sendError ? (
                  <p role="alert" data-testid="enquiry-send-error" style={{ marginTop: 12, fontSize: 13, color: '#b4532a' }}>
                    {t(`pub_enquiry_err_${sendError}` as 'pub_enquiry_err_failed')}
                  </p>
                ) : null}
              </form>
            )}
          </div>

          <Link href="/" className="back-link enquiry-body-shadow">{t('pub_back')}</Link>
        </div>
      </div>
    </>
  )
}
