import { describe, expect, it } from 'vitest'
import { PendingDesktopNotifyStore } from '../src/host/run-alerts/pending-notify.ts'
import { queueDesktopNotifyIfUnshown } from '../src/host/run-alerts/desktop-notify.ts'

describe('PendingDesktopNotifyStore', () => {
  it('hands off one notice at a time', () => {
    const store = new PendingDesktopNotifyStore()
    store.enqueue({ title: 'A', body: 'first', tag: 'a' })
    store.enqueue({ title: 'B', body: 'second', tag: 'b' })
    expect(store.take()).toEqual({ title: 'A', body: 'first', tag: 'a' })
    expect(store.take()).toEqual({ title: 'B', body: 'second', tag: 'b' })
    expect(store.take()).toBeNull()
  })

  it('drops the oldest notice when the queue is full', () => {
    const store = new PendingDesktopNotifyStore(2)
    store.enqueue({ title: 'A', body: '1', tag: 'a' })
    store.enqueue({ title: 'B', body: '2', tag: 'b' })
    store.enqueue({ title: 'C', body: '3', tag: 'c' })
    expect(store.take()?.title).toBe('B')
    expect(store.take()?.title).toBe('C')
    expect(store.take()).toBeNull()
  })
})

describe('queueDesktopNotifyIfUnshown', () => {
  it('queues a host-only notice when the OS channel cannot show it', async () => {
    const store = new PendingDesktopNotifyStore()
    await queueDesktopNotifyIfUnshown(
      { title: '微信远程推送可能收不到', body: '请给机器人发一条消息。', tag: 'remote-wechat-stale' },
      store,
      async () => ({ shown: false, channel: 'none', interactive: false }),
    )
    expect(store.take()).toEqual({
      title: '微信远程推送可能收不到',
      body: '请给机器人发一条消息。',
      tag: 'remote-wechat-stale',
    })
  })

  it('does not queue when the host already posted the OS notice', async () => {
    const store = new PendingDesktopNotifyStore()
    await queueDesktopNotifyIfUnshown(
      { title: '微信远程推送可能收不到', body: '请给机器人发一条消息。', tag: 'remote-wechat-stale' },
      store,
      async () => ({ shown: true, channel: 'electron', interactive: false }),
    )
    expect(store.take()).toBeNull()
  })
})
