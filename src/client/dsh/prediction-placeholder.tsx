/** Official empty-composer placeholder for the current next-prompt suggestion. */
export function PredictionPlaceholder(props: { readonly matched: string }) {
  return <span data-agent-enhancer-prediction="">{props.matched}</span>
}
