import { describe, expect, it } from 'vitest'
import { remoteInfo } from '../src/host/rpc.ts'
import { clientRemoteInfo } from '../src/client/remote.ts'

describe('run alert desktop-notify RPC', () => {
  it('registers runAlertTakeDesktopNotify on host and client', () => {
    const hostMethods = remoteInfo.descriptors.map(entry => entry.method)
    const clientMethods = clientRemoteInfo.descriptors.map(entry => entry.method)
    expect(hostMethods).toContain('runAlertTakeDesktopNotify')
    expect(clientMethods).toContain('runAlertTakeDesktopNotify')
  })
})
