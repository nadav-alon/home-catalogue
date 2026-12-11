import { useEffect, useRef } from 'preact/hooks'

/**
 * Marks a horizontally scrolling element with `data-fade-start` / `data-fade-end` while content lies beyond that edge,
 * so a stylesheet can fade the edge that is hiding something. Re-measured after every render, on scroll and on resize.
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
    return () => {
      el.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  })
  return ref
}
