import { expand } from './text.js'
import { fromDialog } from './message.js'

// const delay = time => new Promise(res => setTimeout(res, time))

// text from a page as HTML, with *emphasis*
function markup(text) {
  return expand(text).replace(/\*(.+?)\*/g, '<i>$1</i>')
}

function lineup($item) {
  const items = [...document.querySelectorAll('.item')]
  const index = items.indexOf($item.get(0))
  const sources = items
    .slice(0, index)
    .filter(item => item.classList.contains('aspect-source'))
    .map(item => {
      const source = item.closest('.page').id.replaceAll(/-/g, ' ')
      const aspects = (item.aspectData && item.aspectData()) || []
      return { source, aspects }
    })
  return sources
}

// https://github.com/bitinn/node-fetch/issues/481
function absolute(url) {
  return url.replace(/^(https?:)\/([^/])/, `$1//${location.host}/$2`)
}

function parse($item, { text, aspects = [] }) {
  let graphs = []
  let output = text
    .split(/\r?\n/)
    .map(line => {
      var m

      if ((m = line.match(/^ASSETS$/))) {
        line = `ASSETS <i onclick=doassets(event) style="cursor:pointer;">continue</i>`
        graphs.push(
          new Promise(resolve => {
            window.doassets = async event => {
              const want = assets($item)
              const { site, dir, file } = want[0]
              const have = await link(`${site}/${dir}/${file}`).then(aspects => ({ source: file, aspects }))
              console.log({ have })
              event.target.outerHTML = `<br>
              &nbsp; ${want.length} sources, ${have.aspects.length} aspects`
              resolve(have)
            }
          }),
        )
      } else if ((m = line.match(/^LINK (\w+) (https?:\S+.jsonl)$/))) {
        const graph = link(absolute(m[2])).then(aspects => ({ source: m[1], aspects }))
        graphs.push(graph)
        line = `LINK <a href="${expand(absolute(m[2]))}" target=_blank>${m[1]} <img src="/images/external-link-ltr-icon.png"></a>`
      } else if ((m = line.match(/^LINEUP$/))) {
        const sources = lineup($item)
        graphs.push(...sources)
        line = `LINEUP<br> &nbsp;
          ${sources.length} sources,
          ${sources.map(source => source.aspects.length).toString() || 'no'} aspects`
      } else if ((m = line.match(/^INCLUDED(.*)$/))) {
        const source = m[1].trim() || 'included'
        graphs.push({ source, aspects })
        line = `INCLUDED${expand(m[1])}<br> &nbsp;
          ${aspects.length} aspects`
      } else {
        line = `<font color=gray>${markup(line)}</font>`
      }

      return line
    })
    .join('<br>')
  console.log({ graphs })
  return { output, graphs }
}

function assets($item) {
  const sources = [...$item.get(0).parentElement.children]
    .filter(e => e.classList.contains('assets-source'))
    .map(e => e.assetsData())
  console.log({ sources })
  const want = sources
    .map(d1 =>
      Object.entries(d1).map(([dir, d2]) =>
        Object.entries(d2).map(([site, d3]) =>
          d3.filter(file => file.endsWith('.jsonl')).map(file => ({ dir, site, file })),
        ),
      ),
    )
    .flat(3)
  console.log({ want })
  return want
}

async function link(url) {
  const text = await fetch(url).then(res => res.text())
  const lines = text.trim().split(/\n/)
  return lines.map(line => JSON.parse(line))
}

// the dialog that this page opened last, the only one it listens to
let dialog = null

function show(batch) {
  const popup = (dialog = window.open('/plugins/solo/dialog/#', 'solo', 'popup,height=720,width=1280'))
  const send = () => popup.postMessage(batch, window.origin)
  if (popup.location.pathname != '/plugins/solo/dialog/') popup.addEventListener('load', send, { once: true })
  else send()
}

async function emit($item, item) {
  const pageKey = $item.parents('.page').data('key')
  const parsed = parse($item, item)
  $item.append(`
      <div style="background-color:#eee;padding:15px;">
        <p>${parsed.output}</p>
      </div>`)
  const todo = await Promise.all(parsed.graphs)
  const included = todo
    .filter(source => source.source == 'included')
    .map(source => source.aspects)
    .flat()
  if (included.length) {
    $item.addClass('aspect-source')
    $item.get(0).aspectData = () => included
  }
  $item.find('div').append(`
      <p><button>
        view in solo
      </button></p>`)
  $item.find('button').on('click', () => {
    show({ type: 'batch', sources: todo, pageKey })
  })
}

function bind($item, item) {
  return $item.dblclick(() => {
    return wiki.textEditor($item, item)
  })
}

function soloListener(event) {
  const request = fromDialog(event, dialog)
  if (wiki.debug) console.log('soloListener', { event, request })
  if (!request) return
  const { action, keepLineup, pageKey, title, context, page } = request

  let $page = null
  if (pageKey != null) {
    $page = keepLineup ? null : $('.page').filter((i, el) => $(el).data('key') == pageKey)
  }

  switch (action) {
    case 'doInternalLink':
      wiki.pageHandler.context = context
      wiki.doInternalLink(title, $page)
      break
    case 'showResult': {
      const options = keepLineup ? {} : { $page }
      wiki.showResult(wiki.newPage(page), options)
      break
    }
  }
}

if (typeof window !== 'undefined' && window !== null) {
  // moduleLoaded = import('/plugins/graphviz/graphviz-viewer.js');
  // window.plugins.graphviz = {emit, bind};
  // Mech may have added its own copy; with both, every click in the dialog would count twice
  window.removeEventListener('message', window.soloListener)
  window.soloListener = soloListener
  window.addEventListener('message', soloListener)
}

if (typeof window !== 'undefined' && window !== null) {
  window.plugins.solo = { emit, bind, show }
}

export const solo = typeof window == 'undefined' ? { expand: markup } : undefined
