// dev-comments' layer on the page (served by dev-comments.mjs, never part of the project): a Comment
// button (always bottom left), a pick of any element or a selection of words, a pen to draw on the page, a T to edit
// a text in place, a box to
// write in, pins on what's waiting, each one a thread with Claude. Made for writing in peace, dictated or typed: no id anywhere, one layer only, Enter sends but
// never mid-composition, a draft that survives a reload, and nothing on the page moves while the
// reviewer writes: no pin redrawn, no answer filled in, no toast, no reload (the proxy also holds the dev
// server's hot updates meanwhile), so a reload never takes the box away mid-sentence.
// The box itself and the live-reading pill are frames from the proxy's other port (frame.js), out of reach of the
// page's scripts; this part only picks, places them, and tells the box what was picked. It writes nothing.
;(() => {
  const CONFIG = __DEV_COMMENTS_CONFIG__
  // Never inside a frame: another page could frame this one and steer a click onto Delete.
  if (window.top !== window) return
  if (window.__devComments) return
  window.__devComments = true

  const API = CONFIG.prefix
  // The agent's name, as the proxy was told (--agent).
  const AGENT = CONFIG.agent || 'Your agent'
  const asked = AGENT === 'Your agent' ? 'your agent' : AGENT
  const DRAFT = 'dev-comments:draft'
  const C = { ink: '#1f2328', muted: '#59636e', line: '#d8dee4', paper: '#ffffff', you: '#1f2328', claude: '#2563eb', working: '#1a7f37', warn: '#cf222e', pen: '#e11d48' }
  // The comment box's origin: the same name as this page at the proxy's frame port (null: not served at this address;
  // missing: a proxy older than the frame).
  const FRAME = CONFIG.frame ? `${location.protocol}//${CONFIG.frame}` : null
  // Where the open box was opened and on what (no text: that stays in the frame), so a reload can open it again.
  const storage = {
    get: () => {
      try { return JSON.parse(sessionStorage.getItem(DRAFT) || 'null') } catch { return null }
    },
    set: (value) => {
      try { value ? sessionStorage.setItem(DRAFT, JSON.stringify(value)) : sessionStorage.removeItem(DRAFT) } catch {}
    },
  }

  // --- What the reviewer picked ---------------------------------------------------------------------------
  const duplicateIds = () => {
    const seen = new Map()
    for (const el of document.querySelectorAll('[id]')) seen.set(el.id, (seen.get(el.id) || 0) + 1)
    return [...seen].filter(([, n]) => n > 1).map(([id]) => id)
  }
  const selectorOf = (el) => {
    const parts = []
    for (let at = el; at && at !== document.body && parts.length < 8; at = at.parentElement) {
      if (at.id && document.querySelectorAll(`#${CSS.escape(at.id)}`).length === 1) {
        parts.unshift(`#${CSS.escape(at.id)}`)
        break
      }
      const tag = at.tagName.toLowerCase()
      const same = at.parentElement ? [...at.parentElement.children].filter((one) => one.tagName === at.tagName) : []
      parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(at) + 1})` : tag)
    }
    return parts.join(' > ')
  }
  const wordsOf = (el) => (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()
  const headingOf = (el) => {
    for (let at = el; at && at !== document.body; at = at.parentElement) {
      if (at.matches('h1, h2, h3, h4')) return wordsOf(at).slice(0, 160)
      // Flat text (h2, p, p, h2, p…): the nearest heading before it, not the container's first one.
      for (let prev = at.previousElementSibling; prev; prev = prev.previousElementSibling)
        if (prev.matches('h1, h2, h3, h4')) return wordsOf(prev).slice(0, 160)
      const heading = at.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > header h1, :scope > header h2, :scope > header h3')
      if (heading) return wordsOf(heading).slice(0, 160)
    }
    return ''
  }
  const find = (selector) => {
    try { return document.querySelector(selector) } catch { return null }
  }

  // --- The layer --------------------------------------------------------------------------------
  const host = document.createElement('div')
  host.setAttribute('data-dev-comments', '')
  // Left out of session replays and analytics captures (PostHog, rrweb and the tools built on it).
  host.className = 'ph-no-capture rr-block'
  host.setAttribute('data-ph-no-capture', '')
  host.style.cssText = 'position:fixed;inset:0 auto auto 0;width:0;height:0;z-index:2147483647'
  document.documentElement.appendChild(host)
  // Closed: the page's scripts get no host.shadowRoot to read the layer through.
  const root = host.attachShadow({ mode: 'closed' })
  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    .btn { position: fixed; left: 16px; bottom: 16px; display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; border: 0; border-radius: 999px; background: ${C.ink}; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,.25); }
    @media (max-width: 699px) { .btn { bottom: 84px; left: 12px; } }
    .btn.on { background: ${C.claude}; }
    /* The live-reading pill and the comment box: frames from the proxy's other port, drawn and placed from here, above
       the rest of this layer (a toast's shadow over a frame would make it count as covered, and refuse clicks). */
    .live { position: fixed; left: 16px; bottom: 64px; width: 64px; height: 30px; padding: 0; border: 1px solid ${C.line}; border-radius: 999px; background: ${C.paper}; box-shadow: 0 4px 14px rgba(0,0,0,.18); color-scheme: normal; z-index: 1; }
    @media (max-width: 699px) { .live { bottom: 132px; left: 12px; } }
    /* The pen, beside the live pill: draw on the page, then comment on the drawing. It only draws: what is drawn goes
       to the box as the page's data, like the element picked. */
    .pen { position: fixed; left: 88px; bottom: 64px; display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid ${C.line}; border-radius: 50%; background: ${C.paper}; color: ${C.ink}; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.18); }
    @media (max-width: 699px) { .pen { bottom: 132px; left: 84px; } }
    .pen.on { border-color: ${C.claude}; background: ${C.claude}; color: #fff; }
    .pen svg { display: block; width: 16px; height: 16px; }
    /* The T, beside the pen: edit a text of the page in place. It only edits the page's copy: the change goes to the
       box as the page's data, and only the box sends it. */
    .pen.t { left: 124px; }
    @media (max-width: 699px) { .pen.t { left: 120px; } }
    .ink { position: fixed; inset: 0; display: none; touch-action: none; cursor: crosshair; user-select: none; -webkit-user-select: none; }
    .ink.on, .ink.shown { display: block; }
    .ink.shown:not(.on) { pointer-events: none; }
    .ink svg { display: block; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
    .ink path { fill: none; stroke: ${C.pen}; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .inkbar { position: fixed; left: 16px; bottom: 104px; display: flex; gap: 8px; padding: 6px; border: 1px solid ${C.line}; border-radius: 999px; background: ${C.paper}; box-shadow: 0 6px 20px rgba(0,0,0,.25); }
    .inkbar[hidden] { display: none; }
    .inkbar button { height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid ${C.ink}; font-size: 14px; font-weight: 600; cursor: pointer; background: transparent; color: ${C.ink}; }
    .inkbar .send { background: ${C.ink}; color: #fff; }
    .inkbar button:disabled { opacity: .4; cursor: default; }
    @media (max-width: 699px) { .inkbar { bottom: 172px; left: 12px; } }
    .box { position: fixed; display: none; width: min(400px, calc(100vw - 24px)); height: 160px; max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); padding: 0; border: 1px solid ${C.line}; border-radius: 14px; background: ${C.paper}; box-shadow: 0 16px 48px rgba(0,0,0,.28); color-scheme: normal; z-index: 2; }
    .n { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: #fff; color: ${C.ink}; font-size: 12px; line-height: 20px; text-align: center; }
    .n.claude { background: ${C.claude}; color: #fff; }
    .n.working { background: ${C.working}; color: #fff; }
    .hl { position: fixed; pointer-events: none; border: 2px solid ${C.claude}; background: rgba(37,99,235,.08); border-radius: 6px; display: none; }
    .pin { position: fixed; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; border: 2px solid #fff; background: ${C.you}; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; box-shadow: 0 3px 10px rgba(0,0,0,.3); padding: 0; }
    /* Blue: Claude wrote, the reviewer's turn to read. Green: Claude is on it, nothing to read yet. */
    .pin.claude { background: ${C.claude}; }
    .pin.working { background: ${C.working}; }
    /* A selection of words gets its own small Comment chip, just under the words (above them near the bottom edge). */
    .chip { position: fixed; height: 34px; padding: 0 14px; border: 0; border-radius: 999px; background: ${C.claude}; color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,.25); }
    .toast { position: fixed; left: 16px; bottom: 104px; max-width: min(360px, calc(100vw - 32px)); padding: 10px 14px; border-radius: 12px; background: ${C.claude}; color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,.25); border: 0; text-align: left; }
    @media (max-width: 699px) { .toast { bottom: 172px; left: 12px; } }
  `
  if ('adoptedStyleSheets' in root && typeof CSSStyleSheet === 'function') {
    // Built in script, not as a <style>: a strict Content-Security-Policy on the site still lets it in.
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [sheet]
  } else root.appendChild(Object.assign(document.createElement('style'), { textContent: css }))
  if (CONFIG.hide) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(`${CONFIG.hide} { display: none !important; }`)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }

  const make = (tag, className, text) => {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }
  const btn = make('button', 'btn')
  btn.type = 'button'
  btn.title = 'Comment on this page (Esc to stop)'
  const label = make('span', '', 'Comment')
  const count = make('span', 'n')
  count.hidden = true
  btn.append(label, count)
  const hl = make('div', 'hl')
  const pins = make('div', '')
  // Bottom left on every project, whatever --corner a proxy was started with.
  const frame = make('div', '')
  const chip = make('button', 'chip', 'Comment')
  chip.type = 'button'
  chip.hidden = true
  // Both frames load with the page and stay: the box is shown, moved and hidden, never rebuilt.
  const framed = (className, ui, title) => {
    if (!FRAME) return null
    const el = make('iframe', className)
    el.src = `${FRAME}${API}/frame#${ui}`
    el.title = title
    return el
  }
  const liveFrame = framed('live', 'live', 'Live reading')
  const boxFrame = framed('box', 'box', 'Comment box')
  const boxReady = boxFrame && new Promise((resolve) => boxFrame.addEventListener('load', resolve, { once: true }))
  // The pen: the reviewer draws on the page to show what a comment means, and the drawing goes with the comment.
  const svgEl = (tag, attrs = {}) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
    return el
  }
  const penBtn = make('button', 'pen')
  penBtn.type = 'button'
  penBtn.title = 'Draw on the page to show what you mean (Esc to stop)'
  penBtn.setAttribute('aria-label', 'Draw on the page')
  const penIcon = svgEl('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' })
  penIcon.appendChild(svgEl('path', { d: 'M3 13.6V17h3.4L16.6 6.8l-3.4-3.4L3 13.6zM11.6 5l3.4 3.4', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
  penBtn.appendChild(penIcon)
  // The T: the reviewer clicks a text of the page and types over it; the box then shows the words before and after.
  const editBtn = make('button', 'pen t')
  editBtn.type = 'button'
  editBtn.title = 'Edit a text: click it, type your version, Enter hands it to the box (Esc puts it back)'
  editBtn.setAttribute('aria-label', 'Edit a text on the page')
  const editIcon = svgEl('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' })
  editIcon.appendChild(svgEl('path', { d: 'M4 4.5h12M10 4.5V16M7.5 16h5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round' }))
  editBtn.appendChild(editIcon)
  const inkLayer = make('div', 'ink')
  const inkG = svgEl('g')
  const inkSvg = svgEl('svg', { 'aria-hidden': 'true' })
  inkSvg.appendChild(inkG)
  inkLayer.appendChild(inkSvg)
  const inkBar = make('div', 'inkbar')
  inkBar.hidden = true
  const inkStop = make('button', '', 'Cancel')
  const inkUndo = make('button', '', 'Undo')
  const inkSend = make('button', 'send', 'Comment on it')
  for (const one of [inkStop, inkUndo, inkSend]) one.type = 'button'
  inkBar.append(inkStop, inkUndo, inkSend)
  frame.append(btn, chip, penBtn, editBtn, inkBar, ...(liveFrame ? [liveFrame] : []))
  root.append(pins, hl, inkLayer, frame, ...(boxFrame ? [boxFrame] : []))

  let threads = []
  let picking = false
  let drawing = false
  let textMode = false
  let editing = null // the text being edited: { el, before, html, outline, offset, editable }
  let toast = null
  let loadedVersion = null
  let seenClaude = null
  // This page's path as the proxy keeps it: the characters a shell gives a meaning to percent-encoded too.
  const pagePath = () => location.pathname.replace(/[!$&'()*;[\]|^]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
  const here = () => threads.filter((one) => one.path === pagePath())

  // --- Writing: dictation-safe box --------------------------------------------------------------
  // The open box (its draft's key, where and on what it was opened), and whether the reviewer is writing in it, as the
  // frame says: the box focused or holding text.
  let boxOpen = null
  let frameWriting = false
  // Drawing and editing a text count as writing: nothing on the page moves under the pen or the caret either, nor
  // while a text edit waits in the box.
  const writing = () => drawing || Boolean(editing) || Boolean(boxOpen?.edit) || Boolean(boxOpen && frameWriting)

  // sent: the box sent the text edit it held, so the reviewer's version stays on the page until the reload brings the
  // real one; otherwise the page's own words come back.
  const hide = (sent = false) => {
    light(null)
    hideSketch()
    if (boxOpen?.edit && !sent) boxOpen.edit.el.innerHTML = boxOpen.edit.html
    boxOpen = null
    frameWriting = false
    boxFrame.observer?.disconnect()
    boxFrame.style.display = 'none'
  }
  const close = () => {
    if (!boxOpen) return
    hide()
    boxFrame.contentWindow?.postMessage({ devComments: true, type: 'close' }, FRAME)
  }
  // Kept inside the screen from its anchor, again whenever it changes size (an answer arriving, a longer draft), so the
  // answer box never ends up below the bottom edge.
  const place = (el, x, y) => {
    const fit = () => {
      const width = Math.min(400, innerWidth - 24)
      el.style.left = `${Math.max(12, Math.min(x, innerWidth - width - 12))}px`
      el.style.top = `${Math.max(12, Math.min(y, innerHeight - el.getBoundingClientRect().height - 12))}px`
    }
    fit()
    el.fit = fit
    el.observer?.disconnect()
    if (typeof ResizeObserver === 'function') (el.observer = new ResizeObserver(fit)).observe(el)
  }
  const showBox = (x, y, meta, message) => {
    if (!boxFrame) return tell(CONFIG.frame === undefined ? 'This comment server is older than this comment layer. Ask your agent to restart it.' : `The comment box isn't served at this address yet. Ask ${asked} for the links again.`)
    close()
    boxOpen = meta
    boxFrame.style.display = 'block'
    place(boxFrame, x, y)
    boxReady.then(() => {
      if (boxOpen !== meta) return
      boxFrame.contentWindow.postMessage({ devComments: true, type: 'open', key: meta.key, ...message }, FRAME)
      boxFrame.focus()
    })
  }
  // What the box says, only from the box itself: its window, its origin.
  addEventListener('message', (event) => {
    if (!boxFrame || event.source !== boxFrame.contentWindow || event.origin !== FRAME || event.data?.devComments !== true) return
    const said = event.data
    if (said.type === 'size' && boxOpen) {
      boxFrame.style.height = `${Math.max(60, Math.min(Number(said.height) || 0, innerHeight - 24))}px`
      boxFrame.fit?.()
    } else if (said.type === 'writing') frameWriting = Boolean(said.on)
    // A box opened on a drawing is kept as a draft even before any word, until it is sent or cancelled.
    // A text edit lives in the page's own words, which a reload puts back: it is never kept as a draft.
    else if (said.type === 'draft' && boxOpen && said.key === boxOpen.key) storage.set(!boxOpen.edit && (said.has || boxOpen.sketch) ? { ...boxOpen, has: true } : null)
    else if (said.type === 'close' && boxOpen) {
      if (said.keep === false && boxOpen.sketch) storage.set(null)
      hide(said.sent === true)
    }
    else if (said.type === 'changed') {
      refresh()
      if (said.lost === 'drawing') tell('Sent without its drawing: this comment server is older than the pen. Ask your agent to restart it.')
      if (said.lost === 'edit') tell('Sent without its text edit: this comment server is older than the T. Ask your agent to restart it.')
    }
  })

  function openNew(el, x, y, quote = '', key = null, sketch = null) {
    chip.hidden = true
    const selector = selectorOf(el)
    // Where in it the reviewer clicked, as a share across and down: on an image (a PDF's page) or a long block, the spot meant.
    const rect = el.getBoundingClientRect()
    const share = (at, start, size) => Math.round(Math.min(1, Math.max(0, (at - start) / size)) * 100)
    const point = !sketch && rect.width && rect.height ? { x: share(x, rect.left, rect.width), y: share(y, rect.top, rect.height) } : null
    const said = wordsOf(el).slice(0, 140) || el.getAttribute('aria-label') || el.tagName.toLowerCase()
    const meta = { kind: 'new', key: key ?? `new ${pagePath()} ${selector} ${quote}`, path: pagePath(), selector, x, y, quote, ...(sketch ? { sketch } : {}) }
    showBox(x + 12, y + 12, meta, {
      kind: 'new',
      said,
      lit: Boolean(quote) && light(rangeOf(el, quote)),
      context: {
        path: pagePath(),
        title: document.title,
        viewport: `${innerWidth}x${innerHeight}`,
        selector,
        tag: el.tagName.toLowerCase(),
        // A selection: the exact words, also as the element's words, which a proxy started before quotes existed keeps.
        quote,
        element: (quote || wordsOf(el)).slice(0, 300),
        heading: headingOf(el),
        point,
        // What was drawn with the pen, each stroke as x, y, x, y… from the element's top left corner, and the element's size then.
        drawing: sketch ? { strokes: sketch, box: [Math.round(rect.width), Math.round(rect.height)] } : undefined,
        duplicateIds: duplicateIds(),
      },
    })
    if (sketch && boxOpen === meta) {
      showSketch(el, sketch)
      // Kept as a draft at once, before any word: a reload brings the drawing back with its box.
      storage.set({ ...meta, has: true })
    }
  }

  function openThread(thread, x, y) {
    const el = thread.quote ? find(thread.selector) : null
    const lit = Boolean(el) && light(rangeOf(el, thread.quote))
    const meta = { kind: 'reply', key: `reply ${thread.id}`, path: pagePath(), id: thread.id, x, y }
    showBox(x + 16, y + 16, meta, { kind: 'thread', id: thread.id, quote: thread.quote, lit })
    // Its drawing shows again while the thread is open.
    const drawn = Array.isArray(thread.drawing?.strokes) && find(thread.selector)
    if (drawn && boxOpen === meta) showSketch(drawn, thread.drawing.strokes)
  }

  // A text edited in place, handed to the box: the words before and after, as the page's data. The box shows both and
  // sends the change only on the reviewer's Enter or Send there; Esc or Cancel puts the page's words back.
  function openEdit(el, before, after, html) {
    chip.hidden = true
    if (!boxFrame) {
      el.innerHTML = html
      return showBox()
    }
    const r = el.getBoundingClientRect()
    const selector = selectorOf(el)
    const meta = { kind: 'new', key: `edit ${pagePath()} ${selector}`, path: pagePath(), selector, edit: { el, html } }
    showBox(Math.max(0, Math.min(innerWidth, r.left)), Math.max(0, Math.min(innerHeight, r.bottom)), meta, {
      kind: 'new',
      said: before.slice(0, 140),
      lit: false,
      context: {
        path: pagePath(),
        title: document.title,
        viewport: `${innerWidth}x${innerHeight}`,
        selector,
        tag: el.tagName.toLowerCase(),
        // The page's words before the edit: the thread's quote, also as the element's words.
        quote: before.slice(0, 1000),
        element: before.slice(0, 300),
        heading: headingOf(el),
        point: null,
        edit: { before: before.slice(0, 1800), after: after.slice(0, 1800) },
        duplicateIds: duplicateIds(),
      },
    })
  }

  // --- Picking an element -----------------------------------------------------------------------
  const setPicking = (on) => {
    if (on && textMode) setTextMode(false)
    picking = on
    btn.classList.toggle('on', on)
    label.textContent = on ? 'Pick an element' : 'Comment'
    if (on) chip.hidden = true
    document.documentElement.style.cursor = on ? 'crosshair' : ''
    if (!on) hl.style.display = 'none'
  }
  const inLayer = (event) => event.composedPath().includes(host)
  // An element reached only through something it draws beyond its own box (a card made one link by its title's
  // ::after, an overflowing shadow) gives way to what lies under the pointer, so a line inside such a card can be
  // picked: without this, every click in the card picked its title's link.
  const holds = (el, x, y) =>
    [...el.getClientRects()].some((r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1)
  const under = (event) => {
    const point = event.touches?.[0] ?? event.changedTouches?.[0] ?? event
    const { clientX: x, clientY: y } = point
    const el = document.elementFromPoint(x, y)
    if (!el || el === host) return null
    if (holds(el, x, y)) return el
    return document.elementsFromPoint(x, y).find((one) => one !== host && one !== el && holds(one, x, y)) ?? el
  }
  addEventListener('mousemove', (event) => {
    if (!picking || inLayer(event)) return
    const el = under(event)
    if (!el) return
    const r = el.getBoundingClientRect()
    Object.assign(hl.style, { display: 'block', left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
  }, true)
  // While picking, the page never sees the press: no drag starts, no menu opens, no link is followed.
  // On a phone the tap itself picks (a blocked touch makes no click).
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'touchend'])
    addEventListener(type, (event) => {
      if (!picking || inLayer(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      const el = type === 'touchend' && under(event)
      if (!el) return
      const point = event.changedTouches[0]
      setPicking(false)
      openNew(el, point.clientX, point.clientY)
    }, { capture: true, passive: false })
  addEventListener('click', (event) => {
    if (!picking || inLayer(event)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const el = under(event)
    if (!el) return
    setPicking(false)
    openNew(el, event.clientX, event.clientY)
  }, true)
  // Esc closes; what was written stays as a draft, back with the next Comment.
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || (!picking && !boxOpen && !drawing && !textMode)) return
    // Esc while editing a text puts its words back; a second Esc leaves the editing mode. The page never gets these.
    if (editing || textMode) {
      event.stopImmediatePropagation()
      event.preventDefault()
      return editing ? finishEdit(true) : setTextMode(false)
    }
    setPicking(false)
    if (drawing) setDrawing(false)
    close()
  }, true)

  // --- Drawing on the page -----------------------------------------------------------------------
  // The pen beside the live pill. The reviewer draws over the page, as many strokes as wanted; "Comment on it" opens
  // the usual box on the element under the drawing, and the strokes go with the comment, kept from that element's top
  // left corner so they follow it. Nothing on the page moves while the pen is on, as while the reviewer writes (the
  // proxy holds the dev server's hot updates only once the box is open: its heartbeat comes from the box). The wheel
  // still scrolls. This part still writes nothing: the strokes reach the proxy through the box, as the page's data.
  const INK = { strokes: 40, points: 3000 }
  let strokes = [] // the drawing in progress: one [x, y, x, y, …] a stroke, in the document's px
  let stroke = null
  let sketchOn = null // a comment's drawing, on show while its box is open: { el, rel }
  const pathOf = (points, ox = 0, oy = 0) => {
    let d = `M${points[0] + ox} ${points[1] + oy}`
    for (let at = 2; at < points.length; at += 2) d += `L${points[at] + ox} ${points[at + 1] + oy}`
    return d
  }
  const follow = () => inkG.setAttribute('transform', `translate(${-scrollX} ${-scrollY})`)
  const paint = (list, ox = 0, oy = 0) => {
    inkG.replaceChildren(...list.map((points) => svgEl('path', { d: pathOf(points, ox, oy) })))
    follow()
  }
  const inkPoints = () => strokes.reduce((sum, one) => sum + one.length / 2, 0)
  const syncBar = () => { inkSend.disabled = inkUndo.disabled = strokes.length === 0 }
  const showSketch = (el, rel) => {
    sketchOn = { el, rel }
    const r = el.getBoundingClientRect()
    paint(rel, Math.round(r.left + scrollX), Math.round(r.top + scrollY))
    inkLayer.classList.add('shown')
  }
  function hideSketch() {
    sketchOn = null
    inkLayer.classList.remove('shown')
    if (!drawing) inkG.replaceChildren()
  }
  function setDrawing(on) {
    if (on) {
      if (textMode) setTextMode(false)
      setPicking(false)
      close()
      chip.hidden = true
    }
    drawing = on
    stroke = null
    strokes = []
    paint(strokes)
    penBtn.classList.toggle('on', on)
    inkLayer.classList.toggle('on', on)
    inkBar.hidden = !on
    syncBar()
  }
  const inkAt = (event) => [Math.round(event.clientX + scrollX), Math.round(event.clientY + scrollY)]
  inkLayer.addEventListener('pointerdown', (event) => {
    if (!drawing || event.button > 0 || strokes.length >= INK.strokes || inkPoints() >= INK.points) return
    event.preventDefault()
    try { inkLayer.setPointerCapture(event.pointerId) } catch {}
    stroke = inkAt(event)
    strokes.push(stroke)
    paint(strokes)
  })
  inkLayer.addEventListener('pointermove', (event) => {
    if (!stroke) return
    const [x, y] = inkAt(event)
    if (Math.hypot(x - stroke.at(-2), y - stroke.at(-1)) < 3 || inkPoints() >= INK.points) return
    stroke.push(x, y)
    inkG.lastChild?.setAttribute('d', pathOf(stroke))
  })
  for (const type of ['pointerup', 'pointercancel'])
    inkLayer.addEventListener(type, () => {
      if (!stroke) return
      // A press without a move is a dot.
      if (stroke.length === 2) {
        stroke.push(stroke[0] + 1, stroke[1] + 1)
        inkG.lastChild?.setAttribute('d', pathOf(stroke))
      }
      stroke = null
      syncBar()
    })
  penBtn.addEventListener('click', () => setDrawing(!drawing))

  // --- Editing a text in place --------------------------------------------------------------------
  // The T beside the pen. The reviewer clicks a text and types over it (plain text, outlined, the caret where the click
  // was). Enter, or a click elsewhere, hands the words before and after to the box, which shows both: the change is sent
  // only from there, on the reviewer's Enter or Send, as a comment that carries both, so every proxy keeps it and Claude
  // makes it in the source. Esc, here or in the box, puts the words back. The page shows the reviewer's version
  // meanwhile, and nothing on it moves while the reviewer types. This part still writes nothing.
  const textOf = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()
  const ownText = (el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
  const NOT_TEXT = ['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'svg']
  const textTarget = (el) => {
    for (let one = el; one && one !== document.body && one !== document.documentElement; one = one.parentElement) {
      if (one === host || NOT_TEXT.includes(one.tagName)) return null
      if (ownText(one)) return one
    }
    return null
  }
  const caretAt = (x, y) => {
    if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y)
    const at = document.caretPositionFromPoint?.(x, y)
    if (!at) return null
    const range = document.createRange()
    range.setStart(at.offsetNode, at.offset)
    return range
  }
  function setTextMode(on) {
    if (on) {
      setPicking(false)
      if (drawing) setDrawing(false)
      close()
      chip.hidden = true
    } else if (editing) finishEdit(true)
    textMode = on
    editBtn.classList.toggle('on', on)
    document.documentElement.style.cursor = on ? 'text' : ''
    if (!on) hl.style.display = 'none'
  }
  // Enter hands the edit over; never while a dictation or an input method is still composing.
  function onEditKey(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    finishEdit(false)
  }
  // Focus leaving for another place in the page hands the edit over; the window losing focus (another app) does not.
  function onEditBlur() {
    if (editing && document.hasFocus()) finishEdit(false)
  }
  function startEdit(el, x, y) {
    editing = { el, before: textOf(el), html: el.innerHTML, outline: el.style.outline, offset: el.style.outlineOffset, editable: el.getAttribute('contenteditable') }
    hl.style.display = 'none'
    chip.hidden = true
    // Plain text only where the browser has it: a paste brings words, never another page's markup.
    try { el.contentEditable = 'plaintext-only' } catch {}
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'
    el.style.outline = `2px solid ${C.claude}`
    el.style.outlineOffset = '3px'
    el.addEventListener('keydown', onEditKey, true)
    el.addEventListener('blur', onEditBlur)
    el.focus({ preventScroll: true })
    const range = caretAt(x, y)
    if (range && el.contains(range.startContainer)) {
      const selection = getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    }
  }
  function finishEdit(cancel) {
    if (!editing) return
    const { el, before, html, outline, offset, editable } = editing
    editing = null
    el.removeEventListener('keydown', onEditKey, true)
    el.removeEventListener('blur', onEditBlur)
    if (editable == null) el.removeAttribute('contenteditable')
    else el.setAttribute('contenteditable', editable)
    el.style.outline = outline
    el.style.outlineOffset = offset
    getSelection()?.removeAllRanges()
    const after = textOf(el)
    if (cancel || !after || after === before) {
      el.innerHTML = html
      return
    }
    // The mode goes off, the reviewer's version stays in view under the box that opens.
    setTextMode(false)
    openEdit(el, before, after, html)
  }
  editBtn.addEventListener('click', () => setTextMode(!textMode))
  addEventListener('mousemove', (event) => {
    if (!textMode || editing || inLayer(event)) return
    const el = textTarget(under(event))
    if (!el) return void (hl.style.display = 'none')
    const r = el.getBoundingClientRect()
    Object.assign(hl.style, { display: 'block', left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
  }, true)
  // In the editing mode the page never sees a press: no link is followed, nothing is dragged. Inside the text being
  // edited, presses move the caret as usual, and a link around it still goes nowhere.
  const insideEdit = (event) => editing && editing.el.contains(event.target)
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart'])
    addEventListener(type, (event) => {
      if (!textMode || inLayer(event) || insideEdit(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    }, { capture: true, passive: false })
  for (const type of ['click', 'touchend'])
    addEventListener(type, (event) => {
      if (!textMode || inLayer(event)) return
      if (insideEdit(event)) {
        if (event.target.closest('a')) event.preventDefault()
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
      if (editing) return finishEdit(false)
      const point = event.changedTouches?.[0] ?? event
      const el = textTarget(under(event))
      if (el) startEdit(el, point.clientX, point.clientY)
    }, { capture: true, passive: false })
  inkStop.addEventListener('click', () => setDrawing(false))
  inkUndo.addEventListener('click', () => {
    strokes.pop()
    paint(strokes)
    syncBar()
  })
  inkSend.addEventListener('click', () => {
    if (!strokes.length) return
    const xs = []
    const ys = []
    for (const one of strokes)
      for (let at = 0; at < one.length; at += 2) {
        xs.push(one[at])
        ys.push(one[at + 1])
      }
    // The element under the middle of the drawing; under its last point when the middle has scrolled off the screen.
    let x = (Math.min(...xs) + Math.max(...xs)) / 2 - scrollX
    let y = (Math.min(...ys) + Math.max(...ys)) / 2 - scrollY
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) {
      x = xs.at(-1) - scrollX
      y = ys.at(-1) - scrollY
    }
    const kept = strokes
    // The pen goes off without clearing: the drawing stays in view under the box that opens.
    drawing = false
    penBtn.classList.remove('on')
    inkLayer.classList.remove('on')
    inkBar.hidden = true
    // What lies there on the page itself: the layer's own pins and buttons are left out of the search, and a bare
    // stretch of the page stands for the whole document (it has a selector, which the body alone has not).
    host.style.pointerEvents = 'none'
    const hit = under({ clientX: x, clientY: y })
    host.style.pointerEvents = ''
    const el = !hit || hit === document.body ? document.documentElement : hit
    const r = el.getBoundingClientRect()
    const ox = Math.round(r.left + scrollX)
    const oy = Math.round(r.top + scrollY)
    // The box opens beside the drawing, from its right edge at its top, rather than over it.
    const side = Math.max(0, Math.min(innerWidth, Math.max(...xs) - scrollX))
    const top = Math.max(0, Math.min(innerHeight, Math.min(...ys) - scrollY))
    openNew(el, side, top, '', null, kept.map((one) => one.map((n, at) => n - (at % 2 ? oy : ox))))
  })
  addEventListener('scroll', follow, true)
  addEventListener('resize', () => { if (sketchOn) showSketch(sketchOn.el, sketchOn.rel) })
  // Pressing the button keeps a selection alive (no focus move), so Comment with words selected comments on them.
  // The same for the pen and the T: a press on them never takes the focus from a text being edited.
  for (const one of [btn, chip, penBtn, editBtn]) one.addEventListener('mousedown', (event) => event.preventDefault())
  chip.addEventListener('click', () => {
    const picked = chosen ?? selected()
    if (picked) openNew(picked.el, picked.rect.left, picked.rect.bottom, picked.text)
  })
  btn.addEventListener('click', () => {
    if (drawing) setDrawing(false)
    if (textMode) setTextMode(false)
    const picked = !picking && selected()
    if (picked) return openNew(picked.el, picked.rect.left, picked.rect.bottom, picked.text)
    const draft = storage.get()
    if (!picking && draft?.kind === 'new' && draft.path === pagePath() && draft.has) {
      const el = find(draft.selector)
      if (el) return openNew(el, draft.x, draft.y, draft.quote, draft.key, draft.sketch)
    }
    close()
    setPicking(!picking)
  })

  // --- Selecting words ------------------------------------------------------------------------------
  // Select any words on the page (mouse or a long press on a phone): a Comment chip appears under them, and the thread
  // keeps those exact words. The element under the comment is the one holding the whole selection.
  let chosen = null
  const selected = () => {
    const sel = getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null
    const text = sel.toString().replace(/\s+/g, ' ').trim()
    const range = sel.getRangeAt(0)
    let el = range.commonAncestorContainer
    if (el && el.nodeType !== 1) el = el.parentElement
    if (!text || !el || el === host || host.contains(el) || el === document.documentElement) return null
    const rects = range.getClientRects()
    const rect = rects[rects.length - 1] ?? range.getBoundingClientRect()
    return { text: text.slice(0, 1000), el, rect }
  }
  let chipTimer = 0
  const showChip = () => {
    chosen = picking || writing() ? null : selected()
    chip.hidden = !chosen
    if (!chosen) return
    const r = chosen.rect
    chip.style.left = `${Math.max(12, Math.min(r.right - 48, innerWidth - 112))}px`
    chip.style.top = `${r.bottom + 50 < innerHeight ? r.bottom + 8 : Math.max(12, r.top - 42)}px`
  }
  // Once the selection rests (not at every step of a drag); a scroll moves the words, so the chip follows or goes.
  document.addEventListener('selectionchange', () => { clearTimeout(chipTimer); chipTimer = setTimeout(showChip, 180) })
  addEventListener('scroll', () => { if (!chip.hidden) showChip() }, true)

  // --- Pins, replies, reload ---------------------------------------------------------------------
  // One element per thread, kept across redraws (moved and relabelled, never rebuilt every 3 s), and frozen while the reviewer writes.
  const pinEls = new Map()
  // A thread on selected words is pinned at their start, when they're still on the page (whitespace aside).
  const rangeOf = (el, quote) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let flat = ''
    const map = []
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      for (let at = 0; at < node.data.length; at++) {
        const ch = /\s/.test(node.data[at]) ? ' ' : node.data[at]
        if (ch === ' ' && (flat === '' || flat.endsWith(' '))) continue
        flat += ch
        map.push([node, at])
      }
    const start = flat.indexOf(quote)
    if (start < 0) return null
    const range = document.createRange()
    range.setStart(...map[start])
    const [node, at] = map[start + quote.length - 1]
    range.setEnd(node, at + 1)
    return range
  }
  // The words a comment is about stay lit in the page itself while its box is open, rather than quoted above the box. The
  // CSS Custom Highlight API paints them without touching the page's DOM; where it's missing, the box quotes them as before.
  const LIT = 'dev-comments-words'
  const canLight = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function'
  if (canLight) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(`::highlight(${LIT}) { background-color: rgba(255, 210, 0, .5); }`)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  }
  function light(range) {
    if (!canLight) return false
    if (range) CSS.highlights.set(LIT, new Highlight(range))
    else CSS.highlights.delete(LIT)
    return Boolean(range)
  }
  // Whose move a thread waits on: Claude working on it (green), Claude wrote and it's the reviewer's turn (blue), or Claude's (none).
  const turn = (one) => (one.working ? 'working' : one.messages.at(-1)?.by === 'claude' ? 'claude' : '')
  function drawPins() {
    if (writing()) return
    const mine = here()
    const answered = mine.filter((one) => turn(one) === 'claude').length
    const working = mine.filter((one) => turn(one) === 'working').length
    count.hidden = mine.length === 0
    count.textContent = String(mine.length)
    count.classList.toggle('claude', answered > 0)
    count.classList.toggle('working', !answered && working > 0)
    count.title = [answered && `${answered} answered by ${asked}`, working && `${working} being worked on`].filter(Boolean).join(', ')
    // A thread whose element is gone (the change itself often removes it) or hidden keeps a pin, stacked above the
    // Comment button, so its answer can still be read.
    let orphans = 0
    const shown = new Set()
    // Several threads on one element would sit exactly on top of each other, the newest hiding the others until it's
    // closed: each pin moves right until it no longer covers one already placed.
    const placed = []
    const spot = (x, y) => {
      while (placed.some(([px, py]) => Math.abs(px - x) < 28 && Math.abs(py - y) < 28)) x += 30
      placed.push([x, y])
      return [x, y]
    }
    mine.forEach((thread, at) => {
      const el = find(thread.selector)
      const words = el && thread.quote ? rangeOf(el, thread.quote)?.getClientRects()[0] : null
      const r = words ?? el?.getBoundingClientRect()
      const gone = !r || (!r.width && !r.height)
      if (!gone && (r.bottom < 0 || r.top > innerHeight)) return
      let pin = pinEls.get(thread.id)
      if (!pin) {
        pin = make('button', 'pin')
        pin.type = 'button'
        pin.addEventListener('click', (event) => openThread(pin.thread, event.clientX, event.clientY))
        pinEls.set(thread.id, pin)
        pins.appendChild(pin)
      }
      pin.thread = thread
      shown.add(thread.id)
      const cls = `pin${turn(thread) ? ` ${turn(thread)}` : ''}`
      if (pin.className !== cls) pin.className = cls
      if (pin.textContent !== String(at + 1)) pin.textContent = String(at + 1)
      pin.title = (gone ? 'Its element is no longer on the page. ' : '') + (thread.working ? `${AGENT} is working on it. ` : '') + (thread.messages.at(-1)?.text ?? '')
      if (gone) {
        pin.style.left = '32px'
        pin.style.top = `${innerHeight - (innerWidth < 700 ? 184 : 116) - orphans++ * 34}px`
      } else {
        const [x, y] = words ? spot(Math.max(14, r.left - 14), Math.max(14, r.top + r.height / 2)) : spot(Math.max(14, r.left + 8), Math.max(14, r.top + 8))
        pin.style.left = `${x}px`
        pin.style.top = `${y}px`
      }
    })
    for (const [id, pin] of pinEls) if (!shown.has(id)) { pin.remove(); pinEls.delete(id) }
  }

  function tell(text, thread) {
    toast?.remove()
    toast = make('button', 'toast', text)
    toast.type = 'button'
    toast.addEventListener('click', () => {
      toast.remove()
      toast = null
      if (thread) {
        const el = find(thread.selector)
        const r = el?.getBoundingClientRect()
        openThread(thread, r ? r.left : 40, r ? r.top : 80)
      } else update()
    })
    frame.appendChild(toast)
  }

  // A watched change, shown without a full reload where the framework can re-render the page from the server in place:
  // Next's app router (window.next.router.refresh(), the soft refresh a navigation uses: the scroll, the open box and
  // its draft stay). Anything else reloads, since a full reload loses the reader's place.
  let latestVersion = null
  function update() {
    loadedVersion = latestVersion
    const router = window.next?.router
    if (typeof router?.refresh === 'function') {
      try { router.refresh(); return } catch {}
    }
    location.reload()
  }

  async function refresh() {
    const res = await fetch(`${API}/threads`, { cache: 'no-store' }).catch(() => null)
    // A 401: the proxy restarted with a new key, which this tab doesn't have yet.
    if (res?.status === 401 && !writing() && !toast) tell('The comment server restarted: open the new link you are given.')
    if (!res?.ok) return
    const { threads: all, version } = await res.json()
    threads = all
    // While the reviewer writes nothing moves; the next refresh after catches up (answers, pins, reload).
    if (writing()) return
    // Claude answered: said once, and the open thread shows it without touching what the reviewer is writing.
    const claudeCount = new Map(here().map((one) => [one.id, one.messages.filter((m) => m.by === 'claude').length]))
    if (seenClaude) {
      const fresh = here().find((one) => claudeCount.get(one.id) > (seenClaude.get(one.id) ?? 0))
      if (fresh && boxOpen?.id !== fresh.id) tell(`${AGENT} answered #${here().indexOf(fresh) + 1}: ${fresh.messages.at(-1).text.slice(0, 80)}`, fresh)
    }
    seenClaude = claudeCount
    // The page changed (--watch): updated at once (in place on Next, else reloaded), unless the reviewer is writing; then it waits.
    latestVersion = version
    if (loadedVersion == null) loadedVersion = version
    else if (version !== loadedVersion) {
      if (!writing() && !picking) update()
      else if (!toast) tell('The page changed: click to update it')
    }
    drawPins()
  }

  let pending = 0
  const redraw = () => {
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(drawPins)
  }
  addEventListener('scroll', redraw, true)
  addEventListener('resize', () => { redraw(); if (boxOpen) boxFrame.fit?.() })
  setInterval(refresh, 3000)
  refresh().then(() => {
    // A reload while the reviewer was writing: the box comes back with their text.
    const draft = storage.get()
    if (!draft?.has || draft.path !== pagePath()) return
    if (draft.kind === 'reply') {
      const thread = here().find((one) => one.id === draft.id)
      if (thread) openThread(thread, draft.x, draft.y)
    } else {
      const el = find(draft.selector)
      if (el) openNew(el, draft.x, draft.y, draft.quote, draft.key, draft.sketch)
    }
  })
  const dupes = duplicateIds()
  if (dupes.length) console.warn(`dev-comments: duplicate ids on this page (a label pairs with one field only): ${dupes.join(', ')}`)
})()
