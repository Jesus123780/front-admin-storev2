import { EventEmitter } from 'node:events'

import { createWindowReloader, isAbortedNavigation } from './windowReloader'

/** WebContents stand-in: loading state and lifecycle events. */
class FakeContents extends EventEmitter {
  loading = false
  destroyed = false
  reloads = 0
  isDestroyed = () => this.destroyed
  isLoading = () => this.loading
  reload = () => {
    this.reloads++
    this.loading = true
  }

  finishLoad () {
    this.loading = false
    this.emit('did-stop-loading')
  }
}

describe('window reloader (backend ready during the first page load)', () => {
  it('defers the reload while the first document loads and applies it once', () => {
    const contents = new FakeContents()
    contents.loading = true
    const reloader = createWindowReloader(contents)
    reloader.request()
    reloader.request()
    expect(contents.reloads).toBe(0)
    expect(reloader.pending()).toBe(true)
    contents.finishLoad()
    expect(contents.reloads).toBe(1)
    // The reload's own load does not trigger another one (no loop).
    contents.finishLoad()
    expect(contents.reloads).toBe(1)
    expect(reloader.pending()).toBe(false)
  })

  it('reloads right away when the page is idle', () => {
    const contents = new FakeContents()
    createWindowReloader(contents).request()
    expect(contents.reloads).toBe(1)
  })

  it('keeps the update when the load fails (did-stop-loading also fires)', () => {
    const contents = new FakeContents()
    contents.loading = true
    const reloader = createWindowReloader(contents)
    reloader.request()
    contents.finishLoad()
    expect(contents.reloads).toBe(1)
  })

  it('never touches a destroyed window', () => {
    const contents = new FakeContents()
    contents.loading = true
    const reloader = createWindowReloader(contents)
    reloader.request()
    contents.destroyed = true
    contents.emit('destroyed')
    contents.finishLoad()
    reloader.request()
    expect(contents.reloads).toBe(0)
  })

  it('does not reload during shutdown', () => {
    const contents = new FakeContents()
    let quitting = false
    const reloader = createWindowReloader(contents, () => !quitting)
    contents.loading = true
    reloader.request()
    quitting = true
    contents.finishLoad()
    reloader.request()
    expect(contents.reloads).toBe(0)
  })

  it('tells a replaced navigation (ERR_ABORTED) from a real load error', () => {
    expect(isAbortedNavigation(Object.assign(new Error('x'), { code: 'ERR_ABORTED', errno: -3 }))).toBe(true)
    expect(isAbortedNavigation(Object.assign(new Error('x'), { code: 'ERR_CONNECTION_REFUSED', errno: -102 }))).toBe(false)
    expect(isAbortedNavigation(undefined)).toBe(false)
  })
})
