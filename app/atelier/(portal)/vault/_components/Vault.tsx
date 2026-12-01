'use client'

// Vault — document vault with upload, preview, search/filter, and COA generation.
// Fetches documents client-side (dynamic content, team-auth required).

import React, { useState, useEffect, useRef, useTransition, useCallback, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { VaultPhoneList } from './VaultPhoneList'
import { LockedMediaList } from '@/components/shared/LockedMediaList'
import { fetchLockedMedia, type LockedMedia } from '@/lib/locked-media'
import { uploadErrorKey } from '@/lib/vault/upload-errors'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import { createClient } from '@/lib/supabase/client'
import {
  uploadDocument, updateDocument, deleteDocument, getSignedUrl, getDocumentTextPreview, generateCOA, scanPdf,
  renameFolder, moveDocuments, moveFolder, deleteFolder, createFolder, renameDocument,
  reconcileVaultFolders,
  type VaultDoc,
} from '@/app/atelier/(portal)/vault/actions'
import { stringifyError } from '@/lib/error'
import type { Oeuvre } from '@/lib/types/database'
import { WorkChip } from '@/components/atelier/WorkChip'
import { AttachToProcess } from '@/components/atelier/AttachToProcess'
import { useScanOpener } from '@/components/journal/ScanPages'
import { isPageScanKey } from '@/lib/vault/scan-pages'
import { WorkThumbLabel } from '@/components/atelier/WorkThumbLabel'
import { DatedFormField } from '@/components/shared/DatedInput'
import { asPrecision, formatAnnee, formatDated } from '@/lib/dated'
import { isReadingKind } from '@/lib/library/books'
import type { DictKey } from '@/lib/i18n/dictionary'

// ── Constants ─────────────────────────────────────────────────────────────

const DOC_KINDS: { value: string; label: string }[] = [
  { value: 'coa',       label: 'Certificats' },
  { value: 'contrat',   label: 'Contrats' },
  { value: 'facture',   label: 'Factures' },
  { value: 'pret',      label: 'Prêts / expo' },
  { value: 'police',    label: 'Polices' },
  { value: 'brouillon', label: 'Brouillons' },
  { value: 'ecriture',  label: 'Écrits' },
  { value: 'bible',     label: 'Studio Bible' },
  { value: 'autre',     label: 'Autres' },
]
/** Types offered when filing a document: « Studio Bible » retired with the Aide (batch 6, 2026-11-18) — its label
 *  stays above only for the old rows still filed under it. */
const PICKABLE_KINDS = DOC_KINDS.filter((k) => k.value !== 'bible')

// ── Props ─────────────────────────────────────────────────────────────────

interface Props {
  oeuvres: Oeuvre[]
  tM:      Record<number, string>
}

// ── Component ─────────────────────────────────────────────────────────────

export function Vault({ oeuvres, tM }: Props) {
  const { t, lang } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const [docs,     setDocs]     = useState<VaultDoc[]>([])
  // Kaizen #43 slice 2: papers their author locked — « 🔒 Privé · <name> » in their folder, nothing to open.
  const [lockedDocs, setLockedDocs] = useState<LockedMedia[]>([])
  const [loading,  setLoading]  = useState(true)
  const [kindFilter, setKindFilter] = useState<string | null>(null)
  const [search,   setSearch]   = useState('')
  const [sortKey,  setSortKey]  = useState<string>('date')
  const [sortDir,  setSortDir]  = useState<'asc' | 'desc'>('desc')
  const [selected, setSelectedRaw] = useState<VaultDoc | null>(null)
  // A page-scan (ScanAvif.scope.md) opens its pages; « Télécharger » gives its PDF, made once on request.
  const scanOpener = useScanOpener()
  // A book is a Vault paper with a reading status: it opens its book page, never the Vault's rail (the Vault edits no book).
  const router = useRouter()
  const setSelected = useCallback((d: VaultDoc | null) => {
    if (d && (d as { reading_status?: string | null }).reading_status) {
      router.push(`/atelier/library?book=${d.id}`)
      return
    }
    setSelectedRaw(d)
  }, [router])
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [showUpload, setShowUpload] = useState(false)
  const [showEdit,   setShowEdit]   = useState(false)
  const [editingDoc, setEditingDoc] = useState<VaultDoc | null>(null)
  const [showCoa,    setShowCoa]    = useState(false)
  const [delPending, startDel]      = useTransition()
  const [view,        setView]        = useState<'list' | 'grid'>('list')
  const [currentPath, setCurrentPath] = useState<string[]>([]) // Navigation path: ['Parent', 'Child']
  const [draggedDoc,  setDraggedDoc]  = useState<VaultDoc | null>(null)
  const [draggedFolderPath, setDraggedFolderPath] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([]) // Bulk selection
  /** concept.id → titre, for documents attached to a concept. */
  const [conceptTitles, setConceptTitles] = useState<Map<string, string>>(() => new Map())
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<{
    path: string
    label: string
    count: number
  } | null>(null)

  const kindColor = (k: string) => {
    switch (k) {
      case 'coa':       return { bg: 'rgba(200, 168, 110, 0.15)', tx: 'var(--ac)' }
      case 'facture':   return { bg: 'rgba(114, 184, 114, 0.15)', tx: '#72b872' }
      case 'contrat':   return { bg: 'rgba(100, 180, 200, 0.15)', tx: '#64b4c8' }
      case 'police':    return { bg: 'rgba(200, 100, 100, 0.15)', tx: '#c86464' }
      case 'brouillon': return { bg: 'rgba(200, 160, 100, 0.15)', tx: '#c8a064' }
      case 'bible':     return { bg: 'rgba(192, 96, 96, 0.15)',  tx: '#c06060' }
      default:          return { bg: 'var(--bg2)', tx: 'var(--tx3)' }
    }
  }

  // ── Fetch documents ──────────────────────────────────────────────
  const fetchDocs = useCallback(async () => {
    setLoading(true)
    const sb = createClient()
    const [{ data }, { data: concepts }, locked] = await Promise.all([
      sb.from('document').select('*').order('created_at', { ascending: false }),
      sb.from('concept').select('id, titre'),
      fetchLockedMedia(sb, { kinds: ['document'] }),
    ])
    setDocs((data as VaultDoc[]) ?? [])
    setLockedDocs(locked)
    setConceptTitles(new Map((concepts ?? []).map((c: { id: string; titre: string }) => [c.id, c.titre])))
    setLoading(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const res = await reconcileVaultFolders()
      if ('error' in res && !cancelled) {
        console.warn('[vault] reconcile folders:', res.error)
      }
      if (!cancelled) await fetchDocs()
    })()
    return () => { cancelled = true }
  }, [fetchDocs])

  const handleMoveFolder = useCallback((sourcePath: string, targetParentPath: string | null) => {
    startDel(async () => {
      const res = await moveFolder(sourcePath, targetParentPath)
      if ('ok' in res) {
        await fetchDocs()
        const name = sourcePath.split('/').pop()!
        const newPath = targetParentPath ? `${targetParentPath}/${name}` : name
        if (currentPath.join('/').startsWith(sourcePath)) {
          setCurrentPath(newPath.split('/'))
        }
      } else {
        alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
      }
    })
  }, [currentPath, fetchDocs, t])

  const countFolderSubtree = useCallback((folderPath: string) => {
    return docs.filter(d => {
      const f = d.folder ?? ''
      return f === folderPath || f.startsWith(`${folderPath}/`)
    }).length
  }, [docs])

  const requestDeleteFolder = useCallback((folderPath: string) => {
    const label = folderPath.split('/').pop() ?? folderPath
    setDeleteFolderTarget({
      path: folderPath,
      label,
      count: countFolderSubtree(folderPath),
    })
  }, [countFolderSubtree])

  const confirmDeleteFolder = useCallback(() => {
    if (!deleteFolderTarget) return
    const folderPath = deleteFolderTarget.path
    startDel(async () => {
      const res = await deleteFolder(folderPath)
      if ('ok' in res) {
        if (currentPath.join('/').startsWith(folderPath)) setCurrentPath([])
        setDeleteFolderTarget(null)
        await fetchDocs()
      } else {
        alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
      }
    })
  }, [currentPath, deleteFolderTarget, fetchDocs, t])

  const currentFolderStr = currentPath.length > 0 ? currentPath.join('/') : null

  // Recursive folder tree builder
  const folderTree = useMemo(() => {
    const tree: any = { children: {} }
    docs.forEach(d => {
      if (!d.folder) return
      const parts = d.folder.split('/')
      let curr = tree
      parts.forEach(p => {
        if (!curr.children[p]) curr.children[p] = { name: p, children: {} }
        curr = curr.children[p]
      })
    })
    return tree
  }, [docs])

  // `.keep` rows only mark empty folders: never counted as files.
  const realDocs = useMemo(() => docs.filter((d) => d.name !== '.keep'), [docs])

  // Built-in types first, then custom types typed on import/edit (e.g. "CV"), so every file
  // has a type row. `system` is the folder-marker kind.
  const kindRows = useMemo(() => {
    const builtIn = new Set(DOC_KINDS.map((k) => k.value))
    const custom = Array.from(new Set(realDocs.map((d) => d.kind).filter((k): k is string => !!k && !builtIn.has(k) && k !== 'system')))
      .sort((a, b) => a.localeCompare(b, 'fr'))
      .map((k) => ({ value: k, label: kindLabel(k, t) }))
    return [...DOC_KINDS, ...custom]
  }, [realDocs, t])

  // Derived folders and documents for the current view
  const { visibleFolders, visibleDocs } = useMemo(() => {
    // A type is a filter across the whole vault: its count and its list cover every folder.
    if (kindFilter) {
      const q = search.toLowerCase()
      return {
        visibleFolders: [] as string[],
        visibleDocs: realDocs.filter((d) => d.kind === kindFilter && (!search || d.name.toLowerCase().includes(q))),
      }
    }
    const folderSet = new Set<string>()
    const docsInDir: VaultDoc[] = []

    docs.forEach(d => {
      if (d.name === '.keep') return // Hide system folder markers from list
      
      const folderPath = d.folder || ''
      const searchMatch = !search || d.name.toLowerCase().includes(search.toLowerCase())
      const kindMatch = !kindFilter || d.kind === kindFilter

      if (currentFolderStr) {
        if (folderPath === currentFolderStr) {
          if (searchMatch && kindMatch) docsInDir.push(d)
        } else if (folderPath.startsWith(currentFolderStr + '/')) {
          const relative = folderPath.slice(currentFolderStr.length + 1)
          const firstPart = relative.split('/')[0]
          folderSet.add(firstPart)
        }
      } else {
        if (!folderPath) {
          if (searchMatch && kindMatch) docsInDir.push(d)
        } else {
          const firstPart = folderPath.split('/')[0]
          folderSet.add(firstPart)
        }
      }
    })

    // Also include empty folders created by the user (which have .keep files)
    docs.filter(d => d.name === '.keep' && d.folder).forEach(d => {
      const folderPath = d.folder!
      if (currentFolderStr) {
        if (folderPath.startsWith(currentFolderStr + '/')) {
          const relative = folderPath.slice(currentFolderStr.length + 1)
          folderSet.add(relative.split('/')[0])
        }
      } else {
        folderSet.add(folderPath.split('/')[0])
      }
    })

    // A folder holding only locked papers is still a folder (« locked, not gone »).
    lockedDocs.forEach((m) => {
      const folderPath = m.folder || ''
      if (!folderPath) return
      if (currentFolderStr) {
        if (folderPath.startsWith(currentFolderStr + '/')) folderSet.add(folderPath.slice(currentFolderStr.length + 1).split('/')[0])
      } else folderSet.add(folderPath.split('/')[0])
    })

    return { 
      visibleFolders: Array.from(folderSet).sort(), 
      visibleDocs: docsInDir 
    }
  }, [docs, realDocs, currentFolderStr, search, kindFilter, lockedDocs])
  // The locked papers of this folder; a search or a type reads what can be read, so they step aside there.
  const lockedHere = useMemo(
    () => (search || kindFilter ? [] : lockedDocs.filter((m) => (m.folder || '') === currentFolderStr)),
    [lockedDocs, currentFolderStr, search, kindFilter],
  )

  const handleDownload = async (doc: VaultDoc) => {
    if (!doc.storage_path) return
    const pageScan = isPageScanKey(doc.storage_path)
    const res = pageScan ? await scanPdf(doc.id) : await getSignedUrl(doc.storage_path)
    if ('url' in res) {
      const a = document.createElement('a')
      a.href = res.url
      a.download = pageScan ? `${doc.name}.pdf` : doc.name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } else {
      alert(t('vault_download_err_fmt').replace('{msg}', stringifyError(res.error)))
    }
  }
  
  const handleRenameFile = async (doc: VaultDoc) => {
    const newName = prompt(t('renameFile') || 'Renommer le fichier :', doc.name)
    if (newName && newName !== doc.name) {
      startDel(async () => {
        const res = await renameDocument(doc.id, newName)
        if ('ok' in res) {
          setDocs(prev => prev.map(d => d.id === doc.id ? { ...d, name: newName } : d))
          if (selected?.id === doc.id) setSelected({ ...selected, name: newName })
        } else alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
      })
    }
  }

  // ── Preview signed URL ───────────────────────────────────────────
  useEffect(() => {
    if (!selected?.storage_path) { setPreviewUrl(null); return }
    setPreviewUrl(null)
    getSignedUrl(selected.storage_path).then((r) => {
      if ('url' in r) setPreviewUrl(r.url)
    }).catch(err => {
      console.error("Vault Preview Error:", err)
    })
  }, [selected])

  // Text files (.txt, .md, .csv): read on the server and shown as text (TODO B10).
  const [previewText, setPreviewText] = useState<{ text: string; truncated: boolean } | null>(null)
  const [previewTextFailed, setPreviewTextFailed] = useState(false)
  useEffect(() => {
    setPreviewText(null)
    setPreviewTextFailed(false)
    if (!selected?.storage_path || !isText(selected.mime_type, selected.name)) return
    let alive = true
    void getDocumentTextPreview(selected.storage_path).then((r) => {
      if (!alive) return
      if ('text' in r) setPreviewText(r)
      else {
        console.warn('[Vault text preview]', r.error)
        setPreviewTextFailed(true)
      }
    })
    return () => {
      alive = false
    }
  }, [selected])

  // ── Sorting & Filtering ─────────────────────────────────────────
  const toggleSort = (k: string) => {
    if (sortKey === k) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(k)
      setSortDir('asc')
    }
  }

  const processed = useMemo(() => {
    let list = [...visibleDocs]

    list.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1
      
      if (sortKey === 'name') {
        return a.name.localeCompare(b.name) * dir
      }
      if (sortKey === 'kind') {
        return (a.kind || '').localeCompare(b.kind || '') * dir
      }
      if (sortKey === 'date') {
        const da = a.doc_date || a.created_at
        const db = b.doc_date || b.created_at
        return (new Date(da).getTime() - new Date(db).getTime()) * dir
      }
      if (sortKey === 'oeuvre') {
        const getTitre = (d: VaultDoc) => {
          if (d.oeuvre_ids && d.oeuvre_ids.length > 1) return `${d.oeuvre_ids.length} oeuvres`
          const work = d.oeuvre_id ? oeuvres.find(o => o.OeuvreID === d.oeuvre_id) : null
          return work?.Titre || ''
        }
        return getTitre(a).localeCompare(getTitre(b)) * dir
      }
      return 0
    })
    
    return list
  }, [visibleDocs, sortKey, sortDir, oeuvres])

  const filtered = processed // For backward compatibility in rendering if needed, but we'll use processed

  const linkedWork = selected?.oeuvre_id
    ? oeuvres.find((o) => o.OeuvreID === selected.oeuvre_id)
    : null

  return (
    <div data-testid="atelier-vault-root" style={{ display: 'flex', height: '100%', minHeight: 0, minWidth: 0, width: '100%' }}>

      {narrow ? (
        <VaultPhoneList
          docs={filtered}
          locked={lockedHere}
          folders={visibleFolders}
          loading={loading}
          hasAnyDoc={docs.length > 0}
          search={search}
          onSearch={setSearch}
          currentPath={currentPath}
          onGoToPath={setCurrentPath}
          kindFilter={kindFilter}
          kindLabel={kindFilter ? kindLabel(kindFilter, t) : ''}
          onClearKind={() => setKindFilter(null)}
          mimeIcon={mimeIcon}
          formatSize={formatSize}
          onEnterFolder={(f) => setCurrentPath([...currentPath, f])}
          onOpen={setSelected}
          onImport={() => setShowUpload(true)}
          onNewFolder={() => setShowNewFolder(true)}
          onCoa={() => setShowCoa(true)}
        />
      ) : (<>
      {/* ── Sidebar ── */}
      <div style={{
        width: 260,
        background: 'var(--bg0)',
        borderRight: '1px solid var(--bd)',
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
        overflow: 'hidden'
      }}>
        <div className="t-eyebrow" style={{ padding: '24px 20px 8px', fontSize: 10, opacity: 0.5, letterSpacing: 1.5 }}>
          COFFRE
        </div>
        <button
          className={`vault-kind ${!kindFilter && currentPath.length === 0 ? 'active' : ''}`}
          onClick={() => { setKindFilter(null); setCurrentPath([]) }}
          style={{ paddingLeft: 20, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}
        >
          <span>📂</span> {t('overview')} ({realDocs.length})
        </button>

        <div className="t-eyebrow" style={{ padding: '24px 20px 8px', fontSize: 10, opacity: 0.5, letterSpacing: 1.5 }}>
          {t('ramifications').toUpperCase()}
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '0 8px' }}>
          <button
            className={`vault-kind ${currentPath.length === 0 && !kindFilter ? 'active' : ''}`}
            onClick={() => { setCurrentPath([]); setKindFilter(null) }}
            onDragOver={e => { e.preventDefault() }}
            onDrop={async (e) => {
              e.preventDefault()
              if (draggedFolderPath) {
                handleMoveFolder(draggedFolderPath, null)
                setDraggedFolderPath(null)
                return
              }
              if (!draggedDoc) return
              const res = await moveDocuments([draggedDoc.id], null)
              if ('ok' in res) setDocs(prev => prev.map(d => d.id === draggedDoc.id ? { ...d, folder: null } : d))
              setDraggedDoc(null)
            }}
            style={{ 
              width: '100%', 
              borderRadius: 4, 
              marginBottom: 4,
              paddingLeft: 12,
              textAlign: 'left',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 13,
              fontWeight: currentPath.length === 0 ? 600 : 400
            }}
          >
            <span style={{ fontSize: 16 }}>🏠</span>
            <span>{t('main')}</span>
          </button>
          <FolderTree 
            tree={folderTree} 
            level={1}
            currentPath={currentPath}
            draggedDoc={draggedDoc}
            draggedFolderPath={draggedFolderPath}
            onSelect={(path) => { setCurrentPath(path); setKindFilter(null) }}
            onDragFolder={setDraggedFolderPath}
            onDropDoc={async (doc, target) => {
              const res = await moveDocuments([doc.id], target)
              if ('ok' in res) setDocs(prev => prev.map(d => d.id === doc.id ? { ...d, folder: target } : d))
              setDraggedDoc(null)
            }}
            onDropFolder={(sourcePath, targetParentPath) => {
              handleMoveFolder(sourcePath, targetParentPath)
              setDraggedFolderPath(null)
            }}
            onRename={(oldPath, newPath) => {
              startDel(async () => {
                const res = await renameFolder(oldPath, newPath)
                if ('ok' in res) fetchDocs()
                else alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
              })
            }}
            onDeleteFolder={requestDeleteFolder}
          />
        </div>

        <div className="t-eyebrow" style={{ padding: '24px 20px 8px', fontSize: 10, opacity: 0.5, letterSpacing: 1.5 }}>
          TYPES
        </div>
        <div style={{ paddingBottom: 20 }}>
          {kindRows.map(({ value, label }) => {
            const count = realDocs.filter((d) => d.kind === value).length
            return (
              <button
                key={value}
                className={`vault-kind ${kindFilter === value ? 'active' : ''}`}
                onClick={() => { setKindFilter(value); setCurrentPath([]) }}
                style={{ paddingLeft: 20, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}
              >
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: kindColor(value).bg }} />
                <span style={{ flex: 1 }}>{label}</span>
                <span style={{ fontSize: 10, opacity: 0.4 }}>{count || ''}</span>
              </button>
            )
          })}
        </div>

        <div style={{ marginTop: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--bd)', background: 'var(--bg1)' }}>
          <button className="btn primary sm" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => setShowUpload(true)}>
            + {t('import')}
          </button>
          <button
            className="btn ghost sm"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            onClick={() => setShowNewFolder(true)}
          >
            📁 {t('newFolder')}
          </button>
          <button className="btn ghost sm" style={{ width: '100%' }} onClick={() => setShowCoa(true)}>
            ✦ Générer COA
          </button>
          {/* The guides (owner GO 2026-11-18): the old Studio Bible PDF is replaced by the in-app Aide. */}
          <Link
            href="/atelier/aide"
            className="btn ghost sm"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            data-testid="vault-aide"
          >
            📕 {t('aide_vault_link')}
          </Link>
        </div>
      </div>

      {/* ── Centre: document list ──────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Breadcrumbs & Toolbar */}
        <div style={{ 
          padding: '12px 20px', 
          borderBottom: '1px solid var(--bd)', 
          flexShrink: 0, 
          display: 'flex', 
          gap: 12, 
          alignItems: 'center',
          background: 'var(--bg1)'
        }}>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <span 
              onClick={() => setCurrentPath([])} 
              style={{ cursor: 'pointer', color: 'var(--tx3)' }}
            >Coffre</span>
            {currentPath.map((part, i) => (
              <React.Fragment key={i}>
                <span style={{ opacity: 0.3 }}>/</span>
                <span 
                  onClick={() => setCurrentPath(currentPath.slice(0, i + 1))}
                  style={{ 
                    cursor: 'pointer', 
                    fontWeight: i === currentPath.length - 1 ? 500 : 400,
                    color: i === currentPath.length - 1 ? 'var(--tx)' : 'var(--tx3)'
                  }}
                >{part}</span>
              </React.Fragment>
            ))}
          </div>

          {selectedIds.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginRight: 12 }}>
              <button 
                className="btn ghost sm" 
                style={{ color: '#ff8888' }}
                onClick={() => {
                  if (!confirm(t('vault_confirm_delete_n').replace('{n}', String(selectedIds.length)))) return
                  startDel(async () => {
                    const gone: string[] = []
                    for (const id of selectedIds) {
                      const d = docs.find(x => x.id === id)
                      if (!d) continue
                      const r = await deleteDocument(id, d.storage_path)
                      // A refusal (a book: « se modifie depuis la Bibliothèque ») is said, and the paper stays.
                      if ('error' in r) alert(`${t('error_prefix')} ${stringifyError(r.error)}`)
                      else gone.push(id)
                    }
                    setDocs(prev => prev.filter(d => !gone.includes(d.id)))
                    setSelectedIds([])
                  })
                }}
              >{t('vault_delete_n').replace('{n}', String(selectedIds.length))}</button>
              <button 
                className="btn ghost sm"
                onClick={() => {
                  const target = prompt(t('vault_move_to_prompt'), currentFolderStr || '')
                  if (target === null) return
                  startDel(async () => {
                    const res = await moveDocuments(selectedIds, target === '' ? null : target)
                    if ('ok' in res) {
                      setDocs(prev => prev.map(d => selectedIds.includes(d.id) ? { ...d, folder: target === '' ? null : target } : d))
                      setSelectedIds([])
                    } else alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
                  })
                }}
              >{t('vault_move')}</button>
            </div>
          )}

          <input
            className="input"
            placeholder="Rechercher…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 180, fontSize: 14, padding: '6px 12px' }}
          />

          <div style={{ display: 'flex', border: '1px solid var(--bd)', borderRadius: 4, overflow: 'hidden' }}>
            <button 
              onClick={() => setView('list')}
              style={{ 
                padding: '6px 12px', background: view === 'list' ? 'var(--bg2)' : 'transparent',
                color: view === 'list' ? 'var(--ac)' : 'var(--tx3)', border: 'none', cursor: 'pointer'
              }}
            >≡</button>
            <button 
              onClick={() => setView('grid')}
              style={{ 
                padding: '6px 12px', background: view === 'grid' ? 'var(--bg2)' : 'transparent',
                color: view === 'grid' ? 'var(--ac)' : 'var(--tx3)', border: 'none', cursor: 'pointer'
              }}
            >▦</button>
          </div>
        </div>

        <div style={{ flex: 1, overflow: 'auto' }}>
          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--tx3)' }} className="t-mono-sm">
              {t('loading')}
            </div>
          ) : filtered.length === 0 && lockedHere.length === 0 && (visibleFolders.length === 0 || search) ? (
            // Kaizen #59: a folder holding only subfolders is not empty — they are listed below, like on the phone.
            // A search reads documents only: no hit still says « Aucun résultat » rather than showing the folders.
            <div data-testid="vault-desk-empty" style={{ padding: 40, textAlign: 'center', color: 'var(--tx3)' }} className="t-mono-sm">
              {docs.length === 0
                ? t('vault_phone_empty')
                : currentFolderStr && !search && !kindFilter
                  ? t('vault_folder_empty')
                  : t('vault_phone_no_results')}
            </div>
          ) : view === 'list' ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--bd)' }}>
                  <th className="t-label" style={{ padding: '8px 16px', textAlign: 'left', fontWeight: 400 }}>{t('vault_col_name')}</th>
                  <th className="t-label" style={{ padding: '8px 16px', textAlign: 'left', fontWeight: 400 }}>{t('vault_col_type_size')}</th>
                  <th className="t-label" style={{ padding: '8px 16px', textAlign: 'left', fontWeight: 400 }}></th>
                </tr>
              </thead>
              <tbody>
                {visibleFolders.map(f => {
                  const folderFullPath = currentFolderStr ? `${currentFolderStr}/${f}` : f
                  return (
                  <tr 
                    key={`folder-${f}`}
                    draggable
                    onDragStart={() => {
                      setDraggedFolderPath(folderFullPath)
                      setDraggedDoc(null)
                    }}
                    onDragEnd={() => setDraggedFolderPath(null)}
                    onClick={() => setCurrentPath([...currentPath, f])}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={async (e) => {
                      e.preventDefault()
                      if (draggedFolderPath) {
                        if (draggedFolderPath !== folderFullPath && !folderFullPath.startsWith(`${draggedFolderPath}/`)) {
                          handleMoveFolder(draggedFolderPath, folderFullPath)
                        }
                        setDraggedFolderPath(null)
                        return
                      }
                      if (!draggedDoc) return
                      const target = folderFullPath
                      const res = await moveDocuments([draggedDoc.id], target)
                      if ('ok' in res) {
                        setDocs(prev => prev.map(d => d.id === draggedDoc.id ? { ...d, folder: target } : d))
                      }
                      setDraggedDoc(null)
                    }}
                    style={{
                      borderBottom: '1px solid var(--bd)',
                      cursor: 'pointer',
                      opacity: draggedFolderPath === folderFullPath ? 0.45 : 1,
                    }}
                  >
                    <td style={{ padding: '10px 16px', color: 'var(--ac)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div>
                          <span style={{ marginRight: 8 }}>📁</span>
                          {f}
                        </div>
                        <div style={{ display: 'flex', gap: 4 }} onClick={e => e.stopPropagation()}>
                        <button 
                          className="btn ghost sm" 
                          title={t('vault_folder_drag_hint')}
                          onMouseDown={e => e.stopPropagation()}
                        >⠿</button>
                        <button 
                          className="btn ghost sm" 
                          onClick={(e) => {
                            e.stopPropagation()
                            const newName = prompt(t('vault_rename_folder_prompt'), f)
                            if (newName && newName !== f) {
                              startDel(async () => {
                                const res = await renameFolder(folderFullPath, currentFolderStr ? `${currentFolderStr}/${newName}` : newName)
                                if ('ok' in res) fetchDocs()
                                else alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
                              })
                            }
                          }}
                        >✎</button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          style={{ color: '#c86464' }}
                          onMouseDown={e => { e.preventDefault(); e.stopPropagation() }}
                          onClick={(e) => {
                            e.stopPropagation()
                            requestDeleteFolder(folderFullPath)
                          }}
                        >✕</button>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '10px 16px', color: 'var(--tx3)', fontSize: 12 }}>{t('vault_phone_folder')}</td>
                    <td></td>
                  </tr>
                  )
                })}
                {filtered.map((doc) => {
                  const work = doc.oeuvre_id ? oeuvres.find((o) => o.OeuvreID === doc.oeuvre_id) : null
                  const isActive = selected?.id === doc.id
                  const isChecked = selectedIds.includes(doc.id)
                  return (
                    <tr
                      key={doc.id}
                      draggable
                      onDragStart={() => { setDraggedDoc(doc); setDraggedFolderPath(null) }}
                      onDragEnd={() => setDraggedDoc(null)}
                      onClick={(e) => {
                        if (e.shiftKey) {
                          setSelectedIds(prev => prev.includes(doc.id) ? prev.filter(x => x !== doc.id) : [...prev, doc.id])
                        } else {
                          setSelected(isActive ? null : doc)
                        }
                      }}
                      style={{
                        borderBottom: '1px solid var(--bd)',
                        background: isChecked ? 'rgba(200, 168, 110, 0.1)' : isActive ? 'var(--bg2)' : undefined,
                        cursor: 'pointer',
                        opacity: draggedDoc?.id === doc.id ? 0.4 : 1
                      }}
                    >
                      <td style={{ padding: '10px 16px', color: 'var(--tx)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <input 
                            type="checkbox" 
                            checked={isChecked} 
                            onChange={() => setSelectedIds(prev => prev.includes(doc.id) ? prev.filter(x => x !== doc.id) : [...prev, doc.id])} 
                            onClick={e => e.stopPropagation()}
                          />
                          <span>{mimeIcon(doc.mime_type)}</span>
                          {doc.name}
                          {kindFilter && doc.folder ? (
                            <span style={{ fontSize: 11, color: 'var(--tx3)' }}>📁 {doc.folder}</span>
                          ) : null}
                        </div>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {doc.kind && (
                            <span style={{
                              fontSize: 10, padding: '2px 6px', borderRadius: 2,
                              background: kindColor(doc.kind).bg, color: kindColor(doc.kind).tx,
                              textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600,
                              border: `1px solid ${kindColor(doc.kind).tx}33`
                            }}>
                              {kindLabel(doc.kind, t)}
                            </span>
                          )}
                          <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{formatSize(doc.file_size ?? 0)}</span>
                        </div>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <DocActions 
                          doc={doc} 
                          onDownload={() => handleDownload(doc)}
                          onRename={() => handleRenameFile(doc)}
                          onDeleted={() => { setDocs((prev) => prev.filter((d) => d.id !== doc.id)); if (selected?.id === doc.id) setSelected(null) }} 
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <VaultGrid 
              folders={visibleFolders}
              docs={filtered} 
              currentFolderStr={currentFolderStr}
              selectedId={selected?.id} 
              selectedIds={selectedIds}
              draggedDoc={draggedDoc}
              draggedFolderPath={draggedFolderPath}
              onSelect={setSelected} 
              onToggleSelect={(id) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])}
              onEnterFolder={(f) => setCurrentPath([...currentPath, f])}
              onDownload={handleDownload}
              onRename={handleRenameFile}
              onDragFolder={setDraggedFolderPath}
              onDragDoc={setDraggedDoc}
              onDropDoc={(doc, folder) => {
                const target = currentFolderStr ? `${currentFolderStr}/${folder}` : folder
                startDel(async () => {
                  const res = await moveDocuments([doc.id], target)
                  if ('ok' in res) setDocs(prev => prev.map(d => d.id === doc.id ? { ...d, folder: target } : d))
                  setDraggedDoc(null)
                })
              }}
              onDropFolder={handleMoveFolder}
              onRenameFolder={(oldName, newName) => {
                startDel(async () => {
                  const oldPath = currentFolderStr ? `${currentFolderStr}/${oldName}` : oldName
                  const newPath = currentFolderStr ? `${currentFolderStr}/${newName}` : newName
                  const res = await renameFolder(oldPath, newPath)
                  if ('ok' in res) fetchDocs()
                })
              }}
              onDeleteFolder={requestDeleteFolder}
            />
          )}
          {!loading ? <LockedMediaList items={lockedHere} testId="vault-desk-locked" /> : null}
        </div>
      </div>

      </>)}

      {/* ── Right rail: preview ────────────────────────────────── */}
      {selected && (
        <RailShell narrow={narrow} title={selected.name} onClose={() => setSelected(null)}>
        <div style={{
          width: narrow ? '100%' : 340, flexShrink: 0, borderLeft: narrow ? 'none' : '1px solid var(--bd)',
          background: 'var(--bg1)', display: 'flex', flexDirection: 'column',
          overflow: 'auto',
        }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--bd)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="t-label" style={{ fontSize: 15 }}>{selected.name}</span>
            <button className="btn ghost sm" style={{ fontSize: 18 }} onClick={() => setSelected(null)}>×</button>
          </div>

          {/* Preview area */}
          <div style={{ flex: '0 0 220px', background: 'var(--bg0)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {previewUrl
              ? isPdf(selected.mime_type)
                ? <iframe src={previewUrl} style={{ width: '100%', height: '100%', border: 0 }} title={selected.name} />
                : isImage(selected.mime_type)
                  ? (
                    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                      <Image 
                        src={previewUrl} 
                        alt={selected.name} 
                        fill
                        unoptimized={true}
                        style={{ objectFit: 'contain' }} 
                      />
                    </div>
                  )
                  : previewText
                    ? (
                      <pre
                        data-testid="vault-text-preview"
                        style={{
                          alignSelf: 'stretch', width: '100%', height: '100%', margin: 0, padding: 12,
                          overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                          fontFamily: 'var(--mono)', fontSize: 11, lineHeight: 1.5, color: 'var(--tx)',
                        }}
                      >
                        {previewText.text}
                        {previewText.truncated ? `\n${t('vault_preview_truncated')}` : ''}
                      </pre>
                    )
                    : isText(selected.mime_type, selected.name) && !previewTextFailed
                      ? <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('vault_preview_loading')}</div>
                      : <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('vault_preview_unavailable')}</div>
              : <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>{t('vault_preview_loading')}</div>
            }
          </div>

          {isPageScanKey(selected.storage_path) ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 20px 0', fontSize: 13, color: 'var(--tx3)' }}>
              <span style={{ flex: 1 }}>{t('scan_pages_count').replace('{n}', String(selected.page_count ?? 1))}</span>
              <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => void scanOpener.open(selected.id, selected.name)} data-testid="vault-scan-open">
                {t('scan_open_pdf')}
              </button>
            </div>
          ) : null}
          {scanOpener.sheet}
          {/* Metadata */}
          <div style={{ padding: '16px 20px', fontSize: 13, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {selected.kind && (
              <Row label="Type" value={kindLabel(selected.kind, t)} />
            )}
            {selected.oeuvre_ids && selected.oeuvre_ids.length > 0 ? (
              <Row 
                label={selected.oeuvre_ids.length > 1 ? "Œuvres" : "Œuvre"} 
                value={
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    {selected.oeuvre_ids.map(id => {
                      const o = oeuvres.find(x => x.OeuvreID === id)
                      return <WorkChip key={id} id={id} size="chip" title={o ? o.Titre : undefined} image={o ? o.txtImageNameLink : undefined} />
                    })}
                  </span>
                }
              />
            ) : linkedWork && (
              <Row label="Œuvre" value={<WorkChip id={linkedWork.OeuvreID} size="chip" title={linkedWork.Titre} image={linkedWork.txtImageNameLink} />} />
            )}
            {selected.doc_date && (
              <Row label="Date" value={formatDated(selected.doc_date, selected.doc_date_precision ?? 'day', selected.doc_date_circa, lang === 'en' ? 'en-GB' : 'fr-FR')} />
            )}
            {selected.file_size && (
              <Row label="Taille" value={formatSize(selected.file_size)} />
            )}
            {selected.concept_id && (
              <Row label={t('vault_doc_concept')} value={conceptTitles.get(selected.concept_id) ?? '—'} />
            )}
            {selected.source === 'link' && selected.external_url && (
              <Row label={t('concept_docs_kind_link')} value={
                <a href={selected.external_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)', overflowWrap: 'anywhere' }}>
                  {selected.external_url}
                </a>
              } />
            )}
            {selected.source === 'local' && selected.local_location && (
              <Row label={t('concept_docs_kind_local')} value={
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: 'var(--mono)', overflowWrap: 'anywhere' }}>{selected.local_location}</span>
                  <button type="button" className="btn ghost sm" style={{ minHeight: 36 }}
                    onClick={() => { void navigator.clipboard.writeText(selected.local_location ?? '') }}>
                    {t('concept_docs_copy')}
                  </button>
                </span>
              } />
            )}
            {/* « → Dossier »: the paper joins its dossier; its folder and person come back in place (principle 6). */}
            <AttachToProcess
              key={selected.id}
              docId={selected.id}
              testId="vault-attach"
              onDone={(r) => {
                const patch = { process_id: r.processId, contact_id: r.contactId, folder: r.folder }
                // The list row only: a new `selected` object would reload the preview (its effects key on it).
                setDocs((prev) => prev.map((d) => (d.id === selected.id ? { ...d, ...patch } : d)))
              }}
            />
            {/* Two buttons a row in the 340 px rail: nothing cut off (TODO B10). */}
            <div className="vault-detail-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {previewUrl && (
                <button
                  className="btn sm"
                  style={{ flex: '1 1 calc(50% - 4px)', minHeight: 36, background: 'var(--bg2)', color: 'var(--tx1)' }}
                  onClick={() => (isPageScanKey(selected.storage_path) ? void scanOpener.open(selected.id, selected.name) : window.open(previewUrl, '_blank'))}
                  title={t('vault_open_new_tab')}
                  data-testid="vault-detail-open"
                >
                  ↗ Voir
                </button>
              )}
              {selected.storage_path ? (
                <button
                  className="btn sm"
                  style={{ flex: '1 1 calc(50% - 4px)', minHeight: 36, background: 'var(--ac)33', color: 'var(--ac)' }}
                  onClick={() => handleDownload(selected)}
                >
                  ↓ Télécharger
                </button>
              ) : null}
              <button
                className="btn sm"
                style={{ flex: '1 1 calc(50% - 4px)', minHeight: 36, background: 'var(--bg2)', color: 'var(--tx1)' }}
                onClick={() => { setEditingDoc(docs.find((d) => d.id === selected.id) ?? selected); setShowEdit(true); }}
              >
                Modifier
              </button>
              <button
                className="btn sm"
                style={{ flex: '1 1 calc(50% - 4px)', minHeight: 36, background: '#442222', color: '#ff8888' }}
                onClick={() => {
                  if (!confirm(t('vault_confirm_delete_one'))) return
                  startDel(async () => {
                    const r = await deleteDocument(selected.id, selected.storage_path)
                    if ('ok' in r) {
                      setDocs(prev => prev.filter(d => d.id !== selected.id))
                      setSelected(null)
                    } else {
                      alert(`${t('error_prefix')} ${stringifyError(r.error)}`)
                    }
                  })
                }}
                disabled={delPending}
              >
                {delPending ? '…' : 'Supprimer'}
              </button>
            </div>
          </div>
        </div>
        </RailShell>
      )}

      {showEdit && editingDoc && (
        <EditModal 
          doc={editingDoc}
          oeuvres={oeuvres}
          onClose={() => { setShowEdit(false); setEditingDoc(null); }}
          onUpdated={(d) => {
            setDocs(prev => prev.map(x => x.id === d.id ? d : x))
            setShowEdit(false)
            setEditingDoc(null)
            setSelected(d)
          }}
        />
      )}

      {/* ── Upload modal ────────────────────────────────────────── */}
      {showUpload && (
        <UploadModal
          oeuvres={oeuvres}
          onClose={() => setShowUpload(false)}
          onUploaded={(doc) => { setDocs((prev) => [doc, ...prev]); setShowUpload(false) }}
        />
      )}

      {/* ── COA generator modal ──────────────────────────────────── */}
      {showCoa && (
        <CoaModal
          oeuvres={oeuvres}
          tM={tM}
          onClose={() => setShowCoa(false)}
          onGenerated={(doc) => { setDocs((prev) => [doc, ...prev]); setShowCoa(false); setSelected(doc) }}
        />
      )}

      {deleteFolderTarget && (
        <DeleteFolderModal
          label={deleteFolderTarget.label}
          count={deleteFolderTarget.count}
          pending={delPending}
          onClose={() => setDeleteFolderTarget(null)}
          onConfirm={confirmDeleteFolder}
        />
      )}

      {showNewFolder && (
        <NewFolderModal
          parentPath={currentFolderStr}
          pending={delPending}
          onClose={() => setShowNewFolder(false)}
          onCreate={(name) => {
            const trimmed = name.trim()
            if (!trimmed) return
            const fullPath = currentFolderStr ? `${currentFolderStr}/${trimmed}` : trimmed
            startDel(async () => {
              const res = await createFolder(fullPath)
              if ('ok' in res) {
                await fetchDocs()
                setCurrentPath([...currentPath, trimmed])
                setShowNewFolder(false)
              } else {
                alert(`${t('error_prefix')} ${stringifyError(res.error)}`)
              }
            })
          }}
        />
      )}
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────

/** Desk: the preview rail sits beside the list. Phone: the same rail opens in a bottom sheet. */
function RailShell({ narrow, title, onClose, children }: { narrow: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  if (!narrow) return <>{children}</>
  return <PhoneSheet title={title} onClose={onClose} testId="atelier-vault-phone-detail">{children}</PhoneSheet>
}

function Row({ label, value }: { label: string; value: string | React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8, alignItems: 'start' }}>
      <div className="t-label">{label}</div>
      <div style={{ color: 'var(--tx2)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
    </div>
  )
}

function DocActions({ doc, onDownload, onRename, onDeleted }: { doc: VaultDoc; onDownload: () => void; onRename: () => void; onDeleted: () => void }) {
  const { t } = useI18n()
  const [confirm,  setConfirm]  = useState(false)
  const [pending,  startDelete] = useTransition()

  return (
    <div className="row gap-sm" onClick={(e) => e.stopPropagation()}>
      <button className="btn ghost sm" onClick={onDownload} title={t('vault_download')}>↓</button>
      <button className="btn ghost sm" onClick={onRename} title="Renommer">✎</button>
      {!confirm
        ? <button className="btn ghost sm" style={{ color: 'var(--tx3)' }} onClick={(e) => { e.stopPropagation(); setConfirm(true) }}>✕</button>
        : <>
            <button className="btn ghost sm" style={{ color: '#c0392b' }} disabled={pending} onClick={(e) => {
              e.stopPropagation()
              startDelete(async () => {
                const r = await deleteDocument(doc.id, doc.storage_path)
                if ('ok' in r) onDeleted()
                else alert(`${t('error_prefix')} ${stringifyError(r.error)}`)
              })
            }}>{pending ? '…' : 'Oui'}</button>
            <button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setConfirm(false) }}>Non</button>
          </>
      }
    </div>
  )
}

function FolderTree({
  tree,
  level,
  currentPath,
  draggedDoc,
  draggedFolderPath,
  onSelect,
  onDragFolder,
  onDropDoc,
  onDropFolder,
  onRename,
  onDeleteFolder,
  parentPath = [],
}: {
  tree: { children: Record<string, { name: string; children: Record<string, unknown> }> }
  level: number
  currentPath: string[]
  draggedDoc: VaultDoc | null
  draggedFolderPath: string | null
  onSelect: (path: string[]) => void
  onDragFolder: (path: string | null) => void
  onDropDoc: (d: VaultDoc, target: string) => void
  onDropFolder: (sourcePath: string, targetParentPath: string) => void
  onRename: (old: string, newP: string) => void
  onDeleteFolder: (path: string) => void
  parentPath?: string[]
}) {
  const { t } = useI18n()
  const children = Object.values(tree.children).sort((a, b) => a.name.localeCompare(b.name))
  const [isOver, setIsOver] = useState<string | null>(null)

  return (
    <>
      {children.map((child) => {
        const fullPath = [...parentPath, child.name]
        const fullPathStr = fullPath.join('/')
        const isActive = currentPath.join('/') === fullPathStr
        const isExpanded = currentPath.join('/').startsWith(fullPathStr)
        const isDragging = draggedFolderPath === fullPathStr

        return (
          // The row is one flex line; an open folder's sub-folders go BELOW it (they were drawn inside the row, beside
          // the parent's buttons — Commandes → Confiés out of line, Pem 2026-11-18).
          <div key={child.name}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginBottom: 1 }}>
            <button
              type="button"
              draggable
              className={`vault-kind ${isActive ? 'active' : ''}`}
              onClick={() => onSelect(fullPath)}
              onDragStart={(e) => {
                e.stopPropagation()
                onDragFolder(fullPathStr)
              }}
              onDragEnd={() => onDragFolder(null)}
              onDragOver={e => { e.preventDefault(); setIsOver(fullPathStr) }}
              onDragLeave={() => setIsOver(null)}
              onDrop={(e) => {
                e.preventDefault()
                setIsOver(null)
                if (draggedFolderPath) {
                  if (
                    draggedFolderPath !== fullPathStr
                    && !fullPathStr.startsWith(`${draggedFolderPath}/`)
                  ) {
                    onDropFolder(draggedFolderPath, fullPathStr)
                  }
                  onDragFolder(null)
                  return
                }
                if (draggedDoc) {
                  onDropDoc(draggedDoc, fullPathStr)
                }
              }}
              style={{
                paddingLeft: 12 + level * 16,
                fontSize: 12,
                opacity: isDragging ? 0.45 : isActive ? 1 : 0.8,
                flex: 1,
                minWidth: 0,
                textAlign: 'left',
                borderRadius: 4,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: isOver === fullPathStr ? 'rgba(200, 168, 110, 0.1)' : undefined,
                cursor: 'grab',
              }}
            >
              <span style={{ fontSize: 9, opacity: 0.3, width: 10, textAlign: 'center' }}>
                {Object.keys(child.children).length > 0 ? (isExpanded ? '▼' : '▶') : '•'}
              </span>
              <span style={{ fontSize: 14 }}>{isExpanded ? '📂' : '📁'}</span>
              <span style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontWeight: isActive ? 600 : 400,
                flex: 1,
              }}>{child.name}</span>
            </button>
            <button
              type="button"
              className="btn ghost sm"
              style={{ padding: '0 4px', fontSize: 10, opacity: 0.5, flexShrink: 0 }}
              title={t('vault_folder_drag_hint')}
              draggable
              onDragStart={(e) => {
                e.stopPropagation()
                onDragFolder(fullPathStr)
              }}
              onDragEnd={() => onDragFolder(null)}
            >⠿</button>
            <button
              type="button"
              className="btn ghost sm"
              style={{ padding: '0 4px', fontSize: 10, opacity: 0.5, flexShrink: 0 }}
              onClick={(e) => {
                e.stopPropagation()
                const n = prompt(t('vault_rename_folder_prompt'), child.name)
                if (n && n !== child.name) onRename(fullPathStr, [...parentPath, n].join('/'))
              }}
            >✎</button>
            <button
              type="button"
              className="btn ghost sm"
              style={{ padding: '0 4px', fontSize: 10, opacity: 0.5, flexShrink: 0, color: '#c86464' }}
              onMouseDown={e => { e.preventDefault(); e.stopPropagation() }}
              onClick={(e) => {
                e.stopPropagation()
                onDeleteFolder(fullPathStr)
              }}
            >✕</button>
          </div>
            {isExpanded && Object.keys(child.children).length > 0 && (
              <FolderTree
                tree={child as { name: string; children: Record<string, { name: string; children: Record<string, unknown> }> } }
                level={level + 1}
                currentPath={currentPath}
                draggedDoc={draggedDoc}
                draggedFolderPath={draggedFolderPath}
                onSelect={onSelect}
                onDragFolder={onDragFolder}
                onDropDoc={onDropDoc}
                onDropFolder={onDropFolder}
                onRename={onRename}
                onDeleteFolder={onDeleteFolder}
                parentPath={fullPath}
              />
            )}
          </div>
        )
      })}
    </>
  )
}

function VaultGrid({
  folders,
  docs,
  currentFolderStr,
  selectedId,
  selectedIds,
  draggedDoc,
  draggedFolderPath,
  onSelect,
  onToggleSelect,
  onEnterFolder,
  onDownload,
  onRename,
  onDragFolder,
  onDragDoc,
  onDropDoc,
  onDropFolder,
  onRenameFolder,
  onDeleteFolder,
}: {
  folders: string[]
  docs: VaultDoc[]
  currentFolderStr: string | null
  selectedId?: string
  selectedIds: string[]
  draggedDoc: VaultDoc | null
  draggedFolderPath: string | null
  onSelect: (d: VaultDoc) => void
  onToggleSelect: (id: string) => void
  onEnterFolder: (f: string) => void
  onDownload: (d: VaultDoc) => void
  onRename: (d: VaultDoc) => void
  onDragFolder: (path: string | null) => void
  onDragDoc: (d: VaultDoc | null) => void
  onDropDoc: (d: VaultDoc, f: string) => void
  onDropFolder: (sourcePath: string, targetParentPath: string) => void
  onRenameFolder: (o: string, n: string) => void
  onDeleteFolder: (path: string) => void
}) {
  const { t } = useI18n()
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
      gap: 20,
      padding: 24,
    }}>
      {folders.map(f => {
        const folderFullPath = currentFolderStr ? `${currentFolderStr}/${f}` : f
        return (
        <div
          key={`folder-${f}`}
          draggable
          onDragStart={() => onDragFolder(folderFullPath)}
          onDragEnd={() => onDragFolder(null)}
          onClick={() => onEnterFolder(f)}
          onDragOver={e => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (draggedFolderPath) {
              if (
                draggedFolderPath !== folderFullPath
                && !folderFullPath.startsWith(`${draggedFolderPath}/`)
              ) {
                onDropFolder(draggedFolderPath, folderFullPath)
              }
              onDragFolder(null)
              return
            }
            if (draggedDoc) onDropDoc(draggedDoc, f)
          }}
          style={{
            background: 'var(--bg1)',
            border: '1px solid var(--bd)',
            borderRadius: 4,
            overflow: 'hidden',
            cursor: 'grab',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            opacity: draggedFolderPath === folderFullPath ? 0.45 : 1,
          }}
          onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
          onMouseLeave={e => e.currentTarget.style.transform = 'none'}
        >
          <div style={{
            height: 120, background: 'var(--bg0)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40
          }}>
            📁
          </div>
          <div style={{ padding: 12, fontSize: 13, fontWeight: 500, color: 'var(--ac)', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            {f}
            <button 
              className="btn ghost sm" 
              style={{ padding: '2px 4px', fontSize: 10 }}
              onClick={(e) => {
                e.stopPropagation()
                const n = prompt(t('vault_rename_folder_prompt'), f)
                if (n && n !== f) onRenameFolder(f, n)
              }}
            >✎</button>
            <button
              type="button"
              className="btn ghost sm"
              style={{ padding: '2px 4px', fontSize: 10, color: '#c86464' }}
              onMouseDown={e => { e.preventDefault(); e.stopPropagation() }}
              onClick={(e) => {
                e.stopPropagation()
                onDeleteFolder(folderFullPath)
              }}
            >✕</button>
          </div>
        </div>
        )
      })}
      {docs.map(doc => {
        const active = selectedId === doc.id
        const checked = selectedIds.includes(doc.id)
        return (
          <div
            key={doc.id}
            draggable
            onDragStart={() => { onDragFolder(null); onDragDoc(doc) }}
            onDragEnd={() => onDragDoc(null)}
            onClick={(e) => {
              if (e.shiftKey) onToggleSelect(doc.id)
              else onSelect(doc)
            }}
            style={{
              background: checked ? 'rgba(200, 168, 110, 0.1)' : active ? 'var(--bg2)' : 'var(--bg1)',
              border: checked ? '1px solid var(--ac)' : active ? '1px solid var(--ac)66' : '1px solid var(--bd)',
              borderRadius: 4,
              overflow: 'hidden',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              transition: 'transform 0.1s',
              opacity: draggedDoc?.id === doc.id ? 0.4 : 1,
              position: 'relative'
            }}
            onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
            onMouseLeave={e => e.currentTarget.style.transform = 'none'}
          >
            <div 
              style={{ position: 'absolute', top: 8, left: 8, zIndex: 2 }}
              onClick={e => e.stopPropagation()}
            >
              <input 
                type="checkbox" 
                checked={checked} 
                onChange={() => onToggleSelect(doc.id)} 
              />
            </div>

            <div style={{
              height: 120,
              background: 'var(--bg0)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 40,
              position: 'relative'
            }}>
              {mimeIcon(doc.mime_type)}
              {doc.kind && (
                <div style={{
                  position: 'absolute', top: 8, right: 8,
                  fontSize: 8, padding: '2px 5px', borderRadius: 2,
                  background: 'var(--bg1)', color: 'var(--tx3)',
                  border: '1px solid var(--bd)', textTransform: 'uppercase', letterSpacing: 0.5
                }}>
                  {kindLabel(doc.kind, t)}
                </div>
              )}
            </div>
            <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ 
                fontSize: 13, fontWeight: 500, color: 'var(--tx)', 
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' 
              }}>
                {doc.name}
              </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 11, color: 'var(--tx3)' }}>{formatSize(doc.file_size ?? 0)}</div>
                  <div style={{ display: 'flex', gap: 2 }}>
                    <button 
                      className="btn ghost sm" 
                      onClick={e => { e.stopPropagation(); onRename(doc) }}
                      style={{ padding: '2px 6px' }}
                    >✎</button>
                    <button 
                      className="btn ghost sm" 
                      onClick={e => { e.stopPropagation(); onDownload(doc) }}
                      style={{ padding: '2px 6px' }}
                    >↓</button>
                  </div>
                </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Delete folder modal ───────────────────────────────────────────────────

function DeleteFolderModal({
  label,
  count,
  pending,
  onClose,
  onConfirm,
}: {
  label: string
  count: number
  pending: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()
  const body = t('vault_delete_folder_confirm')
    .replace('{name}', label)
    .replace('{n}', String(count))

  return (
    <Overlay onClose={onClose}>
      <div className="t-eyebrow" style={{ marginBottom: 12 }}>{t('vault_delete_folder_title')}</div>
      <p className="t-mono-sm" style={{ color: 'var(--tx2)', marginBottom: 24, lineHeight: 1.5 }}>
        {body}
      </p>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost sm" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </button>
        <button
          type="button"
          className="btn sm"
          style={{ background: '#442222', color: '#ff8888' }}
          onClick={onConfirm}
          disabled={pending}
        >
          {pending ? '…' : t('delete')}
        </button>
      </div>
    </Overlay>
  )
}

// ── New folder modal ─────────────────────────────────────────────────────

function NewFolderModal({
  parentPath,
  pending,
  onClose,
  onCreate,
}: {
  parentPath: string | null
  pending: boolean
  onClose: () => void
  onCreate: (name: string) => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function submit() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t('vault_new_folder_empty'))
      return
    }
    setError(null)
    onCreate(trimmed)
  }

  return (
    <Overlay onClose={onClose}>
      <div className="t-eyebrow" style={{ marginBottom: 12 }}>{t('newFolder')}</div>
      {parentPath && (
        <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginBottom: 16 }}>
          {parentPath}/
        </div>
      )}
      <label className="t-label" htmlFor="vault-new-folder-name" style={{ display: 'block', marginBottom: 6 }}>
        {t('vault_new_folder_placeholder')}
      </label>
      <input
        id="vault-new-folder-name"
        ref={inputRef}
        className="input"
        value={name}
        onChange={(e) => { setName(e.target.value); setError(null) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); submit() }
        }}
        placeholder={t('vault_new_folder_placeholder')}
        style={{ width: '100%', marginBottom: error ? 8 : 20 }}
        disabled={pending}
      />
      {error && (
        <div className="t-mono-sm" style={{ color: '#c86464', marginBottom: 16 }}>{error}</div>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost sm" onClick={onClose} disabled={pending}>
          {t('cancel')}
        </button>
        <button type="button" className="btn primary sm" onClick={submit} disabled={pending}>
          {pending ? '…' : t('create')}
        </button>
      </div>
    </Overlay>
  )
}

// ── Upload modal ──────────────────────────────────────────────────────────

function UploadModal({
  oeuvres, onClose, onUploaded,
}: {
  oeuvres:    Oeuvre[]
  onClose:    () => void
  onUploaded: (doc: VaultDoc) => void
}) {
  const { t } = useI18n()
  const [pending, startUpload] = useTransition()
  const [error,   setError]    = useState<string | null>(null)
  const [file,    setFile]     = useState<File | null>(null)
  const [q,       setQ]        = useState('')
  const [selIds,  setSelIds]   = useState<number[]>([])
  const [showCust, setShowCust] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = q.trim() 
    ? oeuvres.filter(o => 
        (o.Titre?.toLowerCase().includes(q.toLowerCase())) || 
        (String(o.OeuvreID) === q.trim())
      ).slice(0, 8)
    : []

  function toggleId(id: number) {
    setSelIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!file) return
    const fd = new FormData(e.currentTarget)
    startUpload(async () => {
      try {
        const r = await uploadDocument(fd)
        if ('error' in r) { const k = uploadErrorKey(r.error); setError(k ? t(k) : stringifyError(r.error)); return }
        onUploaded(r.doc)
      } catch (err) {
        setError(stringifyError(err))
      }
    })
  }

  return (
    <Overlay onClose={onClose}>
      <div className="t-eyebrow" style={{ marginBottom: 20 }}>{t('vault_import_title')}</div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* File picker */}
        <div
          onClick={() => inputRef.current?.click()}
          style={{
            border: '1px dashed var(--bd)', padding: '24px 16px', textAlign: 'center',
            cursor: 'pointer', borderRadius: 4, background: file ? 'var(--bg2)' : undefined,
          }}
        >
          <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>
            {file ? file.name : 'Cliquer pour choisir un fichier'}
          </div>
          {file && <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginTop: 4 }}>{formatSize(file.size)}</div>}
        </div>
        <input ref={inputRef} type="file" name="file" style={{ display: 'none' }}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />

        <Field label="Description rapide" name="name" placeholder={file?.name ?? 'Bref résumé...'} />

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Type</label>
          <select 
            name="kind" 
            className="input" 
            style={{ width: '100%' }}
            onChange={(e) => setShowCust(e.target.value === 'custom')}
          >
            <option value="">— Choisir —</option>
            {PICKABLE_KINDS.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
            <option value="custom" style={{ color: 'var(--ac)' }}>+ Autre...</option>
          </select>
          {showCust && (
            <input 
              name="custom_kind" 
              className="input" 
              placeholder={t('vault_type_placeholder')}
              style={{ width: '100%', marginTop: 8 }}
              autoFocus
            />
          )}
        </div>

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Œuvre(s) associée(s)</label>
          <div style={{ border: '1px solid var(--bd)', padding: 8, background: 'var(--bg0)' }}>
            <input 
              className="input sm" 
              placeholder="Rechercher une œuvre..." 
              value={q}
              onChange={e => setQ(e.target.value)}
              style={{ width: '100%', marginBottom: 8, fontSize: 11 }}
            />
            
            {filtered.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8, borderBottom: '1px solid var(--bd)', paddingBottom: 8 }}>
                {filtered.map(o => (
                  <button key={o.OeuvreID} type="button" onClick={() => toggleId(o.OeuvreID)}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36, textAlign: 'left', padding: '2px 10px', fontSize: 12, background: 'var(--bg1)', border: 'none', color: selIds.includes(o.OeuvreID) ? 'var(--ac)' : 'var(--tx2)', cursor: 'pointer', fontFamily: 'inherit' }}>
                    <span style={{ flex: 'none', width: 12 }}>{selIds.includes(o.OeuvreID) ? '✓' : '+'}</span>
                    <WorkThumbLabel id={o.OeuvreID} title={o.Titre} image={o.txtImageNameLink} px={28} />
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {selIds.length === 0 && <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('vault_no_selection')}</span>}
              {selIds.map(id => {
                const o = oeuvres.find(x => x.OeuvreID === id)
                return (
                  <span key={id} style={{ padding: '2px 4px 2px 2px', background: 'var(--bg2)', fontSize: 11, borderRadius: 2, display: 'flex', alignItems: 'center', gap: 6, maxWidth: 260, minWidth: 0 }}>
                    <WorkThumbLabel id={id} title={o ? o.Titre : undefined} image={o ? o.txtImageNameLink : undefined} px={20} />
                    <button type="button" onClick={() => toggleId(id)} aria-label={t('delete')} style={{ border: 'none', background: 'none', color: 'var(--tx3)', cursor: 'pointer', fontSize: 14 }}>×</button>
                  </span>
                )
              })}
            </div>
            <input type="hidden" name="oeuvre_ids" value={selIds.join(',')} />
          </div>
        </div>

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Dossier</label>
          <input 
            name="folder" 
            className="input" 
            placeholder="Ex: Projet 2026, FacturesJackson..." 
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>{t('dt_field_doc_date')}</label>
          <DatedFormField name="doc_date" label={t('dt_field_doc_date')} testId="vault-doc-date" />
        </div>
        <Field label="Notes" name="notes" placeholder="Instructions, histoire ou détails additionnels…" />

        {error && <div className="t-mono-sm" style={{ color: '#c0392b' }}>{error}</div>}

        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn primary" disabled={!file || pending}>
            {pending ? 'Import…' : 'Importer'}
          </button>
        </div>
      </form>
    </Overlay>
  )
}

// ── COA generator modal ───────────────────────────────────────────────────

function CoaModal({
  oeuvres, tM, onClose, onGenerated,
}: {
  oeuvres:     Oeuvre[]
  tM:          Record<number, string>
  onClose:     () => void
  onGenerated: (doc: VaultDoc) => void
}) {
  const { t, lang } = useI18n()
  const yearText = (o: Oeuvre) => formatAnnee(o.Année, o.annee_precision, o.annee_circa, lang === 'en' ? 'en-GB' : 'fr-FR')
  const [oeuvreId, setOeuvreId] = useState<number | null>(null)
  const [pending,  startGen]    = useTransition()
  const [error,    setError]    = useState<string | null>(null)

  const work = oeuvreId ? oeuvres.find((o) => o.OeuvreID === oeuvreId) : null

  function handleGenerate() {
    if (!oeuvreId) return
    startGen(async () => {
      try {
        const r = await generateCOA(oeuvreId)
        if ('error' in r) { setError(stringifyError(r.error)); return }
        onGenerated(r.doc)
      } catch (e) {
        setError(stringifyError(e))
      }
    })
  }

  return (
    <Overlay onClose={onClose}>
      <div className="t-eyebrow" style={{ marginBottom: 20 }}>{t('vault_coa_title')}</div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Œuvre</label>
          <select
            className="input" style={{ width: '100%' }}
            value={oeuvreId ?? ''}
            onChange={(e) => setOeuvreId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">— Choisir une œuvre —</option>
            {oeuvres.slice(0, 500).map((o) => (
              <option key={o.OeuvreID} value={o.OeuvreID}>
                {o.Titre ?? `#${o.OeuvreID}`} {o.Année ? `(${yearText(o)})` : ''}
              </option>
            ))}
          </select>
        </div>

        {work && (
          <div style={{
            background: 'var(--bg2)', border: '1px solid var(--bd)',
            padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13,
          }}>
            <div className="t-label" style={{ marginBottom: 4 }}>{t('vault_coa_preview_heading')}</div>
            <WorkChip id={work.OeuvreID} title={work.Titre} image={work.txtImageNameLink} />
            <Row label="Titre"    value={work.Titre ?? 'Sans titre'} />
            <Row label="Année"    value={yearText(work) || '—'} />
            {work.Technique != null && <Row label="Technique" value={tM[work.Technique] ?? '—'} />}
            {work.Hauteur && work.Largeur && (
              <Row label="Dimensions" value={`${work.Hauteur} × ${work.Largeur} cm`} />
            )}
            <div style={{ marginTop: 8, padding: '10px 12px', background: 'var(--bg0)', borderRadius: 2 }}>
              <div className="t-label" style={{ marginBottom: 4 }}>{t('vault_coa_will_contain')}</div>
              <div className="t-mono-sm" style={{ color: 'var(--tx3)', lineHeight: 2 }}>
                Photo de l&apos;œuvre · Métadonnées · Déclaration d&apos;authenticité<br />
                Bloc de signature · Identifiant unique · Empreinte SHA-256 · QR code
              </div>
            </div>
          </div>
        )}

        {error && <div className="t-mono-sm" style={{ color: '#c0392b' }}>{error}</div>}

        <div className="row gap-sm" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={onClose}>Annuler</button>
          <button
            className="btn primary"
            disabled={!oeuvreId || pending}
            onClick={handleGenerate}
          >
            {pending ? 'Génération…' : '✦ Générer et sauvegarder'}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

// ── Shared overlay wrapper ────────────────────────────────────────────────

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
        zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--bg1)', border: '1px solid var(--bd)',
          padding: 32, width: 480, maxWidth: '95vw', maxHeight: '90vh', overflow: 'auto',
        }}
      >
        {children}
      </div>
    </div>
  )
}

function EditModal({ doc, oeuvres, onClose, onUpdated }: { doc: VaultDoc; oeuvres: any[]; onClose: () => void; onUpdated: (d: VaultDoc) => void }) {
  const { t } = useI18n()
  const [pending, startUpdate] = useTransition()
  const [error,   setError]    = useState<string | null>(null)
  const [q,       setQ]        = useState('')
  const [selIds,  setSelIds]   = useState<number[]>(doc.oeuvre_ids || (doc.oeuvre_id ? [doc.oeuvre_id] : []))
  
  const isCustomType = !DOC_KINDS.find(k => k.value === doc.kind)
  const [showCust, setShowCust] = useState(isCustomType)

  const filtered = q.trim() 
    ? oeuvres.filter(o => (o.Titre?.toLowerCase().includes(q.toLowerCase())) || (String(o.OeuvreID) === q.trim())).slice(0, 8)
    : []

  function toggleId(id: number) {
    setSelIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    startUpdate(async () => {
      const fd = new FormData(e.currentTarget)
      const res = await updateDocument(doc.id, fd)
      if ('error' in res) setError(stringifyError(res.error))
      else onUpdated(res.doc)
    })
  }

  return (
    <Overlay onClose={onClose}>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ padding: 12, background: 'var(--bg0)', border: '1px solid var(--bd)', opacity: 0.6 }}>
          <div className="t-mono-xs" style={{ fontSize: 11 }}>{doc.storage_path}</div>
        </div>

        <Field label="Description rapide" name="name" defaultValue={doc.name} />

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Type</label>
          <select 
            name="kind" 
            className="input" 
            style={{ width: '100%' }}
            defaultValue={isCustomType ? 'custom' : (doc.kind || '')}
            onChange={(e) => setShowCust(e.target.value === 'custom')}
          >
            <option value="">— Choisir —</option>
            {(doc.kind === 'bible' ? DOC_KINDS : PICKABLE_KINDS).map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))}
            <option value="custom" style={{ color: 'var(--ac)' }}>+ Autre...</option>
          </select>
          {showCust && (
            <input 
              name="custom_kind" 
              className="input" 
              defaultValue={isCustomType ? (doc.kind || '') : ''}
              placeholder={t('vault_type_placeholder')}
              style={{ width: '100%', marginTop: 8 }}
              autoFocus
            />
          )}
        </div>

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Dossier</label>
          <input 
            name="folder" 
            className="input" 
            defaultValue={doc.folder || ''}
            placeholder="Ex: Projet 2026, FacturesJackson..." 
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>Œuvre(s) associée(s)</label>
          <div style={{ border: '1px solid var(--bd)', padding: 8, background: 'var(--bg0)' }}>
            <input 
              className="input sm" 
              placeholder="Rechercher une œuvre..." 
              value={q}
              onChange={e => setQ(e.target.value)}
              style={{ width: '100%', marginBottom: 10, fontSize: 13, padding: '6px 10px' }}
            />
            {filtered.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8, borderBottom: '1px solid var(--bd)', paddingBottom: 8 }}>
                {filtered.map(o => (
                  <button key={o.OeuvreID} type="button" onClick={() => toggleId(o.OeuvreID)}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36, textAlign: 'left', padding: '2px 10px', fontSize: 12, background: 'var(--bg1)', border: 'none', color: selIds.includes(o.OeuvreID) ? 'var(--ac)' : 'var(--tx2)', cursor: 'pointer', fontFamily: 'inherit' }}>
                    <span style={{ flex: 'none', width: 12 }}>{selIds.includes(o.OeuvreID) ? '✓' : '+'}</span>
                    <WorkThumbLabel id={o.OeuvreID} title={o.Titre} image={o.txtImageNameLink} px={28} />
                  </button>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {selIds.map(id => {
                const o = oeuvres.find(x => x.OeuvreID === id)
                return (
                  <span key={id} style={{ padding: '2px 4px 2px 2px', background: 'var(--bg2)', fontSize: 11, borderRadius: 2, display: 'flex', alignItems: 'center', gap: 6, maxWidth: 260, minWidth: 0 }}>
                    <WorkThumbLabel id={id} title={o ? o.Titre : undefined} image={o ? o.txtImageNameLink : undefined} px={20} />
                    <button type="button" onClick={() => toggleId(id)} aria-label={t('delete')} style={{ border: 'none', background: 'none', color: 'var(--tx3)', cursor: 'pointer', fontSize: 14 }}>×</button>
                  </span>
                )
              })}
            </div>
            <input type="hidden" name="oeuvre_ids" value={selIds.join(',')} />
          </div>
        </div>

        <div>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>{t('dt_field_doc_date')}</label>
          <DatedFormField
            name="doc_date"
            label={t('dt_field_doc_date')}
            testId="vault-doc-date"
            defaultValue={{ on: doc.doc_date ?? null, precision: doc.doc_date ? asPrecision(doc.doc_date_precision) ?? 'day' : null, circa: !!doc.doc_date && !!doc.doc_date_circa }}
          />
        </div>
        <Field label="Notes" name="notes" defaultValue={doc.notes ?? ''} />

        {error && <div className="t-mono-sm" style={{ color: '#c0392b' }}>{error}</div>}

        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
          <button type="button" className="btn ghost" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn primary" disabled={pending}>
            {pending ? 'Enregistrement…' : 'Mettre à jour'}
          </button>
        </div>
      </form>
    </Overlay>
  )
}

function Field({ label, name, placeholder, type = 'text', defaultValue }: { label: string; name: string; placeholder?: string; type?: string; defaultValue?: string }) {
  return (
    <div>
      <label className="t-label" style={{ display: 'block', marginBottom: 6 }}>{label}</label>
      <input name={name} type={type} placeholder={placeholder} className="input" defaultValue={defaultValue} style={{ width: '100%' }} />
    </div>
  )
}


// ── Helpers ───────────────────────────────────────────────────────────────

function mimeIcon(mime: string | null) {
  if (!mime) return '📄'
  if (mime === 'application/pdf') return '📕'
  if (mime.startsWith('image/'))  return '🖼'
  if (mime.includes('word') || mime.includes('document')) return '📝'
  return '📄'
}

function isPdf(mime: string | null)   { return mime === 'application/pdf' }
function isImage(mime: string | null) { return !!mime?.startsWith('image/') }
function isText(mime: string | null, name?: string | null) {
  if (mime === 'text/plain' || mime === 'text/markdown' || mime === 'text/csv') return true
  return !mime && /\.(txt|md|csv)$/i.test(name ?? '')
}

function formatSize(bytes: number) {
  if (bytes < 1024)           return `${bytes} o`
  if (bytes < 1024 * 1024)    return `${(bytes / 1024).toFixed(0)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

/** A reading kind (livre, magazine…) has FR + EN words (library.messages); the older kinds keep their labels. */
function kindLabel(kind: string, t?: (key: DictKey) => string) {
  if (t && isReadingKind(kind)) return t(`bk_kind_${kind}` as DictKey)
  return DOC_KINDS.find((k) => k.value === kind)?.label ?? kind
}

function SortInd({ k, current, dir }: { k: string; current: string; dir: 'asc' | 'desc' }) {
  if (k !== current) return <span style={{ opacity: 0.2, marginLeft: 4, fontSize: 11 }}>↕</span>
  return <span style={{ color: 'var(--ac)', marginLeft: 4, fontSize: 11 }}>{dir === 'asc' ? '↑' : '↓'}</span>
}
