import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useModoDatos } from '../api/modo'
import { useAlmacen } from '../almacen/almacen'
import { useTextos } from '../i18n/textos'
import { useEnLinea } from '../pwa/conexion'
import { useInstalacion } from '../pwa/instalacion'
import { Icono, type NombreIcono } from './Icono'

type Tono = 'info' | 'exito' | 'alerta' | 'error' | 'sintetico'

const ICONO_TONO: Record<Tono, NombreIcono> = {
  info: 'info',
  exito: 'verificado',
  alerta: 'reportado',
  error: 'reportado',
  sintetico: 'info',
}

export function Aviso({ tono = 'info', children, rol }: { tono?: Tono; children: ReactNode; rol?: 'status' | 'alert' }) {
  return (
    <div className={`aviso aviso--${tono}`} role={rol}>
      <Icono nombre={ICONO_TONO[tono]} className="aviso__icono" />
      <div>{children}</div>
    </div>
  )
}

/** Banda fija que se muestra siempre que la pantalla use datos sintéticos. */
export function BandaSintetica() {
  const modo = useModoDatos()
  const t = useTextos()
  if (modo.origen !== 'demo' && !modo.vioSinteticos) return null
  return (
    <div className="banda-sintetica" role="note" aria-label={t.sintetico.banda}>
      <div className="contenedor banda-sintetica__interior">
        <strong className="banda-sintetica__titulo">
          <Icono nombre="info" className="pastilla__icono" />
          {t.sintetico.banda}
        </strong>
        <span className="banda-sintetica__detalle">{t.sintetico.detalle}</span>
      </div>
    </div>
  )
}

export function AvisoAlmacenamiento() {
  const { disponible } = useAlmacen()
  const t = useTextos()
  if (disponible) return null
  return (
    <Aviso tono="alerta" rol="status">
      <p>{t.general.almacenamientoBloqueado}</p>
    </Aviso>
  )
}

export function Cargando({ texto }: { texto?: string }) {
  const t = useTextos()
  return (
    <p className="cargando" role="status">
      {texto ?? t.general.cargando}
    </p>
  )
}

export function ErrorCarga({ alReintentar }: { alReintentar: () => void }) {
  const t = useTextos()
  return (
    <Aviso tono="error" rol="alert">
      <p>{t.general.errorCarga}</p>
      <button type="button" className="boton boton--secundario boton--pequeno" onClick={alReintentar}>
        {t.general.reintentar}
      </button>
    </Aviso>
  )
}

/** Aviso de red: sin conexión, y un momento después de recuperarla. */
export function AvisoConexion() {
  const enLinea = useEnLinea()
  const t = useTextos()
  const [recuperada, setRecuperada] = useState(false)
  const antes = useRef(enLinea)

  useEffect(() => {
    if (enLinea && !antes.current) {
      setRecuperada(true)
      const temporizador = setTimeout(() => setRecuperada(false), 4000)
      antes.current = enLinea
      return () => clearTimeout(temporizador)
    }
    antes.current = enLinea
  }, [enLinea])

  if (!enLinea)
    return (
      <Aviso tono="alerta" rol="status">
        <p>{t.general.sinConexion}</p>
      </Aviso>
    )
  if (recuperada)
    return (
      <Aviso tono="exito" rol="status">
        <p>{t.pwa.conexionRecuperada}</p>
      </Aviso>
    )
  return null
}

/** Ofrece instalar la PWA cuando el navegador lo permite (evento beforeinstallprompt). */
export function AvisoInstalacion() {
  const { instalable, instalar } = useInstalacion()
  const t = useTextos()
  const [descartado, setDescartado] = useState(false)
  if (!instalable || descartado) return null
  return (
    <Aviso tono="info">
      <p>{t.pwa.instalarAyuda}</p>
      <div className="acciones">
        <button type="button" className="boton boton--principal boton--pequeno" onClick={() => void instalar()}>
          {t.pwa.instalar}
        </button>
        <button type="button" className="boton boton--secundario boton--pequeno" onClick={() => setDescartado(true)}>
          {t.general.cerrar}
        </button>
      </div>
    </Aviso>
  )
}
