// What a page or a message says is shown as text and starts nothing.
import { suite, test, before } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import { JSDOM } from 'jsdom'
import { Graphviz } from '@hpcc-js/wasm-graphviz'

let expand, safe, quoted, picture, draw
before(async () => {
  const graphviz = await Graphviz.load() // before there is a document, whose canvas it would measure text with
  draw = dot => {
    const { document } = global
    delete global.document
    const svg = graphviz.layout(dot, 'svg', 'dot')
    global.document = document
    return svg
  }
  global.window = new JSDOM('').window
  global.document = window.document
  ;({ expand, safe, quoted } = await import('../src/client/text.js'))
  ;({ picture } = await import('../src/client/picture.js'))
})

suite('text', () => {
  test('stays text in an element and in an attribute', () => {
    const odd = `"'><b>&*x*`
    document.body.innerHTML = `<p title="${expand(odd)}">${expand(odd)}</p>`
    const p = document.querySelector('p')
    assert.equal(p.title, odd)
    assert.equal(p.textContent, odd)
    assert.equal(expand(undefined), '')
  })
  test('stays a label in Graphviz', async () => {
    for (const odd of ['back\\', 'a\\" URL="x', 'two\nlines', '<b>&']) {
      const svg = draw(`digraph {0 [label="${quoted(safe(odd))}"]}`)
      document.body.innerHTML = picture(svg)
      const lines = [...document.querySelectorAll('text')].map(text => text.textContent)
      assert.equal(lines.join('\n'), odd.replaceAll('"', ''))
      assert.equal(document.querySelector('a, b'), null)
    }
  })
  test('links of a picture open pages only', async () => {
    const link = url => {
      const svg = draw(`digraph {0 [URL="${url}" target="_blank" tooltip="title: X\\nsite: y"]}`)
      document.body.innerHTML = picture(svg)
      return document.querySelector('a')
    }
    for (const url of ['https://example.com/x', 'http://example.com', '#', '/view/x'])
      assert.equal(link(url).getAttribute('xlink:href'), url)
    assert.equal(link('#').getAttribute('target'), '_blank')
    assert.equal(link('#').getAttribute('xlink:title'), 'title: X\nsite: y')
    for (const url of ['javascript:x', 'JavaScript:x', 'data:text/html,x', ' javascript:x'])
      assert.equal(link(url).getAttribute('xlink:href'), null)
  })
})

suite('dialog', () => {
  const html = fs.readFileSync(new URL('../client/dialog/index.html', import.meta.url), 'utf8')
  test('runs its own script only', () => {
    const doc = new window.DOMParser().parseFromString(html, 'text/html')
    assert.deepEqual(
      [...doc.querySelectorAll('script')].map(script => script.getAttribute('src')),
      ['./dialog.js'],
    )
    for (const elem of doc.querySelectorAll('*'))
      for (const { name } of elem.attributes) assert.ok(!name.startsWith('on'), name)
    const policy = doc.querySelector('[http-equiv="Content-Security-Policy"]').content
    assert.match(policy, /default-src 'none'; script-src 'self' 'wasm-unsafe-eval';/)
  })
})
