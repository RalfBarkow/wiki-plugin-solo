// Which messages the page and its dialog take from each other.
import { suite, test, before, beforeEach } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import { JSDOM } from 'jsdom'

const url = 'http://wiki.test/plugins/solo/dialog/'
const send = (window, data, source, origin = 'http://wiki.test') => {
  const event = new window.MessageEvent('message', { data, origin })
  Object.defineProperty(event, 'source', { value: source })
  window.dispatchEvent(event)
}
const graph = () => ({
  nodes: [
    { type: '', in: [], out: [0], props: { name: 'One', site: 'a.test' } },
    { type: '', in: [0], out: [], props: { name: 'Two' } },
  ],
  rels: [{ type: 'to', from: 0, to: 1, props: {} }],
})

suite('the page', () => {
  let window, done, dialog, sent
  const link = { action: 'doInternalLink', title: 'Some Page', context: ['a.test'], pageKey: 'k', keepLineup: true }
  const page = { title: 'New', story: [{ type: 'paragraph', id: '1', text: 'x' }] }
  before(async () => {
    window = new JSDOM('', { url: 'http://wiki.test/view/x' }).window
    window.plugins = {}
    global.window = window
    global.wiki = {
      pageHandler: {},
      newPage: page => page,
      doInternalLink: title => done.push(title),
      showResult: page => done.push(page),
    }
    window.soloListener = () => done.push('the listener of Mech')
    window.addEventListener('message', window.soloListener)
    await import('../src/client/solo.js')
  })
  beforeEach(() => {
    done = []
    dialog = { opener: window, location: new URL(url), postMessage: data => sent.push(data) }
    sent = []
    window.open = () => dialog
    window.plugins.solo.show?.({ type: 'batch', sources: [] })
  })
  test('follows the dialog it opened', () => {
    send(window, link, dialog)
    assert.deepEqual(done, ['Some Page'])
    assert.deepEqual(wiki.pageHandler.context, ['a.test'])
  })
  test('shows a page from the dialog it opened, with known items only', () => {
    const story = [...page.story, { type: 'code', id: '2', text: 'x' }, { type: 'html', text: {} }]
    send(window, { action: 'showResult', keepLineup: true, page: { ...page, story } }, dialog)
    assert.equal(done.length, 1)
    assert.deepEqual(done[0].story, page.story)
  })
  test('takes only a cleaned picture as HTML', () => {
    const svg =
      '<svg viewBox="0 0 9 9"><g class="node"><a data-title="X" xlink:title="title: X"><text>x</text></a></g></svg>'
    const odd =
      '<svg onload="x()"><script>x()</script><a xlink:href="javascript:x()"><text>x</text></a></svg><img src=x>'
    const story = [svg, odd].map((text, i) => ({ type: 'html', id: `${i}`, text }))
    send(window, { action: 'showResult', page: { ...page, story } }, dialog)
    const [kept, cleaned] = done[0].story.map(
      item => new window.DOMParser().parseFromString(item.text, 'text/html').body,
    )
    assert.equal(kept.querySelector('svg').getAttribute('viewBox'), '0 0 9 9')
    assert.equal(kept.querySelector('.node a').dataset.title, 'X')
    assert.equal(kept.querySelector('a').getAttribute('xlink:title'), 'title: X')
    assert.equal(cleaned.innerHTML, '<svg><a><text>x</text></a></svg>')
  })
  test('sends to the dialog, new or open, and follows the one it opened last', () => {
    assert.equal(sent.length, 1)
    const first = dialog
    let load
    dialog = {
      ...first,
      location: { pathname: 'blank' },
      addEventListener: (type, handler) => (load = handler),
    }
    window.plugins.solo.show({ type: 'batch', sources: [] })
    assert.equal(sent.length, 1)
    dialog.location = first.location
    load()
    assert.equal(sent.length, 2)
    send(window, link, first)
    assert.deepEqual(done, [])
    send(window, link, dialog)
    assert.deepEqual(done, ['Some Page'])
  })
  test('ignores a dialog that it did not open itself', () => {
    send(window, link, { ...dialog })
    assert.deepEqual(done, [])
  })
  test('ignores a dialog that another window opened', () => {
    send(window, link, { ...dialog, opener: {} })
    assert.deepEqual(done, [])
  })
  test('ignores no window, another place and another site', () => {
    send(window, link, null)
    send(window, link, { ...dialog, location: new URL('http://wiki.test/x') })
    send(window, link, dialog, 'http://other.test')
    assert.deepEqual(done, [])
  })
  test('ignores what it does not know', () => {
    const odd = [
      { ...link, action: 'other' },
      { ...link, title: { a: 1 } },
      { ...link, title: '' },
      { ...link, context: 'a.test' },
      { ...link, context: ['a.test/x'] },
      { ...link, pageKey: {} },
      { action: 'showResult', page: { title: 'New' } },
      { action: 'showResult', page: { title: 1, story: [] } },
      { action: 'showResult' },
      'text',
    ]
    for (const data of odd) {
      send(window, data, dialog)
      assert.deepEqual(done, [], JSON.stringify(data))
    }
  })
  test('takes a title as text', () => {
    send(window, { ...link, title: 'a <b>c' }, dialog)
    assert.deepEqual(done, ['a bc'])
  })
})

suite('the dialog', () => {
  let window, wiki
  const list = () => window.document.querySelector('#beamlist').textContent.replace(/\s+/g, ' ').trim()
  const batch = (aspects = [{ name: 'Aspect', graph: graph() }]) => ({
    type: 'batch',
    pageKey: 'k',
    sources: [{ source: 'Source', aspects }],
  })
  before(async () => {
    const html = fs.readFileSync(new URL('../client/dialog/index.html', import.meta.url), 'utf8')
    window = new JSDOM(html, { url }).window
    window.Element.prototype.scrollIntoView = () => {}
    global.window = window
    await import('@hpcc-js/wasm-graphviz').then(({ Graphviz }) => Graphviz.load())
    global.document = window.document
    await import('../src/client/dialog.js')
  })
  beforeEach(() => {
    wiki = {}
    window.opener = wiki
    window.document.querySelector('#beamlist').innerHTML = ''
  })
  test('shows what its opener sends', () => {
    send(window, batch(), wiki)
    assert.equal(list(), 'Source0 Aspect2')
  })
  test('ignores other windows of the same site, and other sites', () => {
    send(window, batch(), {})
    send(window, batch(), wiki, 'http://other.test')
    window.opener = null
    send(window, batch(), null)
    assert.equal(list(), '')
  })
  test('ignores what is no batch of sources', () => {
    const odd = [
      { ...batch(), type: 'other' },
      { ...batch(), pageKey: {} },
      { ...batch(), sources: {} },
      { ...batch(), sources: [{ source: 1, aspects: [] }] },
      { ...batch(), sources: [{ source: 'Source', aspects: {} }] },
      { ...batch(), sources: [null] },
    ]
    for (const data of odd) {
      send(window, data, wiki)
      assert.equal(list(), '', JSON.stringify(data))
    }
  })
  test('leaves out an aspect that is no graph and keeps the others', () => {
    const with_ = change => {
      const odd = graph()
      change(odd)
      return { name: 'Odd', graph: odd }
    }
    send(
      window,
      batch([
        { name: 'Odd' },
        { graph: { nodes: [], rels: [] } },
        { name: {}, graph: graph() },
        with_(odd => (odd.nodes = {})),
        with_(odd => (odd.nodes[0] = null)),
        with_(odd => (odd.nodes[0].type = {})),
        with_(odd => (odd.rels[0].to = 2)),
        with_(odd => (odd.rels[0].from = '0')),
        { name: 'Aspect', graph: graph() },
      ]),
      wiki,
    )
    assert.equal(list(), 'Source0 Aspect2')
  })
  test('leaves out properties that are no plain values', () => {
    const odd = graph()
    odd.nodes[0].props = { name: 'One', url: { a: 1 }, tick: true, emphasis: { x: 'color=red', y: 'color=red] 9 [' } }
    odd.nodes[0].out = [7]
    send(window, batch([{ name: 'Aspect', graph: odd }]), wiki)
    window.beamlist.querySelector('input').checked = true
    window.dochoose()
    const [node] = window.graph.nodes
    assert.deepEqual(node.props, { name: 'One', tick: true, emphasis: { x: 'color=red' } })
    assert.deepEqual(node.out, [0])
  })
})
