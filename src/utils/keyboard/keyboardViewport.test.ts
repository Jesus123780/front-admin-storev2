import {
 isTextField, resolveKeyboard, revealField, watchKeyboard 
} from './keyboardViewport'

const box = (top: number, height: number): DOMRect =>
  ({ top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) })

describe('resolveKeyboard', () => {
  it('ignores browser bars', () => {
    expect(resolveKeyboard({ baseline: 800, layoutHeight: 800, viewport: { height: 740, offsetTop: 0, scale: 1 } }))
      .toEqual({ open: false, inset: 0 })
  })
  it('Android: the layout already shrank, no inset', () => {
    expect(resolveKeyboard({ baseline: 800, layoutHeight: 480, viewport: { height: 480, offsetTop: 0, scale: 1 } }))
      .toEqual({ open: true, inset: 0 })
  })
  it('iOS: the inset is what the keyboard still covers after the browser pans', () => {
    expect(resolveKeyboard({ baseline: 800, layoutHeight: 800, viewport: { height: 480, offsetTop: 100, scale: 1 } }))
      .toEqual({ open: true, inset: 220 })
  })
  it('does not take zoom for a keyboard', () => {
    expect(resolveKeyboard({ baseline: 800, layoutHeight: 800, viewport: { height: 400, offsetTop: 50, scale: 2 } }))
      .toEqual({ open: false, inset: 0 })
  })
  it('with zoom the pan is not subtracted from the inset', () => {
    expect(resolveKeyboard({ baseline: 800, layoutHeight: 800, viewport: { height: 200, offsetTop: 50, scale: 2 } }))
      .toEqual({ open: true, inset: 400 })
  })
})

describe('isTextField', () => {
  it('accepts only fields that open the keyboard', () => {
    const input = document.createElement('input')
    expect(isTextField(input)).toBe(true)
    input.readOnly = true
    expect(isTextField(input)).toBe(false)
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    expect(isTextField(checkbox)).toBe(false)
    expect(isTextField(document.createElement('textarea'))).toBe(true)
    expect(isTextField(null)).toBe(false)
  })
})

describe('with a page', () => {
  let viewport: EventTarget & { height: number, offsetTop: number, scale: number }
  let layoutHeight: number
  let scroller: HTMLElement
  let field: HTMLInputElement
  let stop: () => void
  const root = document.documentElement

  const setWindow = (name: 'innerWidth' | 'outerHeight', value: number): void => {
    Object.defineProperty(window, name, { configurable: true, writable: true, value })
  }
  const start = (): void => {
    stop = watchKeyboard()
    jest.advanceTimersByTime(50)
  }
  const resizeViewport = (height: number, wait = 300): void => {
    viewport.height = height
    viewport.dispatchEvent(new Event('resize'))
    jest.advanceTimersByTime(wait)
  }
  /** The layout shrinks with the visible area: Android keyboard or a smaller window. */
  const resizeLayout = (height: number, wait = 300): void => {
    layoutHeight = height
    viewport.height = height
    window.dispatchEvent(new Event('resize'))
    jest.advanceTimersByTime(wait)
  }

  beforeEach(() => {
    jest.useFakeTimers()
    stop = () => {}
    setWindow('innerWidth', 1024)
    setWindow('outerHeight', 900)
    layoutHeight = 800
    viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 })
    jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => layoutHeight)
    document.body.innerHTML = '<div id="s" style="overflow-y:auto"><input id="f"></div>'
    scroller = document.getElementById('s') as HTMLElement
    field = document.getElementById('f') as HTMLInputElement
    Object.defineProperty(scroller, 'scrollHeight', { value: 2000 })
    Object.defineProperty(scroller, 'clientHeight', { value: 400 })
    scroller.scrollTo = jest.fn()
    scroller.getBoundingClientRect = () => box(0, 400)
    field.getBoundingClientRect = () => box(700, 40)
  })
  afterEach(() => {
    stop()
    jest.restoreAllMocks()
    jest.useRealTimers()
    Reflect.deleteProperty(window, 'visualViewport')
    Reflect.deleteProperty(navigator, 'maxTouchPoints')
    Reflect.deleteProperty(document, 'elementFromPoint')
  })

  it('centers a hidden field and leaves a visible one alone', () => {
    revealField(field)
    expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 520 }))
    ;(scroller.scrollTo as jest.Mock).mockClear()
    field.getBoundingClientRect = () => box(100, 40)
    revealField(field)
    expect(scroller.scrollTo).not.toHaveBeenCalled()
  })

  it('marks the page while the keyboard is open and cleans up', () => {
    start()
    field.focus()
    viewport.height = 480
    viewport.dispatchEvent(new Event('resize'))
    jest.advanceTimersByTime(300)
    expect(root.dataset.keyboard).toBe('open')
    expect(root.style.getPropertyValue('--keyboard-inset')).toBe('320px')
    expect(scroller.scrollTo).toHaveBeenCalledTimes(1)

    // The person scrolls: the page does not fight back.
    viewport.dispatchEvent(new Event('scroll'))
    jest.advanceTimersByTime(300)
    expect(scroller.scrollTo).toHaveBeenCalledTimes(1)

    field.blur()
    jest.advanceTimersByTime(300)
    expect(root.dataset.keyboard).toBeUndefined()
    expect(root.style.getPropertyValue('--keyboard-inset')).toBe('')
  })

  it('does nothing without a touch screen', () => {
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 })
    stop = watchKeyboard()
    field.focus()
    viewport.height = 300
    viewport.dispatchEvent(new Event('resize'))
    jest.advanceTimersByTime(300)
    expect(document.documentElement.dataset.keyboard).toBeUndefined()
  })

  it('reveals again when the keyboard changes height or the field changes', () => {
    const other = document.createElement('input')
    other.getBoundingClientRect = () => box(900, 40)
    scroller.appendChild(other)
    start()
    field.focus()
    resizeViewport(480)
    expect(scroller.scrollTo).toHaveBeenCalledTimes(1)
    resizeViewport(440)
    expect(scroller.scrollTo).toHaveBeenCalledTimes(2)
    other.focus()
    jest.advanceTimersByTime(300)
    expect(scroller.scrollTo).toHaveBeenCalledTimes(3)
    expect(scroller.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 720 }))
  })

  it('zooming with the keyboard open is not a change of height', () => {
    start()
    field.focus()
    resizeViewport(480)
    viewport.scale = 2
    resizeViewport(240.5)
    expect(root.dataset.keyboard).toBe('open')
    expect(scroller.scrollTo).toHaveBeenCalledTimes(1)
  })

  it('notices a keyboard that grows little by little', () => {
    start()
    field.focus()
    resizeViewport(480)
    resizeViewport(478)
    expect(scroller.scrollTo).toHaveBeenCalledTimes(1)
    resizeViewport(476)
    expect(scroller.scrollTo).toHaveBeenCalledTimes(2)
  })

  it('Android: detects the keyboard by the smaller layout, also after closing and opening it', () => {
    jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile')
    start()
    for (let round = 1; round <= 2; round += 1) {
      field.focus()
      // Some browsers may report the smaller height here too.
      setWindow('outerHeight', 580)
      resizeLayout(480)
      expect(root.dataset.keyboard).toBe('open')
      expect(root.style.getPropertyValue('--keyboard-inset')).toBe('')
      expect(scroller.scrollTo).toHaveBeenCalledTimes(round)

      field.blur()
      jest.advanceTimersByTime(200)
      expect(root.dataset.keyboard).toBeUndefined()
      setWindow('outerHeight', 900)
      resizeLayout(800, 1000)
    }
  })

  it('iOS: announces each change of the inset once, already applied', () => {
    const seen: string[] = []
    const onResize = (): void => { seen.push(`${root.dataset.keyboard}:${root.style.getPropertyValue('--keyboard-inset')}`) }
    window.addEventListener('resize', onResize)
    start()
    field.focus()
    resizeViewport(480, 1000)
    expect(seen).toEqual(['open:320px'])
    viewport.dispatchEvent(new Event('scroll'))
    jest.advanceTimersByTime(1000)
    expect(seen).toHaveLength(1)
    field.blur()
    resizeViewport(800, 1000)
    expect(seen).toEqual(['open:320px', 'undefined:'])
    window.removeEventListener('resize', onResize)
  })

  it('Android: announces nothing, the browser already does', () => {
    const onResize = jest.fn()
    start()
    window.addEventListener('resize', onResize)
    field.focus()
    resizeLayout(480, 1000)
    expect(root.dataset.keyboard).toBe('open')
    field.blur()
    resizeLayout(800, 1000)
    // Only the two from the browser.
    expect(onResize).toHaveBeenCalledTimes(2)
    window.removeEventListener('resize', onResize)
  })

  it('Android: turning the phone with the keyboard open keeps it detected until it closes', () => {
    jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile')
    setWindow('innerWidth', 390)
    start()
    field.focus()
    resizeLayout(480)
    expect(root.dataset.keyboard).toBe('open')
    setWindow('innerWidth', 800)
    resizeLayout(150)
    expect(root.dataset.keyboard).toBe('open')
    // Closed with the field still focused.
    resizeLayout(330)
    expect(root.dataset.keyboard).toBeUndefined()
  })

  it('Android: turning the phone without keyboard is not a keyboard', () => {
    jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile')
    setWindow('innerWidth', 600)
    start()
    field.focus()
    jest.advanceTimersByTime(300)
    setWindow('innerWidth', 800)
    resizeLayout(450)
    expect(root.dataset.keyboard).toBeUndefined()
  })

  it('a narrower window with the keyboard open measures the page again', () => {
    start()
    field.focus()
    resizeViewport(480)
    expect(root.dataset.keyboard).toBe('open')
    setWindow('innerWidth', 700)
    resizeLayout(500)
    expect(root.dataset.keyboard).toBeUndefined()
  })

  it('Android: focusing again while the keyboard closes keeps the page height', () => {
    start()
    field.focus()
    resizeLayout(480)
    field.blur()
    // Just before the page height is measured again.
    jest.advanceTimersByTime(580)
    field.focus()
    jest.advanceTimersByTime(1000)
    expect(root.dataset.keyboard).toBe('open')
  })

  it('a shorter window with a focused field is not a keyboard', () => {
    start()
    field.focus()
    jest.advanceTimersByTime(300)
    setWindow('outerHeight', 700)
    resizeLayout(600)
    expect(root.dataset.keyboard).toBeUndefined()
    // A keyboard on that window still is.
    resizeViewport(300)
    expect(root.dataset.keyboard).toBe('open')
    expect(root.style.getPropertyValue('--keyboard-inset')).toBe('300px')
    // The window size was already taken into account: a smaller layout is a keyboard again.
    resizeViewport(600)
    resizeLayout(300)
    expect(root.dataset.keyboard).toBe('open')
  })

  it('a page that got shorter before focusing is not a keyboard', () => {
    start()
    resizeLayout(600, 1000)
    field.focus()
    jest.advanceTimersByTime(300)
    expect(root.dataset.keyboard).toBeUndefined()
  })

  it('measures the page height again when the width changes', () => {
    start()
    field.focus()
    jest.advanceTimersByTime(300)
    setWindow('innerWidth', 1300)
    resizeLayout(500)
    expect(root.dataset.keyboard).toBeUndefined()
    resizeLayout(300)
    expect(root.dataset.keyboard).toBe('open')
  })

  it('cleans up with the keyboard open and stops listening', () => {
    const children = document.body.childElementCount
    start()
    expect(document.body.childElementCount).toBe(children + 1)
    field.focus()
    resizeViewport(480)
    expect(root.dataset.keyboard).toBe('open')
    stop()
    const expectClean = (): void => {
      expect(root.dataset.keyboard).toBeUndefined()
      expect(root.style.getPropertyValue('--keyboard-inset')).toBe('')
      expect(document.body.childElementCount).toBe(children)
    }
    expectClean()
    expect(jest.getTimerCount()).toBe(0)
    const request = jest.spyOn(window, 'requestAnimationFrame')
    viewport.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    field.blur()
    field.focus()
    resizeViewport(400, 1000)
    expect(request).not.toHaveBeenCalled()
    expectClean()
  })

  it('leaves no pending measure when it stops without a focused field', () => {
    start()
    expect(jest.getTimerCount()).toBe(1)
    stop()
    expect(jest.getTimerCount()).toBe(0)
  })

  it('scrolls the window only when no fixed layer holds the field', () => {
    window.scrollBy = jest.fn()
    scroller.style.overflowY = 'visible'
    viewport.height = 480
    revealField(field)
    expect(window.scrollBy).toHaveBeenCalledTimes(1)
    expect(window.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 480 }))

    ;(window.scrollBy as jest.Mock).mockClear()
    scroller.style.position = 'fixed'
    revealField(field)
    expect(window.scrollBy).not.toHaveBeenCalled()
  })

  it('moves a field covered by a bar, not one covered by its own label', () => {
    field.getBoundingClientRect = () => box(300, 40)
    const bar = document.createElement('div')
    const elementFromPoint = jest.fn((): Element => bar)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: elementFromPoint })
    revealField(field)
    expect(elementFromPoint).toHaveBeenCalledWith(150, 320)
    expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 120 }))

    ;(scroller.scrollTo as jest.Mock).mockClear()
    elementFromPoint.mockReturnValue(scroller)
    revealField(field)
    elementFromPoint.mockReturnValue(field)
    revealField(field)
    elementFromPoint.mockReturnValue(field.appendChild(document.createElement('span')))
    revealField(field)
    expect(scroller.scrollTo).not.toHaveBeenCalled()
  })

  it('shows the start of a field taller than the free area', () => {
    field.getBoundingClientRect = () => box(700, 600)
    viewport.height = 480
    revealField(field)
    expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 692 }))

    window.scrollBy = jest.fn()
    scroller.style.overflowY = 'visible'
    revealField(field)
    expect(window.scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 692 }))
  })

  describe('nested scrollers', () => {
    let outer: HTMLElement
    beforeEach(() => {
      outer = document.createElement('div')
      outer.style.overflowY = 'auto'
      document.body.appendChild(outer)
      outer.appendChild(scroller)
      Object.defineProperty(outer, 'scrollHeight', { value: 3000 })
      Object.defineProperty(outer, 'clientHeight', { value: 800 })
      outer.getBoundingClientRect = () => box(0, 800)
      outer.scrollTo = jest.fn()
      window.scrollBy = jest.fn()
      viewport.height = 480
      scroller.getBoundingClientRect = () => box(500, 400)
    })

    it('keeps the field inside its own box and moves the box above the keyboard', () => {
      field.getBoundingClientRect = () => box(700, 40)
      revealField(field)
      // Inner: up to the top edge of its box (700 - 500 - 8). Outer: from 508 to the center of the free area (220).
      expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 192 }))
      expect(outer.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 288 }))
      expect(window.scrollBy).not.toHaveBeenCalled()
    })

    it('brings into its box a field that is already at the right height', () => {
      scroller.scrollTop = 600
      field.getBoundingClientRect = () => box(220, 40)
      revealField(field)
      expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 312 }))
      expect(outer.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 288 }))
    })

    it('stops a field at the bottom edge of a box that is above the screen', () => {
      field.getBoundingClientRect = () => box(1500, 40)
      scroller.getBoundingClientRect = () => box(-600, 400)
      outer.scrollTop = 1000
      revealField(field)
      // The inner one is at its limit (2000 - 400); without room to reach the box it goes as far as it can.
      expect(scroller.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 1600 }))

      field.getBoundingClientRect = () => box(-100, 40)
      revealField(field)
      // Bottom edge of the box: -200 - 8 - 40 = -248, moved 148. Outer: from -248 to 220.
      expect(scroller.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 148 }))
      expect(outer.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ top: 532 }))
    })
  })
})
