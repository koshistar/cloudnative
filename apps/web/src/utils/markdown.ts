import { marked } from 'marked'
import DOMPurify from 'dompurify'

// marked 基础配置：允许表格与换行
marked.setOptions({
  gfm: true,
  breaks: true
})

/**
 * Markdown -> 安全 HTML
 * 先渲染再经 DOMPurify 净化，避免日报内容注入脚本
 */
export function renderMarkdown(markdown: string): string {
  if (!markdown) return ''
  const raw = marked.parse(markdown, { async: false }) as string
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: ['style', 'iframe', 'form', 'input'],
    FORBID_ATTR: ['style', 'onerror', 'onload']
  })
}
