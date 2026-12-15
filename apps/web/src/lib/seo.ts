// SEO basics for client-rendered store pages (BIXY-02): <title>, meta description and canonical URL.
// Server rendering / prerendering for crawlers is a later decision (DECISIONS 2026-12-15); this keeps each page's
// own tags correct for browsers, link previews that run JS, and the prerender step when it comes.
const SITE = 'بیکسی‌شاپ'

function tag<K extends 'meta' | 'link'>(name: K, attr: string, key: string): HTMLElementTagNameMap[K] {
  let el = document.head.querySelector<HTMLElementTagNameMap[K]>(`${name}[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement(name)
    el.setAttribute(attr, key)
    document.head.append(el)
  }
  return el
}

export function setPageMeta(title: string, description: string, path: string) {
  document.title = `${title} | ${SITE}`
  tag('meta', 'name', 'description').setAttribute('content', description.slice(0, 160))
  tag('link', 'rel', 'canonical').setAttribute('href', new URL(path, location.origin).href)
}
