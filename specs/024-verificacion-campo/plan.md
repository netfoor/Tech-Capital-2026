# Plan 024 · Verificación en campo

- Sin migración: `core.poi_accessibility_attribute` y `core.accessibility_evidence` ya tienen estado, origen, fecha, confianza y evidencia.
- Servicio nuevo `backend/app/services/verificacion.py`, con la validación de valores y el registro en la bitácora.
- Endpoints en el router de moderación, porque usan el mismo rol (`Moderador`).
- `semilla.cargar_accesibilidad` excluye `equipo_verificador` del upsert, igual que ya excluía `comunidad`.
- Frontend: `frontend/src/admin/Verificacion.tsx`, con ruta y pestaña en `Tablero.tsx`; ajuste de `Accesibilidad` en `paginas/Ficha.tsx` y textos en `i18n/es.ts`.
