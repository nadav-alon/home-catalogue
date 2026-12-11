import { useEffect, useRef } from 'preact/hooks'

/**
 * Marks a horizontally scrolling element with `data-fade-start` / `data-fade-end` while content lies beyond that edge,
 * so a stylesheet can fade the edge that is hiding something. Re-measured on scroll, on window resize, and whenever the
 * element or one of its children changes size or the children change (a font loading, chips added or removed).
 */
export function useScrollEdges<E extends HTMLElement>() {
  const ref = useRef<E>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const max = el.scrollWidth - el.clientWidth
      el.toggleAttribute('data-fade-start', el.scrollLeft > 1)
      el.toggleAttribute('data-fade-end', el.scrollLeft < max - 1)
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)

    const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    const observeChildren = () => {
      resizes?.disconnect()
      resizes?.observe(el)
      for (const child of el.children) resizes?.observe(child)
    }
    observeChildren()
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
      observeChildren()
      measure()
    })
    mutations?.observe(el, { childList: true, subtree: true })

    return () => {
      el.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
      resizes?.disconnect()
      mutations?.disconnect()
    }
  }, [])
  return ref
}
