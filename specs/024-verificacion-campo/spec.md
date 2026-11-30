# 024 · Verificación en campo de la accesibilidad

Contexto maestro: §06.2 (cada atributo guarda origen, fecha, confianza y estado), §06.7 (porcentaje de fichas verificadas) y [F15] (auditoría del equipo en 8 a 15 lugares del corredor, con formulario estructurado, como fuente «verificada por equipo»).

## Problema

Solo 43 de 1,991 lugares (2.2 %) traen algún dato de accesibilidad en fuentes abiertas (`reports/calidad_datos.md`). Hasta esta spec no existía ninguna vía para que un atributo pasara a `verificado`: la moderación solo deja `reportado`. Por eso la ficha mostraba «Sin verificar» en casi todo, sin forma de corregirlo.

## Qué se construye

1. **API** `POST /moderation/verifications` (analista o admin): el equipo registra lo que observó en un lugar. Cada atributo queda con `estado=verificado`, `origen=equipo_verificador`, `confianza=0.9` y la fecha de la visita. Se guarda evidencia en `core.accessibility_evidence` y una entrada `verificacion_campo` en la bitácora.
2. **API** `GET /moderation/verifications`: últimas observaciones, sin decir quién verificó.
3. **Semilla**: una recarga no pisa lo que vino de `comunidad` ni de `equipo_verificador`.
4. **Tablero**: módulo «Verificación en campo» en `/admin/verificacion` (solo moderadores). Busca el lugar, muestra su fuente (OSM, DENUE o SIC) porque hay duplicados, y pide solo lo que se revisó: «No lo revisé» es la opción por omisión.
5. **Ficha**: lo que sí sabemos se lista; lo que no, se agrupa en una línea «Todavía sin dato: …». Si no hay ningún dato, un aviso explica por qué y ofrece reportar una barrera.

## Reglas

- Valores: `si`, `no` o `parcial` para los atributos sí/no; `lisa`, `irregular` o `empedrado` para la superficie; enteros de 0 a 200 para los escalones; de 0 a 100 para la pendiente.
- La visita no puede ser futura ni tener más de un año.
- Los lugares sintéticos no aparecen en la búsqueda del módulo.
- El dato verificado lo ve el recomendador al instante, igual que un reporte aceptado.

## Fuera de alcance

- Fotos de la visita ([F15] las pide). Queda como pendiente.
- Formulario sin conexión para usar en el lugar.

## Preguntas abiertas

- 2026-11-30: confianza 0.9 para la observación del equipo (la comunidad usa 0.6 y OSM 0.6). Es la opción conservadora: no llega a 1 porque el lugar puede cambiar.
