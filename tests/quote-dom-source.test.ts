// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { isDomQuoteSource } from '../src/client/quote/dom-source.ts'

function el(html: string): Element {
  const host = document.createElement('div')
  host.innerHTML = html
  document.body.append(host)
  return host.firstElementChild!
}

describe('quote DOM source', () => {
  it('admits official document previews and the read-only code viewer', () => {
    expect(isDomQuoteSource(el('<div data-textpreview-content><p>hello</p></div>').querySelector('p'))).toBe(true)
    expect(isDomQuoteSource(el('<div data-code-viewer><div class="cm-content">code</div></div>').querySelector('.cm-content'))).toBe(true)
  })

  it('admits the official CodeMirror edit surface while keeping its toolbar out', () => {
    const editor = el('<div data-code-viewer data-code-viewer-editing><div class="cm-content" contenteditable="true">code</div><button>Save</button></div>')
    expect(isDomQuoteSource(editor.querySelector('.cm-content'))).toBe(true)
    expect(isDomQuoteSource(editor.querySelector('button'))).toBe(false)
  })

  it('never feeds the composer or chat transcript into the external quote host', () => {
    const composer = el('<div data-composer-card><div data-composer-input contenteditable="true">draft</div></div>')
    expect(isDomQuoteSource(composer.querySelector('[data-composer-input]'))).toBe(false)
    const chat = el('<div data-text-interaction-surface><p>message</p></div>')
    expect(isDomQuoteSource(chat.querySelector('p'))).toBe(false)
  })
})
