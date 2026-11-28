import { useEffect, useState } from 'react'

// Evento no estándar de Chromium; iOS no lo emite (allí se instala con «Compartir → Agregar a inicio»).
interface EventoInstalacion extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let pendiente: EventoInstalacion | null = null
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((oyente) => oyente())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (evento) => {
    evento.preventDefault()
    pendiente = evento as EventoInstalacion
    avisar()
  })
  window.addEventListener('appinstalled', () => {
    pendiente = null
    avisar()
  })
}

export function esIOS(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

export function enModoApp(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** `instalar` existe solo cuando el navegador ofreció la instalación. */
export function useInstalacion(): { instalable: boolean; instalar: () => Promise<boolean> } {
  const [, setVersion] = useState(0)
  useEffect(() => {
    const oyente = () => setVersion((n) => n + 1)
    oyentes.add(oyente)
    return () => {
      oyentes.delete(oyente)
    }
  }, [])
  return {
    instalable: pendiente !== null,
    instalar: async () => {
      if (!pendiente) return false
      const evento = pendiente
      await evento.prompt()
      const { outcome } = await evento.userChoice
      pendiente = null
      avisar()
      return outcome === 'accepted'
    },
  }
}
