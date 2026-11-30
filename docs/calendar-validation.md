# Calendario: permisos y validación

Cambios locales del 16 de octubre de 2026 en `language-now-hub` y `language-now-hub-backend`. El rol `admin` existente representa al super admin. Los cambios aún no se han publicado.

## Super admin

- Puede agregar, modificar y borrar disponibilidad en fechas pasadas, actuales o futuras. Las clases pasadas siguen en gris, pero sus acciones están habilitadas en escritorio y móvil.
- Puede crear y reasignar reservas sin las restricciones de anticipación, horario presencial, traslado o descanso del teacher. No necesita activar una casilla de excepción.
- Puede modificar la plantilla recurrente cualquier día y usar cualquier tipo de clase en los horarios del calendario. Las excepciones de horario y traslado se conservan al generar las semanas y al actualizar la plantilla.
- Una disponibilidad manual creada por el admin puede usarse como excepción de un descanso. Las plantillas generales siguen respetando los períodos de descanso; para una excepción de una fecha específica se agrega la clase en esa semana.
- Puede cancelar una reserva pasada o completada desde Class Details y elegir si devuelve el crédito. Las cancelaciones son idempotentes y no duplican reembolsos.
- Desde Disabled teachers → View calendar puede administrar clases existentes sin reactivar la cuenta.

## Teacher y student

- El teacher conserva sus controles de anticipación de 48 horas, fines de semana para la plantilla recurrente, horario presencial de 7:00–20:00 y separación de una hora entre virtual y presencial. Las clases pasadas continúan bloqueadas. Se conserva el comportamiento previo de desbloqueo de horas bloqueadas.
- El teacher no puede borrar reservas ni obtener permisos de admin enviando `override` u otros campos en la petición. El backend verifica el rol y las reglas en sus rutas propias.
- Las reglas de reserva y reprogramación del student siguen vigentes.

## Integridad

- Eliminar una disponibilidad deja una excepción invisible para evitar que la plantilla la vuelva a generar.
- Para borrar una clase reservada se cancela su reserva desde los detalles. No se sobrescriben reservas existentes de forma silenciosa.
- Los controles de cuentas desactivadas, créditos y validez de datos se conservan. El admin puede gestionar clases existentes de cuentas desactivadas; para nuevas reservas las cuentas deben estar activas.
- Abrir el selector de tipo no guarda cambios. El enlace de reunión se abre con el botón Open link y utiliza exclusivamente el enlace guardado.

## Verificación

Resultado final: 19 pruebas de Playwright, 49 del backend y 22 del frontend aprobadas.

Frontend: Vitest, TypeScript, lint de archivos modificados y compilación de producción.
Backend: Jest y compilación Nest.
Playwright: `tests/integration/calendar.spec.ts`, con la aplicación Nest real y Firebase Auth/Firestore emulados en `demo-calendar-e2e`. Cubre fechas pasadas, borrado de clases completadas en móvil, excepciones recurrentes, permisos de teacher, persistencia después de recargar, cancelaciones concurrentes, reprogramación y desactivación/reactivación de usuarios.

Para repetir, compilar el backend vecino y ejecutar desde el frontend:

```sh
FIREBASE_EMULATORS_PATH=/tmp/language-calendar-emulators firebase emulators:start --only auth,firestore --project demo-calendar-e2e --config tests/integration/firebase.json
```

En otra terminal:

```sh
npx playwright test --config playwright.integration.config.ts
```

La suite borra únicamente los datos del proyecto demo en los emuladores locales antes de cada caso. No utiliza cuentas ni datos de producción. Los límites de la validación de sesiones emuladas se describen en `account-lifecycle.md`.
