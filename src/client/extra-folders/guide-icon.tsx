import type { IconProps } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { GuideArtworkFiles } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Same guide glyph family as official 工作区文件 (`GuideArtworkFiles`). */
export function ExtraFoldersGuideIcon(props: IconProps) {
  return <GuideArtworkFiles {...props} />
}
