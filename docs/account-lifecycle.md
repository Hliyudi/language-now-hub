# Desactivación y reactivación de cuentas

El rol administrativo existente (`admin`) es el que se usa como super admin en este proyecto. No existe un segundo rol administrativo. Solo este rol puede llamar a `PATCH /api/v1/users/:uid/status` con `{ "disabled": true }` o `{ "disabled": false }`. Los destinos permitidos son estudiantes y maestros; las cuentas administrativas no se desactivan mediante este endpoint.

- Students & Credits tiene vistas Active students / Disabled students, búsqueda, detalle y reactivación.
- Teachers permite desactivar desde Teacher Info y reactivar desde Disabled teachers, incluso cuando no queda ningún maestro activo.
- Se conservan el UID, correo, contraseña, perfil, créditos, asignaciones, clases e historial. Las reservas existentes no se cancelan ni reembolsan automáticamente.
- Las cuentas desactivadas no pueden iniciar sesión ni usar tokens anteriores. Firebase Auth desactiva la cuenta y revoca sus refresh tokens; el backend también consulta el estado y la versión de sesión en cada petición.
- Al reactivar es necesario volver a iniciar sesión. Los tokens antiguos siguen bloqueados, incluso si se desactiva y reactiva dentro del mismo segundo.
- Una pestaña abierta comprueba acceso al recuperar foco y cada minuto mientras está visible; cualquier petición protegida comprueba acceso inmediatamente.
- Los maestros desactivados dejan de ofrecer horarios a estudiantes. No se permiten nuevas reservas ni asignaciones con cuentas desactivadas, tampoco con el override administrativo. Las futuras renovaciones recurrentes se omiten mientras algún participante esté desactivado.
- Si falla Firebase Auth o la actualización final, el acceso permanece bloqueado y la operación se puede reintentar. Se registra quién cambió el estado y cuándo. No se borran documentos.
- Perfiles anteriores sin `disabled` ni `sessionVersion` siguen funcionando como activos, sin migración masiva.

## Validación local

Backend: `npm test -- --runInBand` (45 pruebas) y `npm run build`.
Frontend: `npm test` (20 pruebas), `npx tsc --noEmit -p tsconfig.app.json`, lint de los archivos modificados y `npm run build`.
Playwright usa el backend Nest compilado y emuladores locales de Auth/Firestore para `demo-calendar-e2e`. Las 14 pruebas de `tests/integration/calendar.spec.ts` pasaron el 16 de octubre de 2026 y cubren el calendario, los permisos por rol, la desactivación/reactivación, sesiones antiguas, persistencia de datos, interfaz móvil y recuperación de errores. No utiliza cuentas ni datos de producción.

Para repetir:

```sh
FIREBASE_EMULATORS_PATH=/tmp/language-calendar-emulators firebase emulators:start --only auth,firestore --project demo-calendar-e2e --config tests/integration/firebase.json
```

En otra terminal, desde el frontend:

```sh
npx playwright test --config playwright.integration.config.ts
```

Los cambios requieren publicar tanto backend como frontend. Esta tarea solo modifica y prueba los proyectos locales.

### Límite conocido de la validación emulada

Firebase Tools 13.35.1 genera el refresh token a partir del UID/proveedor y usa el último login del usuario como `auth_time` al renovarlo. El token de actualización anterior y el nuevo son idénticos en ese emulador. Por ello la prueba de navegador valida el bloqueo de refresh **antes** del nuevo login y de los ID tokens antiguos también **después** del nuevo login; la renovación de una sesión anterior después de un nuevo login se verifica en pruebas del backend con la fecha original de autenticación. La revocación real debe verificarse en un entorno Firebase de staging antes de publicar.

La comprobación adicional `auth_time > sessionsRevokedAt` sigue el criterio de la [documentación oficial de sesiones de Firebase](https://firebase.google.com/docs/auth/admin/manage-sessions). Al iniciar sesión inmediatamente después de reactivar puede haber una espera inferior a un segundo para obtener una autenticación posterior a la revocación.
