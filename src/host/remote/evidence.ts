/**
 * Failure evidence pushed to paired remote chats when `browser_collect`
 * stops with no rows, a page error, or failed pages. Channel-neutral text is
 * always sent; Telegram / Feishu also receive the screenshot itself.
 */

import type { CollectEvidenceInput } from '../browser-agent/collect.ts'

export type { CollectEvidenceInput }

export interface CollectEvidenceImage {
  readonly mime: string
  readonly base64: string
}

export type EvidenceImageNote = 'attached' | 'text-only' | 'unavailable'

function clip(value: string, max: number): string {
  const text = value.trim()
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

function reasonLabel(stopReason: string): string {
  switch (stopReason) {
    case 'empty':
      return '没有匹配到条目（可能未登录、遇到验证码，或选择器失效）'
    case 'page-error':
      return '页面加载失败'
    case 'error':
      return '采集出错'
    default:
      return stopReason
  }
}

/** Compact Chinese summary; URLs/titles/errors are clipped, never logged. */
export function formatCollectEvidence(
  input: CollectEvidenceInput,
  imageNote: EvidenceImageNote,
): string {
  const lines = ['【浏览器采集未完成】', `原因：${reasonLabel(input.stopReason)}`]
  if (input.recipe !== undefined && input.recipe.trim() !== '') {
    lines.push(`配方：${clip(input.recipe, 120)}`)
  }
  if (input.title.trim() !== '') lines.push(`标题：${clip(input.title, 200)}`)
  if (input.url.trim() !== '') lines.push(`网址：${clip(input.url, 500)}`)
  const failed = input.failedPages ?? 0
  lines.push(`结果：${input.rows} 条 / ${input.pages} 页${failed > 0 ? `，失败页 ${failed}` : ''}`)
  if (input.error !== undefined && input.error.trim() !== '') {
    lines.push(`错误：${clip(input.error, 300)}`)
  }
  if (imageNote === 'attached') {
    lines.push('截图见下一条。')
  } else if (imageNote === 'text-only') {
    lines.push('当前渠道只支持文字，截图请在电脑查看。')
  } else {
    lines.push('截图未能获取，请在电脑查看页面。')
  }
  return lines.join('\n')
}
