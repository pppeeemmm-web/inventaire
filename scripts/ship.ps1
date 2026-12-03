<#
.SYNOPSIS
  Lean commit + push on main (owner 2026-11-16). One call: checks -> git add -A -> commit -> push.
.DESCRIPTION
  One writing session per checkout (CLAUDE.md), so everything in the tree belongs to the change: no WIP juggling.
  Nothing staged but commits ahead of origin -> just pushes them (a batch of local commits, one deploy).
  Prints the exact status word at the end: `committed locally` or `pushed to origin/main`.
.EXAMPLE
  & .\scripts\ship.ps1 -m "fix(atelier): ..."            # checks, commit, push
  & .\scripts\ship.ps1 -m "fix(atelier): ..." -NoPush    # checks, commit only (push later with: & .\scripts\ship.ps1)
  & .\scripts\ship.ps1                                     # push the local commits already made
  & .\scripts\ship.ps1 -NoWhatsNew                         # push feat/fix commits that have no team-facing effect
  feat/fix messages need a 'Flow:' line (readers checked) and a 'Pillars:' line (untouched | T-nnn) — refused otherwise.
#>
param(
  [string]$m = "",
  [switch]$NoPush,
  [switch]$NoChecks,
  [switch]$NoWhatsNew
)

$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot ".."))

function G { $out = & git.exe @args 2>&1; if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' ') failed:`n$($out -join "`n")" }; ($out | Out-String).Trim() }

if ((G branch --show-current) -ne "main") { throw "Refusing: not on main." }

$dirty = G status --porcelain
if ($dirty -and -not $m) { throw "Changes in the tree but no -m message." }
$willPush = -not $NoPush -and ($dirty -or (G rev-list --count origin/main..HEAD) -ne "0")

# What's new (owner GO 2026-11-18): a push carrying feat/fix commits must carry a lib/whats-new.ts change.
# Admin-only or internal changes (no team-facing effect) pass with -NoWhatsNew.
if ($willPush -and -not $NoWhatsNew) {
  $subjects = @((G log --format=%s origin/main..HEAD) -split "`r?`n" | Where-Object { $_ })
  if ($dirty) { $subjects += $m }
  $teamFacing = @($subjects | Where-Object { $_ -match '^(feat|fix)(\(|:|!)' })
  if ($teamFacing.Count) {
    $changed = @((G diff --name-only origin/main..HEAD) -split "`r?`n") + @((G status --porcelain) -split "`r?`n" | ForEach-Object { if ($_.Length -gt 3) { $_.Substring(3) } })
    if (-not ($changed -contains 'lib/whats-new.ts')) {
      throw "Refusing: $($teamFacing.Count) feat/fix commit(s) in this push but no lib/whats-new.ts change. Add the What's new item (FR + EN), or pass -NoWhatsNew for an admin-only / internal change.`n  $($teamFacing -join "`n  ")"
    }
  }
}

# Flow trace (owner GO 2026-11-18): every feat/fix commit message carries a `Flow:` line naming the readers
# checked (`Flow: none — copy only` is fine). Commits authored before the rule landed are exempt.
$flowSince = [DateTimeOffset]::Parse('2026-11-18T16:15:00+01:00')
if ($dirty -and $m -match '^(feat|fix)(\(|:|!)' -and $m -notmatch '(?m)^Flow:\s*\S') {
  throw "Refusing: feat/fix message without a 'Flow:' line (readers checked). Add e.g. 'Flow: actions.ts writer, Sales pivot, collector PDF updated' or 'Flow: none — copy only'."
}
if ($willPush) {
  $noFlow = @(((G log --format='%aI%x1f%h %s%x1f%B%x1e' origin/main..HEAD) -split [char]0x1e) | Where-Object { $_.Trim() } | ForEach-Object {
    $p = $_.Trim() -split [char]0x1f
    if ($p.Count -ge 3 -and [DateTimeOffset]::Parse($p[0]) -ge $flowSince -and $p[1] -match '^\w+ (feat|fix)(\(|:|!)' -and $p[2] -notmatch '(?m)^Flow:\s*\S') { $p[1] }
  })
  if ($noFlow.Count) {
    throw "Refusing: $($noFlow.Count) feat/fix commit(s) without a 'Flow:' line (readers checked). Amend the message (last commit: git commit --amend) before pushing:`n  $($noFlow -join "`n  ")"
  }
}

# Who built it (METHOD §5, PLAN step 2): feat/fix messages carry `By: lead`, `By: sonnet`, `By: haiku` or a mix
# (`By: lead+sonnet`). A count, not a judgement: the tally at push shows Pem how much the cheaper models did.
if ($dirty -and $m -match '^(feat|fix)(\(|:|!)' -and $m -notmatch '(?mi)^By:\s*(lead|sonnet|haiku)') {
  throw "Refusing: feat/fix message without a 'By:' line. Add 'By: lead', 'By: sonnet', 'By: haiku' or a mix ('By: lead+sonnet')."
}

# Pillars (Pem 2026-12-03, TODO legend): a small fix moves no pillar (no new table, door, trigger, read rule or
# link type), so the system stays sound and the big designs drop in later. feat/fix messages say so —
# `Pillars: untouched` — or name the S1 design (`Pillars: T-188`) the change belongs to.
if ($dirty -and $m -match '^(feat|fix)(\(|:|!)' -and $m -notmatch '(?mi)^Pillars:\s*(untouched|T-\d+)') {
  throw "Refusing: feat/fix message without a 'Pillars:' line. Add 'Pillars: untouched' (no new table / door / trigger / read rule / link type) or the S1 design it belongs to ('Pillars: T-188')."
}
# Case · cause · check (Pem 2026-12-03): a fix names the cause it fixed everywhere and the check that says if it comes back.
if ($dirty -and $m -match '^fix(\(|:|!)' -and ($m -notmatch '(?mi)^Cause:\s*\S' -or $m -notmatch '(?mi)^Check:\s*\S')) {
  throw "Refusing: fix message without 'Cause:' (the cause, fixed everywhere — not only the case seen) and 'Check:' (the check that says if it comes back: a spec, a live check, a PC-pass line) lines."
}

# Stamps (METHOD §3): `Closes: T-nnn` must name a line open in TODO; the line moves to DONE right after the commit.
if ($dirty -and $m -match '(?mi)^Closes:') {
  $env:TODO_CLOSES_MSG = $m  # through the environment: PowerShell before 7.3 mangles quotes in native arguments
  & node scripts/todo-stamp.mjs --check-closes
  if ($LASTEXITCODE -ne 0) { throw "Refusing: unknown or closed stamp in 'Closes:' (see above). Nothing committed." }
}

# No push state in the living docs (Pem 2026-11-29) — also with -NoChecks: docs-only commits are where it slips in.
if ($dirty -or $willPush) {
  $out = & node scripts/docs-status-check.mjs 2>&1
  if ($LASTEXITCODE -ne 0) { $out | Write-Host; throw "Check failed: docs:status:check" }
}

# Checks before any commit and before any push (landed worktree commits included), ~10 s.
if (-not $NoChecks -and ($dirty -or $willPush)) {
  foreach ($c in @("i18n:check", "atelier:chrome:check", "docs:routes:check", "principles:check", "typecheck", "lint")) {
    $out = & npm run -s $c 2>&1
    if ($LASTEXITCODE -ne 0) { $out | Select-Object -Last 30 | Write-Host; throw "Check failed: $c" }
  }
  Write-Host "Checks: i18n, chrome, routes in SITE_MAP, typecheck, lint passed"
}

# Live data checks (layer 3, Pem's choices 2026-11-18): before a push, read only, through the management
# token's read-only endpoint — work rules + order / payment / shipment integrity. Breaks are a warning and
# a check that cannot run prints a loud banner; neither ever blocks a push. Chains on the Docker copy: on demand.
if ($willPush) { & node scripts/checks/live-checks.mjs }

# Who can read what (owner 2026-11-30): unlike the data checks above, a break here STOPS the push — an open read rule,
# a visitor-readable table or column not in scripts/checks/access-allow.json, or an owner-run view. Read only.
if ($willPush) {
  & node scripts/checks/access-checks.mjs
  if ($LASTEXITCODE -ne 0) { throw "Access checks failed: who-can-read-what broke (see above). Nothing pushed." }
}

# The graph (G1, PLAN step 2): every live table that links two records is wired to the graph or listed with its reason
# in scripts/checks/graph-links.json. A new one that is neither STOPS the push. Read only.
if ($willPush) {
  & node scripts/checks/graph-links.mjs
  if ($LASTEXITCODE -ne 0) { throw "Graph check failed: a table links records outside the graph (see above). Nothing pushed." }
}

# Stamps closed in this push really left TODO, and who built it — the tally (a count, never a block).
if ($willPush) {
  $log = [System.Collections.Generic.List[object]]::new()  # a List: @(…) would unroll a single commit into its 3 strings
  foreach ($c in ((G log --format='%aI%x1f%h %s%x1f%B%x1e' origin/main..HEAD) -split [char]0x1e)) { if ($c.Trim()) { $log.Add([string[]]($c.Trim() -split [char]0x1f)) } }
  $todo = (Get-Content docs/TODO.md -Raw) + "`n" + (Get-Content docs/TODO_PARKED.md -Raw)  # open lines live in both files
  $stillOpen = @($log | Where-Object { $_.Count -ge 3 } | ForEach-Object { [regex]::Matches($_[2], '(?mi)^Closes:\s*(.+)$') } | ForEach-Object { [regex]::Matches($_.Groups[1].Value, 'T-\d+') } | ForEach-Object { $_.Value } | Where-Object { $todo -match "\[$_\]" })
  if ($stillOpen.Count) { throw "Refusing: closed in a commit but still open in TODO: $($stillOpen -join ', '). Run: node scripts/todo-stamp.mjs --close <that commit>, commit, push again." }
  $tally = [ordered]@{ lead = 0; sonnet = 0; haiku = 0; none = 0 }
  foreach ($p in $log) {
    if ($p.Count -lt 3 -or $p[1] -notmatch '^\w+ (feat|fix)(\(|:|!)') { continue }
    $by = [regex]::Match($p[2], '(?mi)^By:\s*(.+)$')
    if (-not $by.Success) { $tally.none++; continue }
    foreach ($w in @('lead', 'sonnet', 'haiku')) { if ($by.Groups[1].Value -match "(?i)\b$w\b") { $tally[$w]++ } }
  }
  Write-Host "By (feat/fix commits in this push): lead $($tally.lead) · sonnet $($tally.sonnet) · haiku $($tally.haiku) · none $($tally.none)"
}

if ($dirty) {

  G add -A | Out-Null
  $staged = @((G diff --cached --name-only) -split "`r?`n" | Where-Object { $_ })
  $bad = @($staged | Where-Object { $_ -match '(^|/)(\.next|node_modules|test-results|playwright-report)/' -or $_ -match 'tsbuildinfo$' })
  if ($bad.Count) { G reset -q | Out-Null; throw "Refusing: build artifacts staged: $($bad -join ', ')" }
  Write-Host "Staged ($($staged.Count)):"; $staged | ForEach-Object { Write-Host "  $_" }

  G commit -q -m $m | Out-Null

  # The commit closes its lines: TODO → DONE with its sha, in a docs commit of its own (a commit cannot name its own sha).
  if ($m -match '(?mi)^Closes:') {
    $closed = G rev-parse --short HEAD
    & node scripts/todo-stamp.mjs --close HEAD
    if ($LASTEXITCODE -ne 0) { throw "Closing the TODO lines of $closed failed; run: node scripts/todo-stamp.mjs --close $closed" }
    if (G status --porcelain -- docs/TODO.md docs/DONE.md) {
      G add docs/TODO.md docs/DONE.md | Out-Null
      $ids = (([regex]::Matches($m, '(?mi)^Closes:\s*(.+)$') | ForEach-Object { $_.Groups[1].Value }) -join ', ')
      G commit -q -m "docs: close $ids ($closed) — TODO → DONE" | Out-Null
    }
  }
}
elseif ($m) { throw "Nothing to commit." }

$head = G rev-parse --short HEAD
if ($NoPush) { Write-Host "committed locally $head"; exit 0 }

$ahead = G rev-list --count origin/main..HEAD
if ($ahead -eq "0") { Write-Host "Nothing to push: HEAD $head == origin/main"; exit 0 }

$before = G rev-parse origin/main
G push -q origin main | Out-Null
$remote = G rev-parse --short origin/main
if ($remote -ne $head) { throw "Push ran but origin/main ($remote) != HEAD ($head)." }
Write-Host "pushed to origin/main $head ($ahead commit(s)); working tree clean"

# Finished worktrees go after a push (Pem 01/12: « tidying should be automatic »): clean and already in main only;
# stress-live stays. Never fails the push.
try { & node scripts/worktrees-tidy.mjs } catch { Write-Host "Worktree tidy skipped ($_)" }

# Research notes carried by this push are filed in the Hub's Vault (Pem 2026-11-29, docs/archive/design/2026-11-29/ResearchEntries.md):
# one Vault document per note, shown on its day in the Journal stream. A failed filing says so and never fails the push.
$notes = @((G diff --name-only $before HEAD) -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^docs/agent/research/.+\.md$' -or $_ -match '^docs/design/\d{4}-\d{2}-\d{2}/(Survey_.+|PriceSurvey|ReversePricing)\.md$' } | Where-Object { Test-Path $_ })
if ($notes.Count) {
  try { & node scripts/research-file.mjs @notes; if ($LASTEXITCODE -ne 0) { Write-Host "RESEARCH NOTES NOT ALL FILED - run: node scripts/research-file.mjs $($notes -join ' ')" } }
  catch { Write-Host "RESEARCH NOTES NOT FILED ($_) - run: node scripts/research-file.mjs $($notes -join ' ')" }
}
