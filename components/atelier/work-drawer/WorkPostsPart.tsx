'use client'

// Work card « Publications » (FreezeSteps step 9): one line per post of this work (« Publié sur Instagram — lien »),
// Make's and those recorded by hand, newest first; « + Publication » opens the shared form with this work ticked.
// Own read and own save (the door `record_post`), outside the drawer's dirty baseline.

import { useCallback, useEffect, useState } from 'react'
import { listWorkPosts, type WorkPost } from '@/app/atelier/works/post-actions'
import { RecordPostForm } from '@/components/atelier/posts/RecordPostForm'
import { useI18n } from '@/lib/i18n/context'
import { openReadOr } from '@/lib/atelier/open-reads'
import { drawerOpenKey } from '@/lib/atelier/open-read-keys'

function platformName(p: string): string {
  if (p === 'instagram') return 'Instagram'
  if (p === 'facebook') return 'Facebook'
  return p ? p[0].toUpperCase() + p.slice(1) : p
}

export function WorkPostsPart({ oeuvreId, titre, narrow }: { oeuvreId: number; titre: string | null; narrow: boolean }) {
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const [posts, setPosts] = useState<WorkPost[] | null>(null)
  /** A failed read is said, never shown as « no post » (principle 3). */
  const [readError, setReadError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  // On open: the card's one combined read (`drawerOpenKey.posts`); after a save: the action itself.
  const load = useCallback((fresh = false) => {
    let live = true
    const read = fresh ? listWorkPosts(oeuvreId) : openReadOr(drawerOpenKey.posts(oeuvreId), () => listWorkPosts(oeuvreId))
    void read.then((r) => {
      if (!live) return
      if ('ok' in r) {
        setPosts(r.posts)
        setReadError(null)
      } else {
        setPosts(null)
        setReadError(r.error)
      }
    })
    return () => {
      live = false
    }
  }, [oeuvreId])

  useEffect(() => {
    setPosts(null)
    setReadError(null)
    setAdding(false)
    return load()
  }, [load])

  return (
    <div data-testid="work-card-posts" style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      {readError ? (
        <span role="alert" data-testid="work-posts-read-error" style={{ fontSize: 12, color: 'var(--danger, #b42318)' }}>
          {readError === 'not_team' ? t('post_err_not_team') : t('post_err_read_fmt').replace('{msg}', readError)}
        </span>
      ) : null}
      {posts && posts.length === 0 && !adding ? (
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('post_none')}</span>
      ) : null}
      {(posts ?? []).map((p) => (
        <div key={p.id} data-testid="work-post-line" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 12, minHeight: narrow ? 44 : 24, minWidth: 0 }}>
          <span style={{ color: 'var(--tx3)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
            {new Date(p.broadcastAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
          <span>{t('post_line_fmt').replace('{platform}', platformName(p.platform))}</span>
          {p.url ? (
            <>
              <span aria-hidden>—</span>
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--ac)', minHeight: narrow ? 44 : undefined, display: 'inline-flex', alignItems: 'center' }}
              >
                {t('post_open')} ↗
              </a>
            </>
          ) : null}
          {p.source === 'manual' ? <span style={{ fontSize: 10, color: 'var(--tx3)' }}>· {t('post_by_hand')}</span> : null}
        </div>
      ))}
      {readError === 'not_team' ? null : adding ? (
        <RecordPostForm
          initialWorks={[{ id: oeuvreId, label: titre?.trim() || '' }]}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false)
            load(true)
          }}
        />
      ) : (
        <div>
          <button
            type="button"
            className="btn ghost sm"
            data-testid="work-card-post-add"
            title={t('post_add_tt')}
            onClick={() => setAdding(true)}
            style={{ minHeight: narrow ? 44 : 30 }}
          >
            {t('post_add')}
          </button>
        </div>
      )}
    </div>
  )
}
