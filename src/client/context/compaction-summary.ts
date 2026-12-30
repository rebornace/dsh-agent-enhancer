import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    'compaction-summary': { readonly summaryMarkdown: string }
  }
}

export interface CompactionSummarySidebar {
  openContent(
    kind: 'compaction-summary',
    content: { readonly summaryMarkdown: string },
    options?: { readonly key?: string },
  ): void
}

/** Open the official sidebar Markdown viewer for a compaction summary. */
export function openCompactionSummaryTab(
  sidebarRight: CompactionSummarySidebar | undefined,
  sessionId: string,
  summarySeq: number,
  markdown: string,
): boolean {
  if (sidebarRight === undefined || typeof sidebarRight.openContent !== 'function') return false
  sidebarRight.openContent('compaction-summary', { summaryMarkdown: markdown }, {
    key: JSON.stringify([sessionId, summarySeq]),
  })
  return true
}
