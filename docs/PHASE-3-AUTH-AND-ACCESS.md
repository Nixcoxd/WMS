# Fase 3 — Diseño de autenticación, cuentas y permisos

Estado: DISEÑO PREPARATORIO; NO IMPLEMENTADO NI CONECTADO (3 de diciembre de 2026).

## Alcance ejecutado en esta fase
Se documenta la arquitectura y los flujos de autenticación y administración de usuarios para WMS RANCHILLO. No se crean cuentas, no se envían correos, no se configura ni conecta un proyecto Supabase, no se aplican migraciones SQL, no se modifican datos de inventario y no se realizan despliegues.

## Situación técnica verificada del repositorio
- La aplicación actual es Next.js App Router y su pantalla principal carga `components/WmsApp.tsx`.
- El inventario y los movimientos se guardan en el navegador mediante `localStorage` con la clave `wms-ranchillo-next-v1`.
- En la raíz revisada no existe `middleware.ts`; la pantalla principal no tiene una puerta de autenticación.
- El esquema de Fase 2 propone `auth.users`, `user_profiles` y `user_warehouse_roles`, pero sigue siendo un borrador no aplicado.
- Por tanto, hoy no existe autenticación multiusuario ni autorización efectiva por roles. Esta documentación no cambia ese estado.

## Decisiones de arquitectura

### 1. Identidad y sesión
- Supabase Auth será el proveedor de identidad cuando se autorice expresamente la conexión.
- No almacenar contraseñas, tokens de recuperación ni secretos en tablas de negocio, localStorage, código cliente o repositorio.
- Usar sesiones seguras administradas por el SDK oficial para Next.js, cookies protegidas y validación de sesión en servidor.
- Configurar cookies HttpOnly, Secure en producción y SameSite apropiado; nunca confiar en un rol enviado por el navegador.
- La clave service-role solo podrá existir en entorno servidor protegido. Nunca usarla en componentes cliente, variables NEXT_PUBLIC ni repositorio.

### 2. Alta de trabajadores
- Desactivar el registro público.
- Solo ADMIN podrá solicitar altas; SUPERVISOR podrá proponer altas si la política operativa lo permite, pero no conceder ADMIN.
- Crear cuentas mediante invitación por correo desde un endpoint/acción exclusivamente servidor, con verificación de sesión y rol.
- La invitación debe ser de un solo uso, con expiración, y el trabajador deberá establecer su contraseña y completar la verificación de correo.
- El alta crea el perfil laboral y asignaciones explícitas por almacén. No asignar acceso a ambos almacenes por defecto.
- El código de trabajador debe ser único. El correo no debe usarse como identificador visible de inventario.

### 3. Recuperación y cambio de contraseña
1. El usuario solicita recuperación con su correo.
2. La respuesta de la pantalla será genérica para no revelar si la cuenta existe.
3. Auth envía un enlace de un solo uso con expiración y redirección a una ruta permitida del dominio.
4. La ruta valida el token en servidor y permite establecer una contraseña nueva.
5. Al completar el cambio, invalidar sesiones anteriores cuando la capacidad del proveedor lo permita y registrar el evento de seguridad.
6. Nunca solicitar ni registrar la contraseña actual/nueva en logs, auditoría o analítica.
7. El cambio de correo requiere re-verificación; no cambiar el correo directamente desde el perfil local.

### 4. Ciclo de vida de cuentas
- Estados de negocio: INVITED, ACTIVE, SUSPENDED y DEACTIVATED. El estado ACTIVE debe ser requisito para operar.
- Suspender/desactivar no elimina movimientos, reservas históricas ni eventos de auditoría.
- La desactivación debe revocar asignaciones, bloquear nuevas operaciones y cerrar/revocar sesiones desde el servidor.
- Reactivar requiere autorización y reasignación explícita de roles.
- La eliminación física de identidades queda prohibida mientras existan referencias operativas; preferir desactivación y retención controlada.
- ADMIN no puede desactivarse a sí mismo si es el último administrador activo.

### 5. Roles y alcance por almacén
Los roles se asignan por almacén, nunca solo por ocultar botones en la interfaz.

| Rol | Permisos previstos |
|---|---|
| ADMIN | Administración de trabajadores, roles y configuración; acceso operativo completo |
| SUPERVISOR | Supervisar y aprobar operaciones; gestionar excepciones dentro de su almacén |
| RECEPTION | Registrar recepción y tareas de QA/putaway autorizadas |
| WAREHOUSE_OPERATOR | Traslados y movimientos internos autorizados |
| PICK_DISPATCH | Reservas, picking, preparación y despacho autorizado |
| AUDITOR | Lectura de datos e historial; sin escritura operativa |

- Denegar por defecto. Comprobar rol y almacén en cada endpoint/RPC, además de RLS.
- ADMIN global requiere asignación explícita y proceso de bootstrap privilegiado, nunca auto-registro.
- Las políticas RLS de Fase 2 requieren corrección y pruebas: evitar consultas recursivas a `user_warehouse_roles`, restringir lectura de SSCC y evitar que catálogos dependan de tener saldo. No dar por validado el borrador actual.

## Rutas y experiencia previstas
- `/login`: acceso con correo y contraseña.
- `/forgot-password`: solicitud genérica de recuperación.
- `/reset-password`: validación del enlace y nueva contraseña.
- `/auth/callback`: intercambio/validación de códigos de invitación o recuperación.
- `/app`: área protegida; redirigir a `/login` si no hay sesión válida.
- `/admin/users`: solo ADMIN; altas por invitación, suspensión, desactivación y asignaciones.
- `/account/security`: cambio de contraseña, estado de verificación y cierre de sesiones cuando esté soportado.

Todas las rutas de escritura deben volver a validar sesión, perfil activo, rol y almacén en servidor. El middleware solo mejora la navegación; no sustituye la autorización del servidor ni RLS.

## Auditoría de seguridad
Registrar sin secretos: actor, acción, usuario afectado, almacén/alcance, fecha, resultado y motivo. Registrar invitación, aceptación, recuperación completada, cambio de correo, cambio de rol, suspensión, reactivación, desactivación y cierre administrativo de sesiones. No registrar contraseñas, tokens, enlaces completos ni cookies.

## Pruebas obligatorias antes de habilitar
1. Sin sesión: todas las rutas privadas y endpoints de escritura deniegan acceso.
2. Perfil inactivo/suspendido: sesión existente no permite operaciones.
3. Cada rol: pruebas positivas y negativas para cada almacén.
4. Usuario de INSUMOS no puede leer ni operar en `and insumos` sin asignación.
5. AUDITOR no puede crear, editar, reservar, mover ni despachar.
6. No se puede elevar el propio rol ni crear otro ADMIN desde el cliente.
7. Invitaciones y enlaces de recuperación: expiración, un solo uso, dominio permitido y respuestas anti-enumeración.
8. Revocación/desactivación: sesiones anteriores pierden acceso.
9. Último ADMIN protegido contra auto-bloqueo.
10. RLS y RPC se prueban con usuarios reales de prueba en un entorno aislado; no usar inventario productivo.
11. Verificar que ningún secreto aparece en bundle cliente, logs, repositorio o variables públicas.
12. Compilación, lint, pruebas unitarias y pruebas E2E de acceso antes de cualquier despliegue.

## Bloqueos y siguiente autorización
La implementación real está bloqueada hasta que el usuario autorice por separado conectar/seleccionar el proyecto Supabase correcto, configurar variables seguras, aplicar migraciones revisadas y habilitar correos. La primera cuenta ADMIN requiere un procedimiento de bootstrap controlado fuera del registro público. No se debe importar inventario real ni migrar localStorage automáticamente sin un plan de conciliación y respaldo.

## Criterio de aceptación de Fase 3
La fase se considera preparada documentalmente cuando la arquitectura, flujos, roles, controles y pruebas anteriores están versionados. No significa que el login, recuperación, usuarios o permisos estén funcionando en la aplicación.
