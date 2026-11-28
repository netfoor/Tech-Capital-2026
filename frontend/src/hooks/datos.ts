import { useCallback, useEffect, useState } from 'react'
import { listarDestinos } from '../api/cliente'
import type { Destino } from '../api/tipos'

export interface Carga<T> {
  datos: T | null
  cargando: boolean
  error: boolean
  reintentar: () => void
}

/**
 * Carga asíncrona con estado de error y reintento. `clave` cambia → se vuelve a pedir.
 * Con `refrescoMs`, vuelve a pedir en silencio cada cierto tiempo (solo con la pestaña
 * visible y con red) y al recuperar la conexión, para reflejar cambios de la base.
 */
export function useCarga<T>(pedir: () => Promise<T>, clave: string, refrescoMs?: number): Carga<T> {
  const [estado, setEstado] = useState<{ datos: T | null; cargando: boolean; error: boolean }>({
    datos: null,
    cargando: true,
    error: false,
  })
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    setEstado((previo) => ({ ...previo, cargando: true, error: false }))
    pedir()
      .then((datos) => vigente && setEstado({ datos, cargando: false, error: false }))
      .catch(() => vigente && setEstado({ datos: null, cargando: false, error: true }))
    return () => {
      vigente = false
    }
    // `pedir` se recrea en cada render; la clave decide cuándo volver a pedir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, intento])

  useEffect(() => {
    if (!refrescoMs) return
    let vigente = true
    const refrescar = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      pedir()
        .then((datos) => vigente && setEstado({ datos, cargando: false, error: false }))
        .catch(() => undefined) // Si falla, se quedan los datos que ya se ven.
    }
    const temporizador = setInterval(refrescar, refrescoMs)
    window.addEventListener('online', refrescar)
    document.addEventListener('visibilitychange', refrescar)
    return () => {
      vigente = false
      clearInterval(temporizador)
      window.removeEventListener('online', refrescar)
      document.removeEventListener('visibilitychange', refrescar)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, refrescoMs])

  const reintentar = useCallback(() => setIntento((n) => n + 1), [])
  return { ...estado, reintentar }
}

/** Cada cuánto se vuelven a pedir lugares y fichas mientras la pantalla está abierta. */
export const REFRESCO_MS = 30_000

let destinosEnMemoria: Promise<Destino[]> | null = null

export function reiniciarDestinos() {
  destinosEnMemoria = null
}

/** Destinos del catálogo; se piden una vez por sesión. */
export function useDestinos(): Record<string, Destino> {
  const [destinos, setDestinos] = useState<Record<string, Destino>>({})
  useEffect(() => {
    let vigente = true
    destinosEnMemoria ??= listarDestinos().catch((error) => {
      destinosEnMemoria = null
      throw error
    })
    destinosEnMemoria
      .then((lista) => {
        if (vigente) setDestinos(Object.fromEntries(lista.map((destino) => [destino.destino_id, destino])))
      })
      .catch(() => undefined)
    return () => {
      vigente = false
    }
  }, [])
  return destinos
}

export function nombreDestino(destinos: Record<string, Destino>, destinoId: string): string {
  return destinos[destinoId]?.nombre ?? destinoId.replace(/-/g, ' ').replace(/^\w/, (letra) => letra.toUpperCase())
}
