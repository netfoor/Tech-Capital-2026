import { borrarSuscripcionPush, obtenerLlavePush, probarPush, registrarSuscripcionPush } from '../api/cliente'

export function pushSoportado(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function aBytes(base64: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4)
  const binario = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(new ArrayBuffer(binario.length))
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

export async function suscripcionActual(): Promise<PushSubscription | null> {
  if (!pushSoportado()) return null
  const registro = await navigator.serviceWorker.ready
  return registro.pushManager.getSubscription()
}

/** Pide permiso, se suscribe con la llave VAPID del servidor y guarda la suscripción. */
export async function activarPush(): Promise<'activo' | 'denegado'> {
  const permiso = await Notification.requestPermission()
  if (permiso !== 'granted') return 'denegado'
  const llave = await obtenerLlavePush()
  const registro = await navigator.serviceWorker.ready
  const suscripcion =
    (await registro.pushManager.getSubscription()) ??
    (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(llave) }))
  await registrarSuscripcionPush(suscripcion.toJSON())
  return 'activo'
}

export async function desactivarPush(): Promise<void> {
  const suscripcion = await suscripcionActual()
  if (!suscripcion) return
  await borrarSuscripcionPush(suscripcion.endpoint).catch(() => undefined)
  await suscripcion.unsubscribe()
}

export { probarPush }
