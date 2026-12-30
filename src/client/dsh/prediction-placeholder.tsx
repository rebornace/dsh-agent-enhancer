import { useLayoutEffect, useRef } from 'react'

const COMPOSER_FLOOR = 36
const COMPOSER_PAD = 12

/** Official empty-composer placeholder for the current next-prompt suggestion. */
export function PredictionPlaceholder(props: { readonly matched: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (node === null) return
    const placeholder = node.closest('[data-composer-placeholder]')
    const input = placeholder?.previousElementSibling
    if (!(input instanceof HTMLElement)) return

    const sync = () => {
      const needed = Math.ceil(node.getBoundingClientRect().height) + COMPOSER_PAD
      input.style.minHeight = `${Math.max(COMPOSER_FLOOR, needed)}px`
    }
    sync()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync)
    observer?.observe(node)
    return () => {
      observer?.disconnect()
      input.style.minHeight = ''
    }
  }, [props.matched])

  return <span ref={ref} data-agent-enhancer-prediction="">{props.matched}</span>
}
