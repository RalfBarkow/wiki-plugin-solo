// text as HTML that shows just that text, also within a quoted attribute
export function expand(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// text within the quotes of Graphviz: without quotes, and a backslash is just that
export const safe = text => String(text ?? '').replaceAll('"', '')
export const quoted = text => String(text ?? '').replaceAll('\\', '\\\\')
