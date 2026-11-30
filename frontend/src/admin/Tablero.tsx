import { useCallback, useState, type FormEvent } from 'react'
import { Link, Navigate, NavLink, Route, Routes } from 'react-router'
import { guardarSesion, iniciarSesion, registrarSecretaria, sesionGuardada, type Sesion } from './api'
import { Experiencia, Inclusion, Moderacion, OfertaDemanda, Panorama } from './modulos'
import { VerificacionCampo } from './Verificacion'
import { ContextoVista, type Vista } from './vista'
import './tablero.css'

const ROLES_TABLERO = ['viewer', 'analista', 'admin']
const MODERADORES = ['analista', 'admin']

const MODULOS = [
  { ruta: 'oferta-demanda', nombre: 'Oferta–demanda', Componente: OfertaDemanda },
  { ruta: 'inclusion', nombre: 'Inclusión', Componente: Inclusion },
  { ruta: 'panorama', nombre: 'Panorama', Componente: Panorama },
  { ruta: 'experiencia', nombre: 'Experiencia', Componente: Experiencia },
]

function InicioSesion({ alEntrar }: { alEntrar: (s: Sesion) => void }) {
  const [modo, setModo] = useState<'entrar' | 'crear'>('entrar')
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const crear = modo === 'crear'

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (crear && contrasena.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    setEnviando(true)
    setError(null)
    try {
      const sesion = crear ? await registrarSecretaria(correo, contrasena, codigo) : await iniciarSesion(correo, contrasena)
      if (!ROLES_TABLERO.includes(sesion.usuario.rol)) {
        setError('Tu cuenta no tiene acceso al tablero institucional.')
        return
      }
      alEntrar(sesion)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main id="contenido" className="tb-entrada">
      <a href="/" className="tb-volver">
        ← Volver a la app
      </a>
      <h1>Tablero institucional</h1>
      <p>Indicadores agregados para la Secretaría de Desarrollo Turístico de Puebla. Acceso con cuenta de analista.</p>
      <div className="tb-modos" role="group" aria-label="¿Ya tienes cuenta?">
        <button type="button" aria-pressed={!crear} onClick={() => (setModo('entrar'), setError(null))}>
          Iniciar sesión
        </button>
        <button type="button" aria-pressed={crear} onClick={() => (setModo('crear'), setError(null))}>
          Crear cuenta
        </button>
      </div>
      <form onSubmit={enviar} className="tb-formulario" noValidate>
        <label>
          Correo
          <input type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete={crear ? 'new-password' : 'current-password'}
            required
            minLength={crear ? 8 : undefined}
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
          />
        </label>
        {crear ? (
          <label>
            Código de la Secretaría
            <input type="password" autoComplete="off" required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
            <span className="tb-ayuda">Te lo da la persona que administra el tablero.</span>
          </label>
        ) : null}
        {error ? (
          <p role="alert" className="tb-error">
            {error}
          </p>
        ) : null}
        <button type="submit" className="tb-boton" disabled={enviando}>
          {enviando ? (crear ? 'Creando…' : 'Entrando…') : crear ? 'Crear cuenta de analista' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}

export function Tablero() {
  const [sesion, setSesion] = useState<Sesion | null>(() => sesionGuardada())
  const [vista, setVista] = useState<Vista>('ejecutiva')

  const entrar = (s: Sesion) => {
    guardarSesion(s)
    setSesion(s)
  }
  const salir = useCallback(() => {
    guardarSesion(null)
    setSesion(null)
  }, [])

  if (!sesion) return <InicioSesion alEntrar={entrar} />
  const modera = MODERADORES.includes(sesion.usuario.rol)

  return (
    <ContextoVista.Provider value={vista}>
      <div className="tb">
        <header className="tb-cabeza">
          <div>
            <p className="tb-marca">Puebla Viva 360 · Secretaría de Desarrollo Turístico</p>
            <h1>Tablero institucional</h1>
          </div>
          <div className="tb-cabeza-acciones">
            <fieldset className="tb-segmentado">
              <legend>Vista</legend>
              {(['ejecutiva', 'tecnica'] as const).map((v) => (
                <label key={v}>
                  <input type="radio" name="vista" value={v} checked={vista === v} onChange={() => setVista(v)} />
                  {v === 'ejecutiva' ? 'Ejecutiva' : 'Técnica'}
                </label>
              ))}
            </fieldset>
            <p className="tb-usuario">
              {sesion.usuario.nombre_visible ?? sesion.usuario.correo} · {sesion.usuario.rol}
            </p>
            <Link to="/">App del visitante</Link>
            <button type="button" className="tb-boton-sec" onClick={salir}>
              Cerrar sesión
            </button>
          </div>
        </header>
        <nav aria-label="Módulos del tablero" className="tb-pestanas">
          {MODULOS.map((m) => (
            <NavLink key={m.ruta} to={`/admin/${m.ruta}`}>
              {m.nombre}
            </NavLink>
          ))}
          {modera ? <NavLink to="/admin/moderacion">Moderación</NavLink> : null}
          {modera ? <NavLink to="/admin/verificacion">Verificación en campo</NavLink> : null}
        </nav>
        <main id="contenido" className="tb-contenido">
          <Routes>
            <Route index element={<Navigate to="oferta-demanda" replace />} />
            {MODULOS.map(({ ruta, nombre, Componente }) => (
              <Route
                key={ruta}
                path={ruta}
                element={
                  <>
                    <h2>{nombre}</h2>
                    <Componente token={sesion.token} salir={salir} />
                  </>
                }
              />
            ))}
            {modera ? (
              <Route
                path="moderacion"
                element={
                  <>
                    <h2>Moderación de reportes de barrera</h2>
                    <Moderacion token={sesion.token} salir={salir} />
                  </>
                }
              />
            ) : null}
            {modera ? (
              <Route
                path="verificacion"
                element={
                  <>
                    <h2>Verificación en campo</h2>
                    <VerificacionCampo token={sesion.token} salir={salir} />
                  </>
                }
              />
            ) : null}
            <Route path="*" element={<Navigate to="oferta-demanda" replace />} />
          </Routes>
        </main>
        <footer className="tb-pie">
          La Secretaría ve agregados, nunca personas. Cada cifra tiene ficha, fuente y fecha de cálculo.
        </footer>
      </div>
    </ContextoVista.Provider>
  )
}

export default Tablero
