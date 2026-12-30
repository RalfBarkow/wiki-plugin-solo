import { picture } from './picture.js'

// What the page and its dialog take from each other. Both build a new object from the parts
// they know, so nothing else gets through. The answer is null when a message is not for us.
const text = value => typeof value == 'string'
const plain = value => ['string', 'number', 'boolean'].includes(typeof value)
const entries = (object, want) => Object.fromEntries(Object.entries(object ?? {}).filter(want))
const optional = value => value == null || text(value) || typeof value == 'number'

function need(condition) {
  if (!condition) throw new TypeError('unexpected message')
}

function attempt(read) {
  try {
    return read()
  } catch {
    return null
  }
}

function readProps(props) {
  const known = entries(props, ([, value]) => plain(value))
  if (known.name != null) known.name = String(known.name)
  // colors for Graphviz, like {"Person": "fillcolor=lightblue"}
  if (props?.emphasis && typeof props.emphasis == 'object')
    known.emphasis = entries(props.emphasis, ([, value]) => text(value) && /^[\w\s="#.,:-]*$/.test(value))
  return known
}

function readAspect({ name, date, graph }) {
  need(optional(name) && optional(date) && (name || graph.nodes.length))
  const nodes = graph.nodes.map(({ type, props }) => {
    need(optional(type))
    return { type: String(type ?? ''), in: [], out: [], props: readProps(props) }
  })
  const rels = graph.rels.map(({ type, from, to, props }, rid) => {
    need(optional(type) && Number.isInteger(from) && Number.isInteger(to) && nodes[from] && nodes[to])
    nodes[from].out.push(rid)
    nodes[to].in.push(rid)
    return { type: String(type ?? ''), from, to, props: readProps(props) }
  })
  return { ...(name && { name: String(name) }), ...(date && { date }), graph: { nodes, rels } }
}

const readAspects = aspects => aspects.map(aspect => attempt(() => readAspect(aspect))).filter(aspect => aspect)

// in the dialog: aspects from the page that opened it
export function fromOpener({ data, origin, source }) {
  if (!source || source !== window.opener || origin !== window.origin) return null
  return attempt(() => {
    need(data.type == 'batch' && optional(data.pageKey))
    const sources = data.sources.map(({ source, aspects }) => {
      need(text(source))
      return { source, aspects: readAspects(aspects) }
    })
    return { pageKey: data.pageKey, sources }
  })
}

// in the page: a request from the dialog it opened
export function fromDialog({ data, origin, source }, dialog) {
  if (!source || source !== dialog || origin !== window.origin) return null
  return attempt(() => {
    need(source.opener === window && source.location.pathname === '/plugins/solo/dialog/')
    const { action, pageKey, keepLineup, title, context, page } = data
    need(optional(pageKey))
    const request = { action, pageKey, keepLineup: keepLineup === true }
    if (action == 'doInternalLink') {
      need(text(title) && title && context.every(site => text(site) && /^[^\s/\\?#@<>"']+$/.test(site)))
      // the client shows a title as HTML; the page it finds is the same without these
      return { ...request, title: title.replace(/[<>]/g, ''), context: [...context] }
    }
    need(action == 'showResult' && text(page.title))
    const story = page.story
      .filter(item => ['paragraph', 'html', 'solo'].includes(item?.type) && text(item.text) && text(item.id))
      .map(({ type, id, text, aspects }) => ({
        type,
        id,
        text: type == 'html' ? picture(text) : text,
        ...(aspects && { aspects: readAspects(aspects) }),
      }))
    const copy = structuredClone({ title: page.title, story })
    return { ...request, page: { ...copy, journal: [{ type: 'create', date: Date.now(), item: { ...copy } }] } }
  })
}
