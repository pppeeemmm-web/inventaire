#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { supabaseAdmin } from './supabase-admin.mjs'
import { embedText, isOllamaConnectionError } from './ollama-client.mjs'
import { ensureOllamaRunning } from './ensure-ollama.mjs'
import {
  BATCH_SIZE,
  EMBEDDING_MODEL,
  JOURNAL_LINK_CAP,
  JOURNAL_LINK_CAP_DAYS,
  JOURNAL_LINK_K,
  JOURNAL_LINK_MARGIN,
  JOURNAL_LINK_MIN,
  JOURNAL_LINK_Z,
  JOURNAL_NAMES_ALSO,
  JOURNAL_NAMES_LIMIT,
  JOURNAL_NAMES_ON,
  JOURNAL_NAMES_SINCE,
  MAX_EMBEDDING_ATTEMPTS,
  STUCK_EMBEDDING_MINUTES,
} from './config.mjs'

const args = process.argv.slice(2)
const once = args.includes('--once')
const watch = args.includes('--watch')
/** Run passes until a pass embeds nothing, then exit (Overview "Run indexing" button). */
const drain = args.includes('--drain')
const audit = args.includes('--audit')
const reembedAll = args.includes('--reembed-all')
const limitArg = args.find((a) => a.startsWith('--limit='))
const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : null

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function truncateErr(msg) {
  return String(msg).slice(0, 500)
}

async function resetStuckEmbedding(supabase) {
  const cutoff = new Date(Date.now() - STUCK_EMBEDDING_MINUTES * 60_000).toISOString()
  const { error } = await supabase
    .from('nodes')
    .update({ embedding_status: 'pending' })
    .eq('embedding_status', 'embedding')
    .lt('embedding_dirty_at', cutoff)
  if (error) console.warn('[embed-worker] reset stuck:', error.message)
}

async function fetchPendingBatch(supabase, n) {
  const { data, error } = await supabase
    .from('nodes')
    .select('node_id, node_type, source_pk, embedding_status, embedding_text_hash, embedding_attempts')
    .in('embedding_status', ['pending', 'error'])
    .order('created_at', { ascending: true })
    .limit(n)
  if (error) throw new Error(error.message)
  return data ?? []
}

async function processNode(supabase, row) {
  const nodeId = row.node_id
  const { data: text, error: textErr } = await supabase.rpc('node_search_text', { p_node_id: nodeId })
  if (textErr) throw new Error(textErr.message)

  if (!text || !String(text).trim()) {
    await supabase
      .from('nodes')
      .update({
        embedding_status: 'skipped',
        // No text any more (hidden, placeholder, a correction folded into its entry): drop the old vector so
        // it no longer feeds suggestions or search (flow review 2026-11-23).
        embedding: null,
        embedding_text_hash: null,
        embedding_error: null,
        embedded_at: new Date().toISOString(),
      })
      .eq('node_id', nodeId)
    return 'skipped'
  }

  const hash = sha256(String(text))
  if (row.embedding_status === 'ok' && row.embedding_text_hash === hash) {
    return 'unchanged'
  }

  const { error: lockErr } = await supabase
    .from('nodes')
    .update({ embedding_status: 'embedding', embedding_dirty_at: new Date().toISOString() })
    .eq('node_id', nodeId)
  if (lockErr) throw new Error(lockErr.message)

  const vector = await embedText(String(text))

  // The vector lives on the node row (pgvector, supabase/sql/semantic_search_pgvector.sql).
  const { error: okErr } = await supabase
    .from('nodes')
    .update({
      embedding: `[${vector.join(',')}]`,
      embedding_status: 'ok',
      embedding_text_hash: hash,
      embedding_model: EMBEDDING_MODEL,
      embedded_at: new Date().toISOString(),
      embedding_error: null,
    })
    .eq('node_id', nodeId)
  if (okErr) throw new Error(okErr.message)
  return 'ok'
}

async function failNode(supabase, row, err, { ollamaDown = false } = {}) {
  if (ollamaDown) return
  const attempts = (row.embedding_attempts ?? 0) + 1
  const status = attempts >= MAX_EMBEDDING_ATTEMPTS ? 'error' : 'pending'
  await supabase
    .from('nodes')
    .update({
      embedding_status: status,
      embedding_attempts: attempts,
      embedding_error: truncateErr(err?.message ?? err),
    })
    .eq('node_id', row.node_id)
}

async function drainPendingQueries(supabase) {
  const { data, error } = await supabase
    .from('pending_query_embeddings')
    .select('id, query_norm')
    .order('created_at', { ascending: true })
    .limit(BATCH_SIZE)
  if (error) throw new Error(error.message)
  if (!data?.length) return 0

  let ok = 0
  for (const row of data) {
    try {
      const vector = await embedText(row.query_norm)
      const { error: cacheErr } = await supabase.from('query_embedding_cache').upsert({
        query_norm: row.query_norm,
        vector,
        model: EMBEDDING_MODEL,
      })
      if (cacheErr) throw new Error(cacheErr.message)
      const { error: delErr } = await supabase
        .from('pending_query_embeddings')
        .delete()
        .eq('id', row.id)
      if (delErr) throw new Error(delErr.message)
      ok += 1
      console.log(`[embed-worker] query cached: ${row.query_norm.slice(0, 40)}`)
    } catch (err) {
      if (isOllamaConnectionError(err)) throw err
      console.error(`[embed-worker] pending query ${row.query_norm}:`, err.message)
    }
  }
  return ok
}

/**
 * Journal entries embedded since the last pass → AI link proposals (supabase/sql/journal_link_hubs.sql).
 * The SQL (p_z / p_cap / p_cap_days) must be live before these arguments are sent; until then the call is refused,
 * logged below, and no line is proposed (lines keep waiting: `ai_links_at` stays null).
 */
async function proposeJournalLinks(supabase) {
  // Thresholds from config.mjs (Kaizen #95 rule): the SQL defaults (3 / 0.60 / 0.03) were too loud.
  const { data, error } = await supabase.rpc('journal_propose_links', {
    p_k: JOURNAL_LINK_K,
    p_min: JOURNAL_LINK_MIN,
    p_margin: JOURNAL_LINK_MARGIN,
    p_z: JOURNAL_LINK_Z,
    p_cap: JOURNAL_LINK_CAP,
    p_cap_days: JOURNAL_LINK_CAP_DAYS,
  })
  if (error) {
    // Function absent before the migration: say so once per pass, never fail the worker.
    console.error('[embed-worker] journal link proposals:', error.message)
    return
  }
  if (data) console.log(`[embed-worker] journal link proposals: ${data} entries looked at`)
}

/**
 * Names in Journal lines → proposed links (journal_name_links.sql, Kaizen #69). Needs no Ollama, so it runs first in
 * the pass; off until JOURNAL_NAMES=on (config.mjs). A failure is logged and the pass goes on.
 */
async function proposeNameLinks(supabase) {
  if (!JOURNAL_NAMES_ON) return
  const { data, error } = await supabase.rpc('journal_propose_name_links', {
    p_limit: JOURNAL_NAMES_LIMIT,
    p_dry: false,
    p_since: JOURNAL_NAMES_SINCE,
    p_also: JOURNAL_NAMES_ALSO,
  })
  if (error) {
    console.error('[embed-worker] journal name proposals:', error.message)
    return
  }
  if (data?.lines) console.log(`[embed-worker] journal name proposals: ${data.lines} lines read, ${data.proposed} proposed`)
}

async function runPass(supabase) {
  await proposeNameLinks(supabase)
  await resetStuckEmbedding(supabase)

  const queries = await drainPendingQueries(supabase)
  if (queries) console.log(`[embed-worker] pending queries cached: ${queries}`)
  await proposeJournalLinks(supabase)

  const batchSize = limit && Number.isFinite(limit) ? Math.min(limit, BATCH_SIZE) : BATCH_SIZE
  const pending = await fetchPendingBatch(supabase, batchSize)
  if (!pending.length) return 0

  let ok = 0
  for (const row of pending) {
    try {
      const r = await processNode(supabase, row)
      if (r === 'ok') ok += 1
      console.log(`[embed-worker] ${row.node_type}:${row.source_pk} → ${r}`)
    } catch (err) {
      if (isOllamaConnectionError(err)) {
        console.error('[embed-worker] Ollama unavailable — leaving queue pending')
        throw err
      }
      console.error(`[embed-worker] ${row.node_id}:`, err.message)
      await failNode(supabase, row, err)
    }
  }
  return ok
}

/** Vectors live on their node rows, so orphans cannot exist; report what is still unsearchable. */
async function runAudit(supabase) {
  const { data, error } = await supabase
    .from('nodes')
    .select('embedding_status')
    .or('embedding.is.null,embedding_status.neq.ok')
  if (error) throw new Error(error.message)
  const counts = {}
  for (const r of data ?? []) counts[r.embedding_status] = (counts[r.embedding_status] ?? 0) + 1
  console.log('[embed-worker] audit: nodes without a usable vector', counts)
}

async function runReembedAll(supabase) {
  const { error } = await supabase
    .from('nodes')
    .update({ embedding_status: 'pending', embedding_dirty_at: new Date().toISOString() })
    .neq('embedding_status', 'pending')
  if (error) throw new Error(error.message)
  console.log('[embed-worker] all nodes marked pending')
}

async function main() {
  // The name pass needs no Ollama: it runs first, so a model that will not start never blocks it (Kaizen #69).
  if (JOURNAL_NAMES_ON && !audit && !reembedAll) await proposeNameLinks(supabaseAdmin())
  await ensureOllamaRunning()
  const supabase = supabaseAdmin()

  if (reembedAll) {
    await runReembedAll(supabase)
    if (!once && !watch && !audit) return
  }

  if (audit) {
    await runAudit(supabase)
    return
  }

  if (watch) {
    let ollamaWarned = false
    for (;;) {
      try {
        const n = await runPass(supabase)
        ollamaWarned = false
        if (n === 0) {
          await new Promise((r) => setTimeout(r, 60_000))
        }
      } catch (err) {
        if (isOllamaConnectionError(err)) {
          try {
            await ensureOllamaRunning()
            continue
          } catch (ensureErr) {
            if (!ollamaWarned) {
              console.error('[embed-worker] Ollama unavailable —', ensureErr.message)
              ollamaWarned = true
            }
          }
          await new Promise((r) => setTimeout(r, 60_000))
          continue
        }
        throw err
      }
    }
  }

  if (drain) {
    let total = 0
    for (;;) {
      const n = await runPass(supabase)
      total += n
      if (n === 0) break
    }
    console.log(`[embed-worker] drained: ${total} embedded`)
    return
  }

  const n = await runPass(supabase)
  console.log(`[embed-worker] done: ${n} embedded`)
}

main().catch((err) => {
  console.error('[embed-worker] fatal:', err)
  process.exit(1)
})
