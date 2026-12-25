import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Window } from 'happy-dom'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const SETTINGS_KEY = 'dsh.annotation.settings.v1'
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))

function selectText(window, node) {
  const range = window.document.createRange()
  range.selectNodeContents(node)
  const selection = window.getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
  window.document.dispatchEvent(new window.Event('selectionchange'))
}

function installVoiceFakes(window) {
  const calls = { transcribe: [] }
  const speech = {
    async catalog() {
      return { ok: true, value: {
        providers: [{ id: 'fake', name: 'Fake', location: 'cloud', languages: ['auto', 'zh'],
          preparation: { phase: 'ready' } }],
        selection: { mode: 'explicit', providerId: 'fake', language: 'zh' },
        maxDurationSeconds: 30,
        maxAudioBytes: 4 * 1024 * 1024,
      } }
    },
    async transcribe(request) {
      calls.transcribe.push(request)
      return { ok: true, value: { text: '语音文字' } }
    },
  }
  Object.defineProperty(window.navigator, 'mediaDevices', {
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    configurable: true,
  })
  window.MediaRecorder = class {
    constructor() {
      this.state = 'inactive'
      this.mimeType = 'audio/webm'
      this.ondataavailable = null
      this.onerror = null
      this.onstop = null
    }
    start() { this.state = 'recording' }
    stop() {
      this.state = 'inactive'
      if (typeof this.ondataavailable === 'function') {
        this.ondataavailable({ data: new window.Blob(['fake-audio']) })
      }
      if (typeof this.onstop === 'function') this.onstop()
    }
  }
  window.OfflineAudioContext = class {
    constructor(channels, length, sampleRate) {
      this.length = length
      this.sampleRate = sampleRate
      this.destination = {}
    }
    async decodeAudioData() { return { duration: 0.25 } }
    createBufferSource() { return { buffer: null, connect() {}, start() {} } }
    async startRendering() {
      return { getChannelData: () => new Float32Array(Math.max(1, this.length)) }
    }
  }
  return { speech, calls }
}

function mount(initialSettings, options = {}) {
  const window = new Window({ url: 'http://localhost/' })
  const { document } = window
  document.body.innerHTML = '<div data-chat-flow-kind="assistant-step">'
    + '<p id="source">Selectable assistant reply text</p>'
    + '<p id="next">Next passage for the next annotation</p>'
    + '</div>'
    + (options.composer === true ? '<div data-composer-card><div data-composer-input></div></div>' : '')
  let composerDraft = ''
  window.Range.prototype.getBoundingClientRect = () => ({
    x: 100, y: 100, left: 100, top: 100, right: 300, bottom: 120, width: 200, height: 20,
  })
  if (initialSettings !== undefined) {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(initialSettings))
  } else {
    window.localStorage.removeItem(SETTINGS_KEY)
  }
  // 固定一个会话；必须在 apply 前写入，否则插件 1s 的会话切换轮询会误判为切会话。
  window.localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: 's1' }))
  const voice = options.voice === true ? installVoiceFakes(window) : null
  window.__ModuleLoader__ = { load(definition) { window.__PLUGIN__ = definition } }
  window.eval(source)
  const plugin = window.__PLUGIN__.factory(() => ({}))
  const scoped = { id: 's1' }
  const composerState = {
    getSnapshot: () => ({ draft: composerDraft }),
    subscribe: () => () => {},
  }
  const composerShell = {
    state: composerState,
    setDraft: (value) => { composerDraft = value },
  }
  const ctx = {
    sessions: {
      list: { getSnapshot: () => ({ ids: [], byId: {} }), subscribe: () => () => {} },
      scope: () => (options.composer === true ? scoped : undefined),
    },
    conversation: { input: { for: (value) => {
      if (options.composer === true && value === scoped) return composerShell
      throw new Error('no session in fixture')
    } } },
    get: (name) => {
      if (voice !== null) {
        if (name === 'remote.speech') return voice.speech
        if (name === 'remote') return { speech: voice.speech }
      }
      return undefined
    },
  }
  const cleanup = plugin.apply(ctx)
  const sourceNode = document.getElementById('source')
  const nextNode = document.getElementById('next')
  return {
    window,
    document,
    sourceNode,
    nextNode,
    getComposerDraft: () => composerDraft,
    speechCalls: voice === null ? { transcribe: [] } : voice.calls,
    async selectAndSettle() {
      selectText(window, sourceNode)
      await wait(300)
    },
    async close() {
      cleanup()
      await window.happyDOM.close()
    },
  }
}

function settingCheckbox(document, key) {
  return document.querySelector('[data-annotation-setting="' + key + '"]')
}

function pendingQuotes(window) {
  const raw = window.localStorage.getItem('dsh.annotation.pending.v1.s1')
  return raw === null ? [] : JSON.parse(raw)
}

function pressedKeys(document, attribute) {
  return [...document.querySelectorAll('[' + attribute + ']')]
    .filter(button => button.getAttribute('aria-pressed') === 'true')
    .map(button => button.getAttribute(attribute))
}

function setCurrentSession(window) {
  window.localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: 's1' }))
}

/** 模拟框外左键单击（pointerdown + pointerup，插件要等 pointerup 判断是否拖选了文字）。 */
async function outsideClick(fixture) {
  const { window, document } = fixture
  document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  document.body.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, button: 0 }))
  await wait(20)
}

/** 模拟框外按住拖选一段新文字。 */
async function outsideDragSelect(fixture, node) {
  const { window, document } = fixture
  document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button: 0 }))
  selectText(window, node)
  document.body.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, button: 0 }))
  await wait(20)
}

test('选中文字直接打开批注编辑框：不显示工具条、不抢选区焦点、语音缺失时给出提示', async () => {
  const fixture = mount()
  try {
    await fixture.selectAndSettle()
    const { document, window } = fixture
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card, '应直接出现批注编辑框')
    assert.equal(document.querySelector('.dsh-ann-bar'), null, '不应先出现「批注」工具条')
    assert.equal(card.querySelector('.dsh-ann-card-title').textContent, '添加批注')
    assert.equal(document.activeElement.tagName, 'BODY', '自动打开的编辑框不应抢焦点')
    assert.match(window.getSelection().toString(), /Selectable assistant reply text/)
    const mic = card.querySelector('.dsh-ann-mic')
    assert.ok(mic, '批注框应有麦克风按钮')
    assert.equal(mic.disabled, true, '没有语音服务时麦克风禁用')
    const status = card.querySelector('.dsh-ann-voice-status')
    assert.match(status.textContent, /语音输入不可用/)
    assert.equal(status.style.display, 'block')
  } finally {
    await fixture.close()
  }
})

test('设置开关可切换 autoOpen 并持久化；关闭后重新选中先出现「批注」工具条', async () => {
  const fixture = mount()
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    card.querySelector('.dsh-ann-ghost').click()
    const checkbox = settingCheckbox(document, 'autoOpen')
    assert.ok(checkbox)
    assert.equal(checkbox.checked, true)
    checkbox.checked = false
    checkbox.dispatchEvent(new window.Event('change', { bubbles: true }))
    assert.deepEqual(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)), {
      autoOpen: false, autoVoice: true, outsideClicks: 2, selectionBehavior: 'count',
      affirmMode: 'ok', defaultMode: 'ask', replyOrganization: 'auto',
    })
    assert.equal(settingCheckbox(document, 'autoOpen').checked, false)
    assert.equal(settingCheckbox(document, 'outsideClicks').value, '2')
    assert.equal(settingCheckbox(document, 'selectionBehavior').value, 'count')
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    await wait(120) // 设置按钮点击后的 80ms ignoreUntil 窗口
    await fixture.selectAndSettle()
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    const bar = document.querySelector('.dsh-ann-bar')
    assert.ok(bar, '关闭 autoOpen 后应先出现工具条')
    assert.match(bar.textContent, /批注/)
  } finally {
    await fixture.close()
  }
})

test('autoVoice 关闭时打开批注框不自动启动语音，也不显示语音错误', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    await fixture.selectAndSettle()
    const card = fixture.document.querySelector('.dsh-ann-card')
    assert.ok(card)
    assert.equal(card.querySelector('.dsh-ann-voice-status').style.display, 'none')
    const settingsButton = card.querySelector('.dsh-ann-ghost')
    settingsButton.click()
    assert.equal(settingCheckbox(fixture.document, 'autoVoice').checked, false)
  } finally {
    await fixture.close()
  }
})

test('框外点击次数与拖选分支设置可切换并持久化', async () => {
  const fixture = mount()
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    card.querySelector('.dsh-ann-ghost').click()
    const clickSelect = settingCheckbox(document, 'outsideClicks')
    assert.equal(clickSelect.value, '2')
    clickSelect.value = '1'
    clickSelect.dispatchEvent(new window.Event('change', { bubbles: true }))
    assert.equal(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)).outsideClicks, 1)
    const selectionSelect = settingCheckbox(document, 'selectionBehavior')
    assert.equal(selectionSelect.value, 'count')
    selectionSelect.value = 'switch'
    selectionSelect.dispatchEvent(new window.Event('change', { bubbles: true }))
    assert.equal(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)).selectionBehavior, 'switch')
    assert.equal(settingCheckbox(document, 'selectionBehavior').value, 'switch')
  } finally {
    await fixture.close()
  }
})

test('自动批注框未交互时：复制键、点击别处、右键都会取消；交互后点框外改为保存', async () => {
  const fixture = mount()
  try {
    const { document, window, sourceNode } = fixture
    const reopen = async () => {
      window.getSelection().removeAllRanges()
      document.dispatchEvent(new window.Event('selectionchange'))
      await fixture.selectAndSettle()
      const card = document.querySelector('.dsh-ann-card')
      assert.ok(card, '应重新打开批注框')
      return card
    }
    await fixture.selectAndSettle()
    assert.ok(document.querySelector('.dsh-ann-card'))
    sourceNode.dispatchEvent(new window.Event('copy', { bubbles: true }))
    assert.equal(document.querySelector('.dsh-ann-card'), null, '复制键应取消自动批注')
    assert.ok(document.querySelector('[data-annotation-for-dsh]') !== null)

    await reopen()
    await outsideClick(fixture)
    assert.equal(document.querySelector('.dsh-ann-card'), null, '点击别处应取消自动批注')

    await reopen()
    document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button: 2 }))
    assert.equal(document.querySelector('.dsh-ann-card'), null, '右键（pointerdown）应取消自动批注')

    const card = await reopen()
    const textarea = card.querySelector('.dsh-ann-input')
    textarea.focus()
    assert.equal(document.activeElement, textarea)
    textarea.value = '手写批注'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    await outsideClick(fixture)
    assert.ok(document.querySelector('.dsh-ann-card'), '默认两下：交互后第一下框外点击只预览')
    await outsideClick(fixture)
    assert.equal(document.querySelector('.dsh-ann-card'), null, '第二下框外点击应保存并关闭')
    assert.equal(pendingQuotes(window)[0].note, '手写批注')
  } finally {
    await fixture.close()
  }
})

test('录音中点击批注框内常规位置（如文本框）停止并识别；点击设置按钮不停止', async () => {
  const fixture = mount(undefined, { voice: true })
  try {
    const { document } = fixture
    await fixture.selectAndSettle()
    await wait(60)
    let card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    let status = card.querySelector('.dsh-ann-voice-status')
    assert.match(status.textContent, /正在录音/)
    assert.match(status.textContent, /点击小窗或麦克风结束/)

    // 点击设置按钮属于控件操作，不应停止录音，而且重渲染后录音状态仍在。
    card.querySelector('.dsh-ann-ghost').click()
    await wait(20)
    card = document.querySelector('.dsh-ann-card')
    assert.match(card.querySelector('.dsh-ann-voice-status').textContent, /正在录音/)
    assert.equal(fixture.speechCalls.transcribe.length, 0)

    // 点击普通区域（文本框）应停止并识别。
    card.querySelector('.dsh-ann-input').click()
    await wait(80)
    assert.equal(fixture.speechCalls.transcribe.length, 1)
    const request = fixture.speechCalls.transcribe[0]
    assert.equal(request.providerId, 'fake')
    assert.equal(request.language, 'zh')
    const wav = Buffer.from(request.audioBase64, 'base64')
    assert.equal(wav.subarray(0, 4).toString(), 'RIFF')
    assert.equal(wav.readUInt32LE(24), 16000)
    const textarea = document.querySelector('.dsh-ann-input')
    assert.equal(textarea.value, '语音文字')
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /已插入语音文字/)
  } finally {
    await fixture.close()
  }
})

test('默认两下：录音中第一下左键框外停止识别并留在框内预览，第二下保存并关闭', async () => {
  const fixture = mount(undefined, { voice: true })
  try {
    const { document, window } = fixture
    setCurrentSession(window)
    await fixture.selectAndSettle()
    await wait(60)
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /正在录音/)
    await outsideClick(fixture)
    await wait(120)
    assert.ok(document.querySelector('.dsh-ann-card'), '第一下框外点击后批注框应保留供预览')
    assert.equal(fixture.speechCalls.transcribe.length, 1)
    assert.equal(pendingQuotes(window).length, 0, '第一下不应保存')
    assert.match(document.querySelector('.dsh-ann-input').value, /语音文字/)
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /再点一下框外保存/)
    await outsideClick(fixture)
    await wait(50)
    assert.equal(document.querySelector('.dsh-ann-card'), null, '第二下框外点击后应保存并关闭')
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.match(saved[0].text, /Selectable assistant reply text/)
    assert.equal(saved[0].note, '语音文字')
  } finally {
    await fixture.close()
  }
})

test('outsideClicks 设置为 1 时，框外左键点一下即停止识别、保存并关闭', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: true, outsideClicks: 1, selectionBehavior: 'count' }, { voice: true })
  try {
    const { document, window } = fixture
    setCurrentSession(window)
    await fixture.selectAndSettle()
    await wait(60)
    await outsideClick(fixture)
    await wait(120)
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    assert.equal(fixture.speechCalls.transcribe.length, 1)
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].note, '语音文字')
  } finally {
    await fixture.close()
  }
})

test('录音结束后点框外保存批注', async () => {
  const fixture = mount(undefined, { voice: true })
  try {
    const { document, window } = fixture
    setCurrentSession(window)
    await fixture.selectAndSettle()
    await wait(60)
    document.querySelector('.dsh-ann-mic').click()
    await wait(100)
    assert.match(document.querySelector('.dsh-ann-input').value, /语音文字/)
    await outsideClick(fixture)
    assert.ok(document.querySelector('.dsh-ann-card'), '第一下只预览')
    await outsideClick(fixture)
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].note, '语音文字')
  } finally {
    await fixture.close()
  }
})

test('默认：拖选其他文字也算一次框外动作，两次框外动作后保存并打开下一条', async () => {
  const fixture = mount(undefined, { voice: true })
  try {
    const { document, window, nextNode } = fixture
    setCurrentSession(window)
    await fixture.selectAndSettle()
    await wait(60)
    // 第一次框外动作是拖选下一段文字：默认只停止/识别进框内预览，不保存。
    await outsideDragSelect(fixture, nextNode)
    await wait(120)
    assert.equal(pendingQuotes(window).length, 0, '默认两下：第一次拖选不立即保存')
    let card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    assert.match(card.querySelector('.dsh-ann-quote').textContent, /Selectable assistant reply text/)
    assert.match(card.querySelector('.dsh-ann-input').value, /语音文字/)
    assert.match(window.getSelection().toString(), /Next passage for the next annotation/)
    // 第二次框外动作（普通点击）达到次数：保存当前，并打开之前拖选的下一条。
    await outsideClick(fixture)
    await wait(120)
    assert.equal(pendingQuotes(window).length, 1, '当前批注应已保存')
    assert.equal(pendingQuotes(window)[0].note, '语音文字')
    await wait(500)
    card = document.querySelector('.dsh-ann-card')
    assert.ok(card, '应自动打开下一条批注框')
    assert.match(card.querySelector('.dsh-ann-quote').textContent, /Next passage for the next annotation/)
    await wait(60)
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /正在录音/)
    assert.equal(fixture.speechCalls.transcribe.length, 1, '下一条还没停止，不应再发识别请求')
  } finally {
    await fixture.close()
  }
})

test('selectionBehavior=switch 时，拖选其他文字立即保存当前并打开下一条', async () => {
  const fixture = mount({
    autoOpen: true, autoVoice: true, outsideClicks: 2, selectionBehavior: 'switch',
  }, { voice: true })
  try {
    const { document, window, nextNode } = fixture
    setCurrentSession(window)
    await fixture.selectAndSettle()
    await wait(60)
    await outsideDragSelect(fixture, nextNode)
    await wait(120)
    assert.equal(pendingQuotes(window).length, 1, 'switch 模式第一次拖选就应保存')
    assert.equal(pendingQuotes(window)[0].note, '语音文字')
    await wait(500)
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card, '应自动打开下一条批注框')
    assert.match(card.querySelector('.dsh-ann-quote').textContent, /Next passage for the next annotation/)
    await wait(60)
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /正在录音/)
  } finally {
    await fixture.close()
  }
})

test('录音中右键取消当前批注，不保存也不识别', async () => {
  const fixture = mount(undefined, { voice: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    await wait(60)
    document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button: 2 }))
    await wait(60)
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    assert.equal(fixture.speechCalls.transcribe.length, 0)
    assert.equal(pendingQuotes(window).length, 0)
  } finally {
    await fixture.close()
  }
})

test('拖拽选区时按住鼠标不打开批注框，松开鼠标后才打开', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    const { document, window, sourceNode } = fixture
    document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    selectText(window, sourceNode)
    await wait(320)
    assert.equal(document.querySelector('.dsh-ann-card'), null, '鼠标按住期间不应打开批注框')
    document.body.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, button: 0 }))
    await wait(320)
    assert.ok(document.querySelector('.dsh-ann-card'), '松开鼠标后才应打开批注框')
  } finally {
    await fixture.close()
  }
})

test('语音转写按批注文本框的光标/选区插入，而不是追加到末尾', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false }, { voice: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    const textarea = card.querySelector('.dsh-ann-input')
    textarea.value = 'abcd'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    textarea.focus()
    textarea.setSelectionRange(1, 3)
    textarea.dispatchEvent(new window.Event('select', { bubbles: true }))
    textarea.blur()
    document.querySelector('.dsh-ann-mic').click()
    await wait(60)
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /正在录音/)
    document.querySelector('.dsh-ann-mic').click()
    await wait(100)
    assert.equal(textarea.value, 'a语音文字d')
    assert.equal(document.querySelector('.dsh-ann-input').selectionStart, 5)
  } finally {
    await fixture.close()
  }
})

test('批注小窗语音按钮通过 voice-edit 桥接处理后再插入', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false }, { voice: true })
  try {
    const { document, window } = fixture
    const calls = []
    window.__dshVoiceEdit = {
      version: 1,
      processInsertion(draft, start, end, text, channel) {
        calls.push({ draft, start, end, text, channel })
        const processed = text === '语音文字' ? '语音纠正' : text
        return { draft: draft.slice(0, start) + processed + draft.slice(end), caret: start + processed.length }
      },
    }
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    const textarea = card.querySelector('.dsh-ann-input')
    textarea.value = 'ab'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    textarea.focus()
    textarea.setSelectionRange(1, 1)
    textarea.dispatchEvent(new window.Event('select', { bubbles: true }))
    textarea.blur()
    document.querySelector('.dsh-ann-mic').click()
    await wait(60)
    document.querySelector('.dsh-ann-mic').click()
    await wait(100)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].channel, 'voice')
    assert.equal(calls[0].draft, 'ab')
    assert.equal(calls[0].start, 1)
    assert.equal(calls[0].end, 1)
    assert.equal(calls[0].text, '语音文字')
    assert.equal(document.querySelector('.dsh-ann-input').value, 'a语音纠正b')
    assert.equal(document.querySelector('.dsh-ann-input').selectionStart, 5)
  } finally {
    await fixture.close()
  }
})

test('批注小窗粘贴通过 voice-edit 桥接替换选区并触发 input；桥接未处理时保留原生粘贴', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    const { document, window } = fixture
    const calls = []
    window.__dshVoiceEdit = {
      version: 1,
      processInsertion(draft, start, end, text, channel) {
        calls.push({ draft, start, end, text, channel })
        if (channel === 'paste' && text === '不处理') return null
        return { draft: draft.slice(0, start) + '纠正' + draft.slice(end), caret: start + 2 }
      },
    }
    await fixture.selectAndSettle()
    const textarea = document.querySelector('.dsh-ann-input')
    assert.ok(textarea)
    textarea.value = 'ab'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    textarea.focus()
    textarea.setSelectionRange(1, 1)
    let inputEvents = 0
    textarea.addEventListener('input', function () { inputEvents += 1 })

    const paste = new window.Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: function (type) { return type === 'text/plain' ? '语音文字' : '' } },
    })
    textarea.dispatchEvent(paste)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].channel, 'paste')
    assert.equal(calls[0].draft, 'ab')
    assert.equal(calls[0].start, 1)
    assert.equal(calls[0].end, 1)
    assert.equal(calls[0].text, '语音文字')
    assert.equal(paste.defaultPrevented, true)
    assert.equal(textarea.value, 'a纠正b')
    assert.equal(textarea.selectionStart, 3)
    assert.equal(inputEvents, 1)

    const untouched = new window.Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(untouched, 'clipboardData', {
      value: { getData: function (type) { return type === 'text/plain' ? '不处理' : '' } },
    })
    textarea.dispatchEvent(untouched)
    assert.equal(calls.length, 2)
    assert.equal(untouched.defaultPrevented, false)
    assert.equal(textarea.value, 'a纠正b')
  } finally {
    await fixture.close()
  }
})

test('模式有问/肯定/补/改四档：肯定默认叫好，可改成对或定，滚轮切换不代存', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    const { document, window } = fixture
    const railButtons = () => [...document.querySelectorAll('[data-annotation-rail-mode]')]
    assert.deepEqual(railButtons().map(button => button.getAttribute('data-annotation-rail-mode')), ['ask', 'affirm', 'supplement', 'change'])
    assert.deepEqual(railButtons().map(button => button.textContent), ['问', '好', '补', '改'])
    assert.equal(railButtons()[0].parentElement.textContent, '问好补改', '左侧不应再显示「模式」标签行')
    assert.equal(document.querySelector('[data-annotation-mode-rail]').getAttribute('title'), null, '滚轮提示已移到 README')
    assert.deepEqual(pressedKeys(document, 'data-annotation-rail-mode'), ['ask'])
    railButtons()[1].click()
    assert.deepEqual(pressedKeys(document, 'data-annotation-rail-mode'), ['affirm'])
    railButtons()[0].click()
    assert.deepEqual(pressedKeys(document, 'data-annotation-rail-mode'), ['ask'])
    await fixture.selectAndSettle()
    let card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    assert.deepEqual([...card.querySelectorAll('[data-annotation-mode]')].map(button => button.textContent), ['问', '好', '补', '改'])
    assert.equal(card.querySelector('.dsh-ann-mode-row').textContent, '问好补改', '小窗也不应再显示「模式」标签')
    assert.equal(card.querySelector('.dsh-ann-mode-row').getAttribute('title'), null)
    assert.deepEqual(pressedKeys(document, 'data-annotation-mode'), ['ask'])
    card.querySelector('.dsh-ann-mode-row').dispatchEvent(new window.WheelEvent('wheel', { deltaY: 24, bubbles: true, cancelable: true }))
    assert.deepEqual(pressedKeys(document, 'data-annotation-mode'), ['affirm'])
    assert.deepEqual(pressedKeys(document, 'data-annotation-rail-mode'), ['ask'], '小窗内切换模式不应让左侧跳动')
    assert.equal(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)).defaultMode, 'ask', '小窗内切模式不改全局默认')
    assert.equal(pendingQuotes(window).length, 0, '滚轮只切换模式，不代存')
    card.querySelector('.dsh-ann-ghost').click()
    const select = settingCheckbox(document, 'affirmMode')
    assert.ok(select)
    assert.equal(select.value, 'ok')
    assert.deepEqual([...select.options].map(option => [option.value, option.textContent]), [
      ['ok', '好'], ['yes', '对'], ['ding', '定'],
    ])
    assert.match(select.closest('label').querySelector('.dsh-ann-setting-hint').textContent, /定了/)
    select.value = 'ding'
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
    assert.equal(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)).affirmMode, 'ding')
    card = document.querySelector('.dsh-ann-card')
    assert.deepEqual([...card.querySelectorAll('[data-annotation-mode]')].map(button => button.textContent), ['问', '定', '补', '改'])
    assert.deepEqual(railButtons().map(button => button.textContent), ['问', '定', '补', '改'])
    assert.deepEqual(pressedKeys(document, 'data-annotation-mode'), ['affirm'])
    assert.deepEqual(pressedKeys(document, 'data-annotation-rail-mode'), ['ask'], '改肯定标签也不改全局默认高亮')
    assert.equal(pendingQuotes(window).length, 0)
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  } finally {
    await fixture.close()
  }
})

test('小窗里未选中的问/补/改只切换，已选中的问再点才完成', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    const textarea = card.querySelector('.dsh-ann-input')
    textarea.value = '手写批注'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    for (const mode of ['supplement', 'change']) {
      card.querySelector('[data-annotation-mode="' + mode + '"]').click()
      assert.ok(document.querySelector('.dsh-ann-card'), '点' + mode + '不应完成批注')
      assert.equal(document.querySelector('.dsh-ann-input').value, '手写批注')
      assert.deepEqual(pressedKeys(document, 'data-annotation-mode'), [mode])
      assert.equal(pendingQuotes(window).length, 0)
    }
    // 现在选中的是「改」，点「问」只切换；再点已经选中的「问」才完成。
    card.querySelector('[data-annotation-mode="ask"]').click()
    assert.ok(document.querySelector('.dsh-ann-card'), '未选中的问只切换，不完成')
    assert.deepEqual(pressedKeys(document, 'data-annotation-mode'), ['ask'])
    assert.equal(pendingQuotes(window).length, 0)
    card.querySelector('[data-annotation-mode="ask"]').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null, '已选中的问再点应完成')
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].mode, 'ask')
    assert.equal(saved[0].note, '手写批注')
  } finally {
    await fixture.close()
  }
})

test('小窗里点肯定完成并保留手写内容', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    const textarea = card.querySelector('.dsh-ann-input')
    textarea.value = '手写批注'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    card.querySelector('[data-annotation-mode="affirm"]').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null, '点肯定应直接完成')
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].mode, 'affirm')
    assert.equal(saved[0].note, '手写批注')
  } finally {
    await fixture.close()
  }
})

test('小窗里点模式完成时丢弃纯语音识别内容', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: true }, { voice: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    await wait(60)
    let card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    card.querySelector('.dsh-ann-mic').click()
    await wait(100)
    assert.equal(document.querySelector('.dsh-ann-input').value, '语音文字')
    card.querySelector('[data-annotation-mode="affirm"]').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].mode, 'affirm')
    assert.equal(saved[0].note, '')
  } finally {
    await fixture.close()
  }
})

test('左侧模式栏只改全局默认，不影响已经打开的小窗', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    assert.ok(document.querySelector('.dsh-ann-card'))
    for (const mode of ['supplement', 'change', 'affirm', 'ask']) {
      document.querySelector('[data-annotation-rail-mode="' + mode + '"]').click()
      assert.ok(document.querySelector('.dsh-ann-card'), '选' + mode + '不应完成批注')
      assert.deepEqual(pressedKeys(document, 'data-annotation-mode'), ['ask'], '左栏不应改动小窗内的模式')
      assert.deepEqual(pressedKeys(document, 'data-annotation-rail-mode'), [mode])
      assert.equal(pendingQuotes(window).length, 0)
    }
    assert.equal(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)).defaultMode, 'ask')
  } finally {
    await fixture.close()
  }
})

test('左侧默认肯定时，选中文字直接生成批注，不打开小窗', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false, defaultMode: 'affirm' })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    assert.equal(document.querySelector('.dsh-ann-card'), null, '不应打开小窗')
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].mode, 'affirm')
    assert.equal(saved[0].note, '')
    assert.match(saved[0].text, /Selectable assistant reply text/)
    await fixture.selectAndSettle()
    assert.equal(pendingQuotes(window).length, 1, '同一段不应重复生成')
  } finally {
    await fixture.close()
  }
})

test('默认自动语音开着时，切换模式不中断语音，点肯定才完成并丢弃语音', async () => {
  const fixture = mount(undefined, { voice: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    await wait(60)
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    assert.match(card.querySelector('.dsh-ann-voice-status').textContent, /正在录音/)
    card.querySelector('[data-annotation-mode="supplement"]').click()
    assert.ok(document.querySelector('.dsh-ann-card'), '点补不应完成')
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /正在录音/, '点补不应中断语音')
    assert.equal(pendingQuotes(window).length, 0)
    card.querySelector('[data-annotation-mode="ask"]').click()
    assert.ok(document.querySelector('.dsh-ann-card'), '未选中的问只切换，不应完成')
    assert.match(document.querySelector('.dsh-ann-voice-status').textContent, /正在录音/, '切换到问不应中断语音')
    assert.equal(pendingQuotes(window).length, 0)
    card.querySelector('[data-annotation-mode="affirm"]').click()
    await wait(120)
    assert.equal(document.querySelector('.dsh-ann-card'), null, '点肯定应直接保存并关闭')
    const saved = pendingQuotes(window)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].mode, 'affirm')
    assert.equal(saved[0].note, '')
    assert.equal(fixture.speechCalls.transcribe.length, 0, '不应为了空批注再识别语音')
  } finally {
    await fixture.close()
  }
})

test('肯定标签选「对」时，批注块使用 [yes]，提示不擅自假定选项', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false, affirmMode: 'yes' }, { composer: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    card.querySelector('[data-annotation-mode="affirm"]').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    const input = document.querySelector('[data-composer-input]')
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    const draft = fixture.getComposerDraft()
    assert.match(draft, /1\. \[yes\]/)
    assert.doesNotMatch(draft, /\[ok\]/)
    assert.match(draft, /\[yes\]=肯定/)
    assert.match(draft, /界面上叫「对」/)
    assert.match(draft, /\[supplement\]=补充说明/)
    assert.match(draft, /\[change\]=修改/)
    assert.match(draft, /不要擅自假定/)
    assert.doesNotMatch(draft, /\{marker\}|\{label\}/)
  } finally {
    await fixture.close()
  }
})

test('补/改批注保留各自标签，发送时带 [supplement]/[change]', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false }, { composer: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    let card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    card.querySelector('[data-annotation-mode="supplement"]').click()
    assert.ok(document.querySelector('.dsh-ann-card'), '点补不应完成')
    let textarea = card.querySelector('.dsh-ann-input')
    textarea.value = '补充说明内容'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    card.querySelector('.dsh-ann-action').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    assert.equal(pendingQuotes(window)[0].mode, 'supplement')
    assert.equal(pendingQuotes(window)[0].note, '补充说明内容')
    selectText(window, fixture.nextNode)
    await wait(300)
    card = document.querySelector('.dsh-ann-card')
    assert.ok(card, '应重新打开下一条批注框')
    card.querySelector('[data-annotation-mode="change"]').click()
    assert.ok(document.querySelector('.dsh-ann-card'), '点改不应完成')
    textarea = card.querySelector('.dsh-ann-input')
    textarea.value = '改成新的说法'
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }))
    card.querySelector('.dsh-ann-action').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    const pending = pendingQuotes(window)
    assert.equal(pending.length, 2)
    assert.deepEqual(pending.map(quote => quote.mode), ['supplement', 'change'])
    const input = document.querySelector('[data-composer-input]')
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    const draft = fixture.getComposerDraft()
    assert.match(draft, /1\. \[supplement\]/)
    assert.match(draft, /2\. \[change\]/)
    assert.match(draft, /补充说明内容/)
    assert.match(draft, /改成新的说法/)
  } finally {
    await fixture.close()
  }
})

test('肯定标签选「定」时，批注块用 [ok] 并说明界面上叫「定」', async () => {
  const fixture = mount({ autoOpen: true, autoVoice: false, affirmMode: 'ding' }, { composer: true })
  try {
    const { document, window } = fixture
    await fixture.selectAndSettle()
    const card = document.querySelector('.dsh-ann-card')
    assert.ok(card)
    assert.deepEqual([...card.querySelectorAll('[data-annotation-mode]')].map(button => button.textContent), ['问', '定', '补', '改'])
    card.querySelector('[data-annotation-mode="affirm"]').click()
    assert.equal(document.querySelector('.dsh-ann-card'), null)
    const input = document.querySelector('[data-composer-input]')
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    const draft = fixture.getComposerDraft()
    assert.match(draft, /1\. \[ok\]/)
    assert.doesNotMatch(draft, /\[yes\]/)
    assert.match(draft, /界面上叫「定」/)
  } finally {
    await fixture.close()
  }
})
