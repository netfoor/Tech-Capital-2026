// Verificación en campo ([F15]): el equipo visita un lugar y registra lo que observó.
// Es la única vía por la que un atributo pasa a «verificado» en la ficha.
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { POIResumen } from '../api/tipos'
import { enviar, obtener } from './api'
import { Cargando, ErrorCarga, TablaDatos } from './graficos'
import { ATRIBUTOS } from './formato'
import { useDatos } from './useDatos'

type Props = { token: string; salir: () => void }

type Verificacion = {
  poi_id: string
  nombre: string
  atributo: string
  valor: string | null
  fecha_visita: string
  nota: string | null
  registrada_en: string
}

type Respuesta = {
  poi_id: string
  atributos_actualizados: { atributo: string; valor: string | null; estado: string }[]
}

const SI_NO = [
  ['si', 'Sí'],
  ['no', 'No'],
  ['parcial', 'Parcial'],
] as const

// Atributos de opción cerrada, en el orden del formulario impreso de auditoría.
const OPCIONES: { atributo: string; ayuda: string; valores: readonly (readonly [string, string])[] }[] = [
  { atributo: 'acceso_sin_escalones', ayuda: 'Se entra sin subir ni bajar escalones.', valores: SI_NO },
  { atributo: 'rampa', ayuda: 'Hay rampa utilizable en la entrada principal.', valores: SI_NO },
  { atributo: 'banio_accesible', ayuda: 'Baño con espacio de giro y barras de apoyo.', valores: SI_NO },
  { atributo: 'elevador', ayuda: 'Elevador funcionando si hay más de un nivel.', valores: SI_NO },
  { atributo: 'asientos', ayuda: 'Lugares para sentarse a descansar.', valores: SI_NO },
  { atributo: 'estacionamiento_reservado', ayuda: 'Cajón reservado señalizado.', valores: SI_NO },
  {
    atributo: 'superficie',
    ayuda: 'Piso del recorrido principal.',
    valores: [
      ['lisa', 'Lisa'],
      ['irregular', 'Irregular'],
      ['empedrado', 'Empedrado'],
    ],
  },
]

const NUMERICOS = [
  { atributo: 'numero_escalones', ayuda: 'Escalones en la entrada principal.', max: 200, paso: 1, unidad: '' },
  { atributo: 'pendiente_pct', ayuda: 'Pendiente más fuerte del recorrido.', max: 100, paso: 0.5, unidad: '%' },
]

function hoyIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** «2026-11-30» → «30 nov 2026», sin pasar por UTC. */
function fechaDia(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-MX', { dateStyle: 'medium' })
}

function textoValor(atributo: string, valor: string | null): string {
  if (valor === null) return '—'
  if (atributo === 'pendiente_pct') return `${valor} %`
  const opcion = [...SI_NO, ['lisa', 'Lisa'], ['irregular', 'Irregular'], ['empedrado', 'Empedrado']].find(
    ([v]) => v === valor,
  )
  return opcion ? opcion[1] : valor
}

/** «osm-n123» → «OSM»: hay lugares repetidos entre fuentes y el equipo debe saber cuál verifica. */
function fuenteDe(poiId: string): string {
  return poiId.split('-')[0].toUpperCase()
}

function BuscarLugar({ token, alElegir }: { token: string; alElegir: (p: POIResumen) => void }) {
  const [texto, setTexto] = useState('')
  const [lugares, setLugares] = useState<POIResumen[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const q = texto.trim()
    if (q.length < 3) {
      setLugares(null)
      return
    }
    let vigente = true
    const espera = setTimeout(() => {
      obtener<{ items: POIResumen[] }>(`/pois?q=${encodeURIComponent(q)}&limit=8`, token)
        .then((r) => vigente && (setLugares(r.items.filter((p) => !p.is_synthetic)), setError(null)))
        .catch((e: Error) => vigente && setError(e.message))
    }, 250)
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [texto, token])

  return (
    <div>
      <label className="tb-campo tb-campo--bloque">
        Lugar visitado (escribe al menos 3 letras)
        <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
      </label>
      {error ? <ErrorCarga mensaje={error} /> : null}
      <div aria-live="polite">
        {lugares && !lugares.length ? <p>No encontramos lugares con ese nombre.</p> : null}
      </div>
      {lugares?.length ? (
        <ul className="tb-cola" aria-label="Resultados de la búsqueda">
          {lugares.map((p) => (
            <li key={p.poi_id} className="tb-caso tb-lugar">
              <span>
                <strong>{p.nombre}</strong> · {p.categoria.replace(/_/g, ' ')} · {fuenteDe(p.poi_id)} ·{' '}
                {p.cobertura_accesibilidad === 'sin_verificar'
                  ? 'sin datos verificados'
                  : `datos ${p.cobertura_accesibilidad === 'verificada' ? 'verificados' : 'verificados en parte'}`}
              </span>
              <button type="button" className="tb-boton-sec" onClick={() => alElegir(p)}>
                Verificar {p.nombre} ({fuenteDe(p.poi_id)})
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Formulario({
  token,
  lugar,
  alTerminar,
  alCancelar,
}: {
  token: string
  lugar: POIResumen
  alTerminar: (mensaje: string) => void
  alCancelar: () => void
}) {
  const [fechaVisita, setFechaVisita] = useState(hoyIso())
  const [observaciones, setObservaciones] = useState<Record<string, string>>({})
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const elegidas = Object.fromEntries(Object.entries(observaciones).filter(([, v]) => v.trim() !== ''))
  const poner = (atributo: string, valor: string) => setObservaciones({ ...observaciones, [atributo]: valor })

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!Object.keys(elegidas).length) {
      setError('Marca al menos un atributo que hayas revisado en el lugar.')
      return
    }
    setEnviando(true)
    setError(null)
    try {
      const r = await enviar<Respuesta>('/moderation/verifications', token, {
        poi_id: lugar.poi_id,
        fecha_visita: fechaVisita,
        observaciones: elegidas,
        nota: nota.trim() || undefined,
      })
      const lista = r.atributos_actualizados
        .map((a) => `${ATRIBUTOS[a.atributo] ?? a.atributo}: ${textoValor(a.atributo, a.valor)}`)
        .join('; ')
      alTerminar(`${lugar.nombre} quedó verificado (${lista}). La ficha y el planeador ya lo usan.`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="tb-verificacion" onSubmit={guardar} aria-labelledby="titulo-verificacion">
      <h3 id="titulo-verificacion">Verificar: {lugar.nombre}</h3>
      <p className="tb-nota">
        Registra solo lo que viste en persona. Lo que no revisaste se queda como «No lo revisé» y la ficha lo seguirá
        mostrando como «Sin verificar».
      </p>
      <label className="tb-campo tb-campo--bloque">
        Fecha de la visita
        <input
          type="date"
          required
          max={hoyIso()}
          value={fechaVisita}
          onChange={(e) => setFechaVisita(e.target.value)}
        />
      </label>
      {OPCIONES.map(({ atributo, ayuda, valores }) => (
        <fieldset key={atributo} className="tb-segmentado tb-observacion">
          <legend className="tb-observacion__titulo">
            {ATRIBUTOS[atributo]} <span className="tb-nota">{ayuda}</span>
          </legend>
          {[['', 'No lo revisé'] as const, ...valores].map(([valor, etiqueta]) => (
            <label key={valor || 'nada'}>
              <input
                type="radio"
                name={atributo}
                value={valor}
                checked={(observaciones[atributo] ?? '') === valor}
                onChange={() => poner(atributo, valor)}
              />
              {etiqueta}
            </label>
          ))}
        </fieldset>
      ))}
      {NUMERICOS.map(({ atributo, ayuda, max, paso, unidad }) => (
        <label key={atributo} className="tb-campo tb-campo--bloque">
          {ATRIBUTOS[atributo]}
          {unidad ? ` (${unidad})` : ''} <span className="tb-nota">{ayuda} Déjalo vacío si no lo mediste.</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={max}
            step={paso}
            value={observaciones[atributo] ?? ''}
            onChange={(e) => poner(atributo, e.target.value)}
          />
        </label>
      ))}
      <label className="tb-campo tb-campo--bloque">
        Nota (opcional; sin datos de personas)
        <textarea rows={2} maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)} />
      </label>
      {error ? (
        <p className="tb-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="tb-acciones">
        <button type="submit" className="tb-boton" disabled={enviando}>
          {enviando ? 'Guardando…' : `Guardar verificación (${Object.keys(elegidas).length})`}
        </button>
        <button type="button" className="tb-boton-sec" onClick={alCancelar}>
          Elegir otro lugar
        </button>
      </div>
    </form>
  )
}

export function VerificacionCampo({ token, salir }: Props) {
  const [lugar, setLugar] = useState<POIResumen | null>(null)
  const [mensaje, setMensaje] = useState<{ texto: string; poi: string } | null>(null)
  const { datos, error, recargar } = useDatos<{ items: Verificacion[] }>('/moderation/verifications', token, salir)

  return (
    <div className="tb-modulo">
      <p className="tb-intro">
        Las fuentes abiertas casi no tienen datos de accesibilidad. El equipo visita cada lugar con este formulario y lo
        que registra pasa a la ficha como «Verificado», con fecha y confianza. Ninguna recarga de datos lo borra.
      </p>
      <div aria-live="polite">
        {mensaje ? (
          <p className="tb-exito">
            {mensaje.texto} <Link to={`/lugar/${mensaje.poi}`}>Ver la ficha</Link>
          </p>
        ) : null}
      </div>
      {lugar ? (
        <Formulario
          token={token}
          lugar={lugar}
          alCancelar={() => setLugar(null)}
          alTerminar={(texto) => {
            setMensaje({ texto, poi: lugar.poi_id })
            setLugar(null)
            recargar()
          }}
        />
      ) : (
        <BuscarLugar
          token={token}
          alElegir={(p) => {
            setMensaje(null)
            setLugar(p)
          }}
        />
      )}
      <h3>Últimas verificaciones</h3>
      {error ? <ErrorCarga mensaje={error} /> : null}
      {!datos && !error ? <Cargando que="las verificaciones" /> : null}
      {datos && !datos.items.length ? <p>Todavía no hay verificaciones en campo.</p> : null}
      {datos?.items.length ? (
        <TablaDatos
          titulo="Observaciones del equipo en campo"
          filas={datos.items}
          clave={(v, i) => `${v.poi_id}-${v.atributo}-${i}`}
          columnas={[
            { titulo: 'Lugar', valor: (v) => v.nombre },
            { titulo: 'Atributo', valor: (v) => ATRIBUTOS[v.atributo] ?? v.atributo },
            { titulo: 'Valor', valor: (v) => textoValor(v.atributo, v.valor) },
            { titulo: 'Fecha de visita', valor: (v) => fechaDia(v.fecha_visita) },
          ]}
        />
      ) : null}
      <p className="tb-nota">La tabla nunca muestra quién verificó; la bitácora de auditoría sí lo guarda.</p>
    </div>
  )
}
