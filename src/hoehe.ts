import { useCallback, useRef } from 'react'

/**
 * Höhe eines Elements laufend als CSS-Variable auf <html> setzen (z. B. --kopf-h),
 * damit darunter klebende Leisten (position: sticky) den richtigen Abstand nach oben haben.
 * Liefert eine Callback-Ref: wirkt auch, wenn das Element erst später erscheint.
 */
export function useHoeheAlsVariable<T extends HTMLElement>(name: string) {
  const ro = useRef<ResizeObserver | null>(null)
  return useCallback(
    (el: T | null) => {
      ro.current?.disconnect()
      ro.current = null
      if (!el) {
        document.documentElement.style.setProperty(name, '0px')
        return
      }
      const setzen = () => document.documentElement.style.setProperty(name, `${el.offsetHeight}px`)
      setzen()
      ro.current = new ResizeObserver(setzen)
      ro.current.observe(el)
    },
    [name],
  )
}
