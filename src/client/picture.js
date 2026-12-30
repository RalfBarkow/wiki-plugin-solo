import DOMPurify from 'dompurify'

// what Graphviz drew, with links that open pages only
export function picture(svg) {
  return DOMPurify.sanitize(svg.slice(Math.max(0, svg.indexOf('<svg'))), {
    USE_PROFILES: { svg: true },
    ADD_ATTR: ['target'],
    ADD_URI_SAFE_ATTR: ['xlink:title'], // says "title: …" and is no link
    ALLOWED_URI_REGEXP: /^(?:https?:|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  })
}
