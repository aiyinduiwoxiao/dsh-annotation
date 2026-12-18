import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Window } from 'happy-dom'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

const ANNOTATION_ONLY = '我批注了以下内容，请逐条回应：\n\n1. 第一段原文\n   批注：我的批注\n\n请按「Annotation N：…」的格式，逐条回应以上批注。'
const WITH_QUESTION = '我批注了以下 1 处内容（编号与原文对应），请针对它们回答我的问题：\n\n1. 第二段原文\n   批注：第二条\n\n请用「Annotation 1：…」到「Annotation 1：…」的格式，逐条回应上面每一条批注，最后再回答我的问题。\n\n提问：这是什么？'

/** dsh-turn/lib/client.js 的 turnTitle() 同款实现：标题来自用户行的 innerText。 */
function turnTitle(element) {
  const raw = (element.innerText || '').replace(/\s+/g, ' ').trim()
  if (raw === '') return ''
  return raw.replace(/\s*\b\d{1,2}:\d{2}\b\s*$/, '').trim()
}

function mount(bodies, locale) {
  const window = new Window({ url: 'http://localhost/' })
  const { document } = window
  document.body.innerHTML = bodies.map((_, index) => (
    '<div data-chat-flow-kind="user" data-chat-turn="' + index + '"><div class="msg-bubble"></div></div>'
  )).join('')
  const bubbles = [...document.querySelectorAll('.msg-bubble')]
  bodies.forEach((body, index) => { bubbles[index].textContent = body })

  window.__ModuleLoader__ = { load(definition) { window.__PLUGIN__ = definition } }
  window.eval(source)
  const plugin = window.__PLUGIN__.factory(() => ({}))
  let active = 'zh'
  const listeners = []
  const ctx = {
    sessions: {
      list: { getSnapshot: () => ({ ids: [], byId: {} }), subscribe: () => () => {} },
      scope: () => undefined,
    },
    conversation: { input: { for: () => { throw new Error('no session in fixture') } } },
    locale: locale === true ? {
      getSnapshot: () => ({ active }),
      subscribe(listener) { listeners.push(listener); return () => {} },
    } : undefined,
    get: () => undefined,
  }
  const cleanup = plugin.apply(ctx)
  return {
    window,
    document,
    rows: [...document.querySelectorAll('[data-chat-flow-kind="user"]')],
    setLocale(next) { active = next; for (const listener of listeners) listener() },
    async close() { cleanup(); await window.happyDOM.close() },
  }
}

test('纯批注消息的轮标题显示 |原文|，不再只剩计数', async () => {
  const fixture = mount([ANNOTATION_ONLY])
  try {
    const row = fixture.rows[0]
    const bubble = row.querySelector('.msg-bubble')
    const tag = row.querySelector('[data-annotation-bubble-tag]')
    assert.ok(tag, '应贴上批注标签')
    assert.equal(tag.getAttribute('data-annotation-count'), '1')
    assert.match(tag.textContent, /^\|第一段原文\|\s*$/)
    assert.equal(turnTitle(row), '|第一段原文|')
    assert.doesNotMatch(bubble.textContent, /我批注了以下/)
    assert.doesNotMatch(turnTitle(row), /批注 ×1/)
  } finally {
    await fixture.close()
  }
})

test('带提问时标题先看到 |原文|，区分用户问题', async () => {
  const fixture = mount([WITH_QUESTION])
  try {
    const row = fixture.rows[0]
    const bubble = row.querySelector('.msg-bubble')
    const title = turnTitle(row)
    assert.equal(title, '|第二段原文| 这是什么？')
    assert.doesNotMatch(bubble.textContent, /我批注了以下/)
    assert.match(bubble.textContent, /这是什么？/)
  } finally {
    await fixture.close()
  }
})

test('多条批注取前三条、长原文截断、来源前缀不进标题', async () => {
  const longText = '长'.repeat(40)
  const body = [
    '我批注了以下内容，请逐条回应：',
    '',
    '1. ' + longText,
    '   批注：长原文',
    '',
    '2. [docs/a.md]',
    '   第二段原文',
    '   批注：带来源',
    '',
    '3. 第三段原文',
    '   批注：普通',
    '',
    '4. 第四段原文',
    '   批注：不应进入标题',
    '',
    '请按「Annotation N：…」的格式，逐条回应以上批注。',
  ].join('\n')
  const fixture = mount([body])
  try {
    const row = fixture.rows[0]
    const tag = row.querySelector('[data-annotation-bubble-tag]')
    assert.ok(tag)
    assert.equal(tag.getAttribute('data-annotation-count'), '4')
    assert.ok(tag.textContent.startsWith('|' + '长'.repeat(32) + '…|'), tag.textContent)
    assert.match(tag.textContent, /\|第二段原文\|/)
    assert.match(tag.textContent, /\|第三段原文\|/)
    assert.doesNotMatch(tag.textContent, /第四段原文/)
    assert.doesNotMatch(tag.textContent, /docs\/a\.md/)
    assert.ok(tag.textContent.trimEnd().endsWith('…'), tag.textContent)
  } finally {
    await fixture.close()
  }
})

test('语言切换保留 |原文|，不退回“批注 ×N / Annotations ×N”', async () => {
  const fixture = mount([ANNOTATION_ONLY], true)
  try {
    const tag = fixture.rows[0].querySelector('[data-annotation-bubble-tag]')
    assert.match(tag.textContent, /^\|第一段原文\|/)
    fixture.setLocale('en')
    assert.match(tag.textContent, /^\|第一段原文\|/)
    assert.doesNotMatch(tag.textContent, /Annotations ×/)
    fixture.setLocale('ru')
    assert.match(tag.textContent, /^\|第一段原文\|/)
    assert.doesNotMatch(tag.textContent, /Аннотации ×/)
  } finally {
    await fixture.close()
  }
})
