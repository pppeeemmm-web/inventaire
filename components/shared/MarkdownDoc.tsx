'use client'

// A Markdown text shown as a formatted document (research notes — docs/archive/design/2026-11-29/ResearchEntries.md).
// The text is cut into blocks by `marked`'s lexer and drawn as React elements: no HTML string is ever injected, so a
// tag typed in a note shows as text. Links open in a new tab and only when they are http(s). A wide table scrolls
// inside its own frame; the page never widens.
import { Fragment, useMemo, type CSSProperties, type ReactNode } from 'react'
import { marked, type Token, type Tokens } from 'marked'

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }
const plain = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENT[m] ?? m)

const cell: CSSProperties = { textAlign: 'left', padding: '6px 10px', borderBottom: '1px solid var(--bd)', verticalAlign: 'top' }

function inline(tokens: Token[] | undefined): ReactNode {
  if (!tokens?.length) return null
  return tokens.map((tk, i) => {
    switch (tk.type) {
      case 'strong':
        return <strong key={i}>{inline((tk as Tokens.Strong).tokens)}</strong>
      case 'em':
        return <em key={i}>{inline((tk as Tokens.Em).tokens)}</em>
      case 'del':
        return <del key={i}>{inline((tk as Tokens.Del).tokens)}</del>
      case 'codespan':
        return <code key={i} style={{ fontSize: '0.92em', background: 'var(--bg2, rgba(127,127,127,.12))', padding: '1px 4px', borderRadius: 4, overflowWrap: 'anywhere' }}>{plain((tk as Tokens.Codespan).text)}</code>
      case 'br':
        return <br key={i} />
      case 'link': {
        const l = tk as Tokens.Link
        const body = inline(l.tokens) ?? plain(l.text)
        return /^https?:\/\//i.test(l.href) ? (
          <a key={i} href={l.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)', overflowWrap: 'anywhere' }}>{body}</a>
        ) : (
          <Fragment key={i}>{body}</Fragment>
        )
      }
      case 'image':
        return <Fragment key={i}>{plain((tk as Tokens.Image).text)}</Fragment>
      case 'text': {
        const x = tk as Tokens.Text
        return <Fragment key={i}>{x.tokens?.length ? inline(x.tokens) : plain(x.text)}</Fragment>
      }
      case 'escape':
        return <Fragment key={i}>{plain((tk as Tokens.Escape).text)}</Fragment>
      default:
        return <Fragment key={i}>{'raw' in tk ? String(tk.raw) : ''}</Fragment>
    }
  })
}

function blocks(tokens: Token[]): ReactNode {
  return tokens.map((tk, i) => {
    switch (tk.type) {
      case 'space':
        return null
      case 'heading': {
        const h = tk as Tokens.Heading
        if (h.depth <= 1) return <h3 key={i} className="serif" style={{ fontSize: 20, lineHeight: 1.25, margin: '4px 0 10px' }}>{inline(h.tokens)}</h3>
        if (h.depth === 2) return <h4 key={i} style={{ fontSize: 16, margin: '18px 0 6px' }}>{inline(h.tokens)}</h4>
        return <h5 key={i} style={{ fontSize: 14, margin: '14px 0 4px' }}>{inline(h.tokens)}</h5>
      }
      case 'paragraph':
        return <p key={i} style={{ margin: '0 0 10px' }}>{inline((tk as Tokens.Paragraph).tokens)}</p>
      case 'text': {
        const x = tk as Tokens.Text
        return <Fragment key={i}>{x.tokens?.length ? inline(x.tokens) : plain(x.text)}</Fragment>
      }
      case 'list': {
        const l = tk as Tokens.List
        const items = l.items.map((it, j) => <li key={j} style={{ margin: '0 0 4px' }}>{blocks(it.tokens)}</li>)
        const style: CSSProperties = { margin: '0 0 10px', paddingLeft: 22 }
        return l.ordered ? <ol key={i} start={Number(l.start) || 1} style={style}>{items}</ol> : <ul key={i} style={style}>{items}</ul>
      }
      case 'blockquote':
        return <blockquote key={i} style={{ margin: '0 0 10px', padding: '2px 0 2px 12px', borderLeft: '3px solid var(--bd)', color: 'var(--tx3)' }}>{blocks((tk as Tokens.Blockquote).tokens)}</blockquote>
      case 'code':
        return <pre key={i} style={{ margin: '0 0 10px', padding: 10, border: '1px solid var(--bd)', borderRadius: 8, overflowX: 'auto', fontSize: 13 }}>{(tk as Tokens.Code).text}</pre>
      case 'hr':
        return <hr key={i} style={{ border: 0, borderTop: '1px solid var(--bd)', margin: '14px 0' }} />
      case 'table': {
        const tb = tk as Tokens.Table
        return (
          <div key={i} data-testid="md-table" style={{ overflowX: 'auto', margin: '0 0 10px', border: '1px solid var(--bd)', borderRadius: 8 }}>
            <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%', minWidth: Math.min(720, 150 * tb.header.length) }}>
              <thead>
                <tr>{tb.header.map((c, j) => <th key={j} style={{ ...cell, color: 'var(--tx3)', fontWeight: 600 }}>{inline(c.tokens)}</th>)}</tr>
              </thead>
              <tbody>
                {tb.rows.map((r, j) => (
                  <tr key={j}>{r.map((c, k) => <td key={k} style={cell}>{inline(c.tokens)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
      default:
        // Raw HTML and anything unknown: shown as the text that was typed.
        return 'raw' in tk && String(tk.raw).trim() ? <p key={i} style={{ margin: '0 0 10px', overflowWrap: 'anywhere' }}>{String(tk.raw).trim()}</p> : null
    }
  })
}

export function MarkdownDoc({ markdown, testId }: { markdown: string; testId?: string }) {
  const tokens = useMemo(() => marked.lexer(markdown, { gfm: true }), [markdown])
  return (
    <div data-testid={testId} style={{ fontSize: 15, lineHeight: 1.55, overflowWrap: 'anywhere', minWidth: 0 }}>
      {blocks(tokens)}
    </div>
  )
}
