// Manejo de notificaciones push. Workbox lo importa dentro del service worker (vite.config.ts).
self.addEventListener('push', (evento) => {
  let datos = { titulo: 'Puebla Viva 360', cuerpo: '', url: '/' }
  try {
    datos = { ...datos, ...evento.data.json() }
  } catch {
    if (evento.data) datos.cuerpo = evento.data.text()
  }
  evento.waitUntil(
    self.registration.showNotification(datos.titulo, {
      body: datos.cuerpo,
      icon: '/iconos/icono-192.png',
      badge: '/iconos/icono-192.png',
      lang: 'es-MX',
      data: { url: datos.url },
    }),
  )
})

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const url = new URL(evento.notification.data?.url ?? '/', self.location.origin).href
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => v.url.startsWith(self.location.origin))
      if (abierta) return abierta.navigate(url).then((v) => (v ?? abierta).focus())
      return self.clients.openWindow(url)
    }),
  )
})
