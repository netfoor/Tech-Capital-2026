import { useEffect, useState } from 'react'
import { useTextos } from '../i18n/textos'
import { activarPush, desactivarPush, probarPush, pushSoportado, suscripcionActual } from '../pwa/notificaciones'
import { Aviso } from './Avisos'

type Estado = 'cargando' | 'no_soportado' | 'inactivo' | 'activo' | 'denegado'

/** Alta y baja de notificaciones push del dispositivo (requiere sesión). */
export function Notificaciones() {
  const t = useTextos()
  const [estado, setEstado] = useState<Estado>('cargando')
  const [mensaje, setMensaje] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    if (!pushSoportado()) {
      setEstado('no_soportado')
      return
    }
    if (Notification.permission === 'denied') {
      setEstado('denegado')
      return
    }
    suscripcionActual()
      .then((s) => setEstado(s ? 'activo' : 'inactivo'))
      .catch(() => setEstado('inactivo'))
  }, [])

  async function accion(fn: () => Promise<void>) {
    setOcupado(true)
    setMensaje(null)
    try {
      await fn()
    } catch {
      setMensaje({ tono: 'error', texto: t.pwa.notificacionesError })
    } finally {
      setOcupado(false)
    }
  }

  if (estado === 'cargando') return null

  return (
    <section className="panel pila" aria-labelledby="titulo-notificaciones">
      <h2 id="titulo-notificaciones">{t.pwa.notificaciones}</h2>
      <p className="texto-suave">{t.pwa.notificacionesIntro}</p>
      {estado === 'no_soportado' && <p>{t.pwa.notificacionesNoSoportadas}</p>}
      {estado === 'denegado' && <p>{t.pwa.notificacionesDenegadas}</p>}
      {estado === 'activo' && <p role="status">{t.pwa.notificacionesActivas}</p>}
      {mensaje && (
        <Aviso tono={mensaje.tono} rol={mensaje.tono === 'error' ? 'alert' : 'status'}>
          <p>{mensaje.texto}</p>
        </Aviso>
      )}
      <div className="acciones">
        {estado === 'inactivo' && (
          <button
            type="button"
            className="boton boton--principal"
            disabled={ocupado}
            onClick={() => accion(async () => setEstado(await activarPush()))}
          >
            {t.pwa.notificacionesActivar}
          </button>
        )}
        {estado === 'activo' && (
          <>
            <button
              type="button"
              className="boton boton--secundario"
              disabled={ocupado}
              onClick={() =>
                accion(async () => {
                  await probarPush()
                  setMensaje({ tono: 'exito', texto: t.pwa.notificacionesEnviada })
                })
              }
            >
              {t.pwa.notificacionesProbar}
            </button>
            <button
              type="button"
              className="boton boton--secundario"
              disabled={ocupado}
              onClick={() =>
                accion(async () => {
                  await desactivarPush()
                  setEstado('inactivo')
                })
              }
            >
              {t.pwa.notificacionesDesactivar}
            </button>
          </>
        )}
      </div>
    </section>
  )
}
