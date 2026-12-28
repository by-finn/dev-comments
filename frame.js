// dev-comments' comment box (served by dev-comments.mjs on its frame port, never part of the project): the box to write
// in, a thread with its messages, Delete and Done (#box), and the live-reading pill (#live). It is a frame from another
// origin than the page, so no script on the page can type into it, read what's typed, or send, answer, delete, close
// or switch anything in the reviewer's name. The page part (overlay.js) only says what was picked, by postMessage, and
// each side checks the other's origin and window.
;(() => {
  const CONFIG = __DEV_COMMENTS_CONFIG__
  // Only as a frame of the proxy's own page (its frame-ancestors say which).
  if (window.top === window || window.__devCommentsFrame) return
  window.__devCommentsFrame = true

  const API = CONFIG.prefix
  // The agent's name, as the proxy was told (--agent).
  const AGENT = CONFIG.agent || 'Your agent'
  const DRAFT = 'dev-comments:draft'
  const C = { ink: '#1f2328', muted: '#59636e', line: '#d8dee4', paper: '#ffffff', claude: '#2563eb', working: '#1a7f37', warn: '#cf222e' }
  const json = (method, route, payload) => fetch(`${API}${route}`, { method, headers: { 'content-type': 'application/json' }, body: payload ? JSON.stringify(payload) : undefined })
  const storage = {
    get: () => {
      try { return JSON.parse(sessionStorage.getItem(DRAFT) || 'null') } catch { return null }
    },
    set: (value) => {
      try { value ? sessionStorage.setItem(DRAFT, JSON.stringify(value)) : sessionStorage.removeItem(DRAFT) } catch {}
    },
  }
  // A refusal's own words (too many comments, a key that's out of date), shown under the box; false when it has none.
  const refusal = async (res) => {
    const text = await res.text().catch(() => '')
    let said = text
    try { said = JSON.parse(text).message } catch {}
    return typeof said === 'string' && said.trim() ? said.trim().slice(0, 300) : false
  }
  const make = (tag, className, text) => {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }

  // The page part: the parent window, at one of the proxy's own page origins, learnt from its first message.
  let page = null
  const tellPage = (message) => { if (page) parent.postMessage({ devComments: true, ...message }, page) }
  const handlers = new Map()
  addEventListener('message', (event) => {
    if (event.source !== parent || !CONFIG.parents.includes(event.origin) || event.data?.devComments !== true) return
    if (page && event.origin !== page) return
    page = event.origin
    handlers.get(event.data.type)?.(event.data)
  })

  // A click or an Enter counts only once this frame has been fully in view for most of a second, not hidden, faded,
  // moved or covered on the page (IntersectionObserver v2, where the browser has it): a page script that slips the box
  // under the pointer, or flashes it into view, gets nothing. Where the browser can't tell, it counts as before.
  // Known before the first report, so nothing counts until the browser has said the frame is in view.
  let tracked = typeof IntersectionObserverEntry === 'function' && 'isVisible' in IntersectionObserverEntry.prototype
  let inViewSince = 0
  try {
    new IntersectionObserver((entries) => {
      const last = entries.at(-1)
      if (!last || !('isVisible' in last)) return
      tracked = true
      inViewSince = last.isVisible ? inViewSince || performance.now() : 0
    }, { trackVisibility: true, delay: 100 }).observe(document.documentElement)
  } catch {
    tracked = false
  }
  const inView = () => !tracked || (inViewSince > 0 && performance.now() - inViewSince >= 800)
  const HIDDEN_BOX = `Not done: the box wasn't fully in view on the page (just opened, or covered). Try again in a moment.`
  // And a mouse or pen click on the box's buttons counts only once the pointer has been over this frame a moment and
  // has really moved in it (two places): a box slipped under a still pointer gets only the browser's own moves, all at
  // one place; one the pointer is just crossing gets too little time. A tap or a key counts at once.
  let pointerSince = 0
  let pointerFirst = null
  let pointerMoved = false
  let pressedWith = ''
  addEventListener('pointermove', (event) => {
    if (!pointerFirst) {
      pointerFirst = [event.clientX, event.clientY]
      pointerSince = performance.now()
    } else if (event.clientX !== pointerFirst[0] || event.clientY !== pointerFirst[1]) pointerMoved = true
  }, true)
  const pointerOut = () => {
    pointerSince = 0
    pointerFirst = null
    pointerMoved = false
  }
  document.documentElement.addEventListener('pointerleave', pointerOut)
  addEventListener('pointerdown', (event) => { pressedWith = event.pointerType }, true)
  const rested = (event) => event.detail === 0 || pressedWith === 'touch' || (pointerMoved && performance.now() - pointerSince >= 300)
  const UNSTEADY = 'Not done: move the pointer onto the button, then click again.'
  // Why a click counts, or the reason it doesn't.
  const refused = (event) => (!inView() ? HIDDEN_BOX : !rested(event) ? UNSTEADY : '')

  const css = `
    html, body { margin: 0; padding: 0; background: transparent; color-scheme: normal; }
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
    /* Live reading: on, Claude handles each comment as it comes; paused, they wait for one read. */
    .live { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100vw; height: 100vh; padding: 0 10px; border: 0; background: ${C.paper}; color: ${C.ink}; font-size: 12px; font-weight: 600; cursor: pointer; }
    .live i { width: 8px; height: 8px; border-radius: 50%; background: ${C.claude}; }
    .live.off i { background: ${C.muted}; }
    .pop { display: flex; flex-direction: column; max-height: 100vh; overflow: hidden; padding: 14px; background: ${C.paper}; color: ${C.ink}; font-size: 14px; line-height: 1.45; }
    .pop > * { flex: none; }
    /* A long thread scrolls inside its own box, the answer box always below it in view. The scrollbar is styled so it
       stays visible (macOS hides overlay scrollbars until you scroll), and rules above and below show there's more. */
    .pop > .thread { flex: 1 1 auto; min-height: 60px; overflow-y: auto; overscroll-behavior: contain; margin: 0 -14px 10px; padding: 0 10px 0 14px; }
    .thread.scrolls { border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; padding-top: 10px; }
    .thread::-webkit-scrollbar { width: 10px; }
    .thread::-webkit-scrollbar-thumb { background: #c4c9d0; border-radius: 10px; border: 3px solid ${C.paper}; }
    .thread::-webkit-scrollbar-track { background: transparent; }
    .ctx { color: ${C.muted}; font-size: 12px; margin: 0 0 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* A text edited on the page: the words before and after, each in full (scrolling when long), so the reviewer sees
       exactly what will be sent. */
    .ctx.diff { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 7.5em; overflow-y: auto; color: ${C.ink}; border-left: 3px solid ${C.line}; padding-left: 8px; }
    .ctx.diff.after { border-left-color: ${C.claude}; }
    .ctx.diff b { color: ${C.muted}; font-weight: 600; }
    .ctx.quote { white-space: normal; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; font-style: italic; color: ${C.ink}; border-left: 3px solid ${C.claude}; padding-left: 8px; }
    .msg { margin: 0 0 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
    .msg b { display: block; font-size: 12px; margin-bottom: 2px; color: ${C.muted}; }
    .msg.claude b { color: ${C.claude}; }
    .msg.working { color: ${C.working}; font-size: 12px; font-weight: 600; }
    textarea { display: block; width: 100%; min-height: 88px; padding: 10px 12px; border: 1px solid ${C.line}; border-radius: 10px; font-size: 15px; line-height: 1.4; resize: vertical; color: ${C.ink}; background: #fff; }
    textarea:focus { outline: 2px solid ${C.claude}; outline-offset: 1px; }
    .row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; }
    .row button { height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid ${C.ink}; font-size: 14px; font-weight: 600; cursor: pointer; background: transparent; color: ${C.ink}; }
    .row .send { background: ${C.ink}; color: #fff; }
    .row .del { border-color: ${C.warn}; color: ${C.warn}; }
    .row .del.armed { background: ${C.warn}; color: #fff; }
    .row .end { margin-right: auto; border-color: ${C.line}; color: ${C.muted}; }
    .error { color: ${C.warn}; font-size: 12px; margin: 8px 0 0; }
  `
  document.head.appendChild(make('style', '', css))

  // --- The live-reading pill ---------------------------------------------------------------------
  if (location.hash === '#live') {
    const pill = make('button', 'live')
    pill.type = 'button'
    let live = true
    const show = (on) => {
      live = on
      pill.classList.toggle('off', !live)
      pill.replaceChildren(make('i', ''), document.createTextNode(live ? 'On' : 'Off'))
      pill.title = live ? `On: ${AGENT} reads each comment live` : `Off: ${AGENT} reads them all when you switch it back on`
    }
    show(true)
    const load = async () => {
      const res = await fetch(`${API}/live`, { cache: 'no-store' }).catch(() => null)
      if (res?.ok) show((await res.json()).live)
    }
    // Switching live reading harms nothing: only the in-view check, and a refusal says so on the pill itself.
    pill.addEventListener('click', async () => {
      if (!inView()) {
        pill.replaceChildren(document.createTextNode('Again'))
        pill.title = HIDDEN_BOX
        return setTimeout(() => show(live), 1200)
      }
      const res = await json('POST', '/live', { on: !live }).catch(() => null)
      if (res?.ok) show((await res.json()).live)
    })
    document.body.appendChild(pill)
    load()
    setInterval(load, 3000)
    return
  }

  // --- The box: a new comment, or a thread and its answer ------------------------------------------
  let pop = null
  let area = null
  let open = null
  // Writing: the box focused or holding text. The page part freezes while it is (no pin, toast or reload), and the
  // heartbeat makes the proxy hold the dev server's hot updates.
  const writing = () => Boolean(area && (area.value.trim() || (document.hasFocus() && document.activeElement === area)))
  let wasWriting = false
  const report = () => {
    if (writing() === wasWriting) return
    wasWriting = !wasWriting
    tellPage({ type: 'writing', on: wasWriting })
  }
  // The heartbeat goes out only while the box is in view: a hidden or covered copy of it, focused by a page script,
  // can't hold the hot updates or keep idle waiting.
  let typingTimer = null
  let beatAt = 0
  const typing = (on) => {
    clearInterval(typingTimer)
    beatAt = 0
    if (!on) return json('POST', '/typing', { on: false }).catch(() => {})
    const beat = () => {
      if (!inView() || performance.now() - beatAt < 4000) return
      beatAt = performance.now()
      json('POST', '/typing', { on: true }).catch(() => {})
    }
    beat()
    typingTimer = setInterval(beat, 500)
  }
  // The box's whole height, its thread unrolled: the page part sizes the frame to it, within the window.
  const size = () => {
    if (!pop) return
    const list = pop.querySelector('.thread')
    tellPage({ type: 'size', height: Math.ceil(pop.scrollHeight + (list ? list.scrollHeight - list.clientHeight : 0)) })
  }
  const sizer = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null

  // keep: the draft stays for the next time (Esc, another box); quiet: the page part closed it and knows; sent: what
  // the box held was sent (a text edit then stays on the page, rather than its words coming back).
  const close = (keep, quiet, sent = false) => {
    typing(false)
    sizer?.disconnect()
    pop?.remove()
    pop = area = open = null
    report()
    if (!quiet) tellPage({ type: 'close', keep, ...(sent ? { sent: true } : {}) })
  }
  const forget = (key) => {
    if (storage.get()?.key === key) storage.set(null)
    tellPage({ type: 'draft', key, has: false })
  }

  // optional: the box may send without words (a drawing, a text edit carry the request themselves).
  function box(placeholder, key, onSend, optional = false) {
    area = make('textarea', '')
    area.placeholder = placeholder
    area.setAttribute('aria-label', placeholder)
    area.autocomplete = 'off'
    const kept = storage.get()
    area.value = kept?.key === key ? kept.text || '' : ''
    const error = make('p', 'error')
    error.hidden = true
    const row = make('div', 'row')
    const cancel = make('button', '', 'Cancel')
    const sendBtn = make('button', 'send', 'Send')
    cancel.type = sendBtn.type = 'button'
    row.append(cancel, sendBtn)
    const mine = area
    const save = () => {
      storage.set({ key, text: mine.value })
      tellPage({ type: 'draft', key, has: Boolean(mine.value.trim()) })
      report()
    }
    const submit = async () => {
      const text = mine.value.trim()
      if (!text && !optional) return mine.focus()
      if (!inView()) {
        error.textContent = `${HIDDEN_BOX} Your text is kept.`
        error.hidden = false
        return size()
      }
      sendBtn.disabled = true
      const ok = await onSend(text).catch(() => false)
      sendBtn.disabled = false
      if (ok !== true) {
        error.textContent = ok ? `${ok} Your text is kept.` : 'Not sent: the comment server did not answer. Your text is kept.'
        error.hidden = false
        return
      }
      typing(false)
    }
    mine.addEventListener('input', save)
    mine.addEventListener('focus', () => { typing(true); report() })
    mine.addEventListener('blur', () => {
      if (!mine.value.trim()) typing(false)
      setTimeout(report)
    })
    // Enter sends; never while a dictation or an input method is still composing (dictation tools, IME).
    mine.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault()
        submit()
      }
    })
    sendBtn.addEventListener('click', (event) => {
      const why = rested(event) ? '' : UNSTEADY
      if (!why) return submit()
      error.textContent = why
      error.hidden = false
      size()
    })
    cancel.addEventListener('click', () => {
      forget(key)
      close(false)
    })
    return { nodes: [area, error, row], error }
  }
  const mount = () => {
    document.body.appendChild(pop)
    sizer?.observe(pop)
    size()
    area.focus()
    area.setSelectionRange(area.value.length, area.value.length)
    report()
  }

  handlers.set('open', (said) => {
    if (open) close(true, true)
    pointerOut()
    const key = String(said.key ?? '')
    if (said.kind === 'new') openNew(key, said)
    else if (said.kind === 'thread' && /^\w+$/.test(String(said.id))) openThread(key, String(said.id), said.quote, said.lit === true)
  })
  handlers.set('close', () => { if (open) close(true, true) })
  // Esc closes; what was written stays as a draft, back with the next Comment.
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open) close(true)
  }, true)

  // What the page part says was picked is the page's: shown and sent as data, never as the reviewer's words.
  // A text the reviewer edited on the page: its words before and after, as the page part says. They go as their own
  // field, the page's data, never inside the comment: the comment holds only what the reviewer typed in the box.
  function openNew(key, said) {
    const { edit: givenEdit, ...context } = said.context ?? {}
    const edit = typeof givenEdit?.before === 'string' && typeof givenEdit?.after === 'string' && givenEdit.after.trim()
      ? { before: givenEdit.before.replace(/\s+/g, ' ').trim().slice(0, 1800), after: givenEdit.after.replace(/\s+/g, ' ').trim().slice(0, 1800) }
      : null
    if (edit) return openEdit(key, context, edit)
    open = { kind: 'new', key }
    pop = make('div', 'pop')
    // A drawing made with the page's pen comes with the rest of what the page part says: data, checked by the proxy.
    const drawn = Array.isArray(context.drawing?.strokes) && context.drawing.strokes.length > 0
    const { nodes } = box('Your comment', key, async (words) => {
      // A comment that carries a drawing may go without words.
      const comment = words || '(drawing)'
      const res = await json('POST', '/threads', { ...context, comment })
      if (!res.ok) return refusal(res)
      const made = await res.json().catch(() => null)
      forget(key)
      close(false)
      // A proxy started before the pen keeps the comment and drops the drawing: the page part says so at once.
      tellPage({ type: 'changed', lost: drawn && !made?.drawing ? 'drawing' : '' })
      return true
    }, drawn)
    // Selected words lit in the page itself (the page part says so) aren't repeated above the box; otherwise they're quoted.
    const quote = String(context.quote ?? '')
    const head = quote ? (said.lit === true ? null : make('p', 'ctx quote', `From the page: “${quote}”`)) : make('p', 'ctx', `From the page: ${String(said.said ?? '')}`)
    pop.append(...[head, drawn ? make('p', 'ctx', 'With the drawing on the page.') : null].filter(Boolean), ...nodes)
    mount()
  }

  // The box for a text edited on the page: Before and After shown in full, an optional note, and Enter or Send sends
  // the change; Esc or Cancel tells the page part to put its words back.
  function openEdit(key, context, edit) {
    open = { kind: 'new', key }
    pop = make('div', 'pop')
    const { nodes } = box('Add a note (optional)', key, async (note) => {
      const res = await json('POST', '/threads', { ...context, edit, comment: note || '(text edit)' })
      if (!res.ok) return refusal(res)
      const made = await res.json().catch(() => null)
      forget(key)
      close(false, false, true)
      // A proxy started before the T keeps the comment and drops the edit: the page part says so at once.
      tellPage({ type: 'changed', lost: made?.edit ? '' : 'edit' })
      return true
    }, true)
    area.style.minHeight = '56px'
    nodes[2].lastChild.textContent = 'Send the edit'
    const line = (label, text, className) => {
      const p = make('p', `ctx diff${className ? ` ${className}` : ''}`)
      p.append(make('b', '', `${label}: `), text)
      return p
    }
    pop.append(make('p', 'ctx', 'Text edit, from the page: your version goes to the source.'), line('Before', edit.before), line('After', edit.after, 'after'), ...nodes)
    mount()
  }

  function openThread(key, id, quote, lit = false) {
    open = { kind: 'thread', key, id }
    pop = make('div', 'pop')
    const list = make('div', 'thread')
    let shown = ''
    // The newest message in view: at opening, and when one arrives (not on a refresh with nothing new, so a scroll back
    // through the thread stays where the reviewer left it).
    const fill = (one) => {
      const before = list.childElementCount
      list.textContent = ''
      for (const message of one.messages) {
        const p = make('p', `msg ${message.by === 'claude' ? 'claude' : 'owner'}`)
        p.append(make('b', '', message.by === 'claude' ? AGENT : 'You'), String(message.text))
        list.appendChild(p)
      }
      if (one.working) list.appendChild(make('p', 'msg working', `${AGENT} is working on it`))
      shown = JSON.stringify([one.messages.length, one.working])
      requestAnimationFrame(() => {
        list.classList.toggle('scrolls', list.scrollHeight > list.clientHeight + 1)
        if (list.childElementCount !== before) list.scrollTop = list.scrollHeight
        size()
      })
    }
    // The thread as the proxy has it, read here and not taken from the page; again every 3 s while the box is open, and
    // filled in again only while the reviewer isn't writing.
    const load = async () => {
      const res = await fetch(`${API}/threads/${id}`, { cache: 'no-store' }).catch(() => null)
      if (open?.id !== id || !res?.ok) return
      const one = await res.json()
      if ((!shown || !writing()) && JSON.stringify([one.messages.length, one.working]) !== shown) fill(one)
    }
    const { nodes, error } = box('Your answer', key, async (answer) => {
      const res = await json('POST', `/threads/${id}/messages`, { text: answer })
      if (!res.ok) return refusal(res)
      const updated = await res.json()
      area.value = ''
      forget(key)
      fill(updated)
      tellPage({ type: 'changed' })
      return true
    })
    area.style.minHeight = '64px'
    nodes[2].firstChild.textContent = 'Close'
    const failed = (text) => {
      error.textContent = text
      error.hidden = false
      size()
    }
    // The reviewer can take a comment back: Delete, then once more within 4 s, so a slip never loses a thread.
    const del = make('button', 'del', 'Delete')
    del.type = 'button'
    let armed = 0
    let armedAt = 0
    del.addEventListener('click', async (event) => {
      const why = refused(event)
      if (why) return failed(why)
      if (!armed) {
        del.textContent = 'Delete for good?'
        del.classList.add('armed')
        armedAt = performance.now()
        armed = setTimeout(() => { armed = 0; del.textContent = 'Delete'; del.classList.remove('armed') }, 4000)
        return
      }
      // A double click or a double tap isn't a yes: the second click counts once the question has been up a moment.
      if (performance.now() - armedAt < 500) return
      clearTimeout(armed)
      armed = 0
      const res = await json('DELETE', `/threads/${id}`, {}).catch(() => null)
      if (!res?.ok) return failed((res && (await refusal(res))) || 'Not deleted: the comment server did not answer.')
      forget(key)
      close(false)
      tellPage({ type: 'changed' })
    })
    // Done closes the comment without an answer and keeps its change; Delete takes the comment and its change back.
    const end = make('button', 'end', 'Done')
    end.type = 'button'
    end.title = 'Close this comment and keep the change'
    end.addEventListener('click', async (event) => {
      const why = refused(event)
      if (why) return failed(why)
      const res = await json('POST', `/threads/${id}/done`, {}).catch(() => null)
      if (!res?.ok) return failed((res && (await refusal(res))) || 'Not closed: the comment server did not answer.')
      forget(key)
      close(false)
      tellPage({ type: 'changed' })
    })
    del.title = `Take this comment back: ${AGENT} undoes its change`
    nodes[2].prepend(del, end)
    if (quote && !lit) pop.append(make('p', 'ctx quote', `From the page: “${String(quote)}”`))
    pop.append(list, ...nodes)
    mount()
    load()
    const timer = setInterval(() => (open?.id === id ? load() : clearInterval(timer)), 3000)
  }
})()
