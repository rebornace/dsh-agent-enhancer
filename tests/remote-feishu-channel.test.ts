import { describe, expect, it, vi } from 'vitest'
import { FeishuChannel } from '../src/host/remote/feishu/channel.ts'
import type { FeishuTransport } from '../src/host/remote/feishu/transport.ts'
import type { BindingStore } from '../src/host/remote/bindings.ts'
import type { RemoteController } from '../src/host/remote/controller.ts'

function channelWith(transport: Partial<FeishuTransport>, saved: { value?: unknown } = {}) {
  const credentials = {
    load: vi.fn(async () => saved.value),
    save: vi.fn(async (value: unknown) => { saved.value = value }),
    clear: vi.fn(async () => { saved.value = undefined }),
  }
  const channel = new FeishuChannel({
    capabilities: {
      buttons: true,
      editMessage: false,
      threads: false,
      media: 'image',
      markdown: false,
      maxChars: 1000,
      privateOnly: true,
    },
    credentials: credentials as never,
    bindings: { list: () => [] } as unknown as BindingStore,
    controller: {} as RemoteController,
    refresh: async () => 0,
    createTransport: () => transport as FeishuTransport,
  })
  return { channel, credentials, saved }
}

describe('FeishuChannel SDK prepare', () => {
  it('prepares the SDK before saving credentials', async () => {
    const order: string[] = []
    const { channel, credentials } = channelWith({
      prepare: vi.fn(async () => { order.push('prepare') }),
      validate: vi.fn(async () => {
        order.push('validate')
        return { name: 'DSH 助手' }
      }),
      start: vi.fn(async () => { order.push('start') }),
      stop: vi.fn(),
    })

    await expect(channel.connect('cli_abc', 'secret')).resolves.toEqual({ ok: true, name: 'DSH 助手' })
    expect(order.slice(0, 2)).toEqual(['validate', 'prepare'])
    expect(credentials.save).toHaveBeenCalledOnce()
  })

  it('does not save credentials when the SDK download fails', async () => {
    const { channel, credentials } = channelWith({
      prepare: vi.fn(async () => {
        throw new Error('暂时无法下载飞书组件')
      }),
      validate: vi.fn(async () => ({ name: 'DSH 助手' })),
      start: vi.fn(async () => {}),
      stop: vi.fn(),
    })

    await expect(channel.connect('cli_abc', 'secret')).resolves.toEqual({
      ok: false,
      error: '暂时无法下载飞书组件',
    })
    expect(credentials.save).not.toHaveBeenCalled()
  })
})
