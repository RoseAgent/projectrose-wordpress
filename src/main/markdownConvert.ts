import { marked } from 'marked'
import TurndownService from 'turndown'

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  emDelimiter: '*'
})

export function mdToHtml(md: string): string {
  return marked.parse(md, { async: false }) as string
}

export function htmlToMd(html: string): string {
  return turndown.turndown(html ?? '')
}

export function detectGutenberg(html: string): boolean {
  return typeof html === 'string' && html.includes('<!-- wp:')
}
