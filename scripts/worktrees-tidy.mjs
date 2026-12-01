#!/usr/bin/env node
// Removes finished worktrees (Pem 01/12: « tidying should be automatic »). Run by ship.ps1 after a push; by hand:
// `node scripts/worktrees-tidy.mjs` (`--dry` lists only).
// Finished = nothing uncommitted (a side session leaves its work uncommitted until landed, CLAUDE.md) and its HEAD
// already in local main. Kept: the main checkout and `stress-live` (the throwaway copy's runner, scripts/stress).
// Its node_modules junction is unlinked first (never the real folder), then `git worktree remove` without --force;
// its branch is deleted with `git branch -d` only when git agrees it is merged.
import { execFileSync } from 'node:child_process'
import { lstatSync, rmdirSync } from 'node:fs'
import path from 'node:path'

const dry = process.argv.includes('--dry')
const KEEP = new Set(['stress-live'])
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

const root = git(['rev-parse', '--show-toplevel'], process.cwd())
const blocks = git(['worktree', 'list', '--porcelain'], root).split(/\r?\n\r?\n/)
const removed = []
const kept = []
for (const b of blocks) {
  const wt = /^worktree (.+)$/m.exec(b)?.[1]
  if (!wt || path.resolve(wt) === path.resolve(root)) continue
  const name = path.basename(wt)
  const branch = /^branch refs\/heads\/(.+)$/m.exec(b)?.[1] ?? null
  if (KEEP.has(name)) continue
  if (/^prunable/m.test(b)) { if (!dry) git(['worktree', 'prune'], root); removed.push(`${name} (folder already gone)`); continue }
  let why = null
  try {
    if (git(['status', '--porcelain'], wt)) why = 'uncommitted work'
    else {
      try { git(['merge-base', '--is-ancestor', 'HEAD', 'main'], wt) } catch { why = 'commits not in main' }
    }
  } catch (e) { why = `unreadable (${String(e.message).split('\n')[0]})` }
  if (why) { kept.push(`${name}: ${why}`); continue }
  if (dry) { removed.push(`${name} (dry)`); continue }
  const nm = path.join(wt, 'node_modules')
  try { if (lstatSync(nm).isSymbolicLink()) rmdirSync(nm) } catch { /* no node_modules link */ }
  try {
    git(['worktree', 'remove', wt], root)
    let note = ''
    if (branch && branch !== 'main') {
      try { git(['branch', '-d', branch], root); note = `, branch ${branch} deleted` } catch { note = `, branch ${branch} kept (git: not merged)` }
    }
    removed.push(name + note)
  } catch (e) { kept.push(`${name}: git refused (${String(e.message).split('\n')[0]})`) }
}
if (removed.length) console.log(`Worktrees tidied: ${removed.join('; ')}`)
if (kept.length) console.log(`Worktrees kept: ${kept.join('; ')}`)
if (!removed.length && !kept.length) console.log('Worktrees: nothing to tidy')
