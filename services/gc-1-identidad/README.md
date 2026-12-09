# GC-1 · Identidad y acceso

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | Node.js 24 · `nodejs24.x` (x86_64, como los demás GC). Sin dependencias: el runtime ya trae el AWS SDK v3 |
| Contrato | [`docs/contratos/GC-1_IdentidadAcceso.json`](../../docs/contratos/GC-1_IdentidadAcceso.json) |
| Esquema de BD | `gc1` (todavía sin uso, ver *Pendiente*) |
| Lambdas en el template | Una por funcionalidad (sección `# --- GC-1 ...` de `infrastructure/template.yaml`) |

## Qué hace

Hay **una Lambda por funcionalidad**; todas comparten esta carpeta y trabajan contra el User Pool `saes-usuarios`. Las altas de cuentas **no** son de GC-1: los alumnos los da de alta GC-2 (`POST /api/v1/alumnos`).

| Lambda | Handler | Ruta | Token | Qué hace |
|---|---|---|---|---|
| `Gc1IniciarSesionFunction` | `src/handlers/iniciar-sesion` | `POST /api/v1/auth/login` | no | Inicia sesión con `{ numeroCuenta, contrasena }`. Devuelve `accessToken`, `idToken`, `expiraEn` (1800 s), `grupos`, `rol`, `rutaInicio` y `permisos` |
| `Gc1NuevaContrasenaFunction` | `src/handlers/nueva-contrasena` | `POST /api/v1/auth/nueva-contrasena` | no | Primer ingreso: si el login respondió `{ desafio: "NUEVA_CONTRASENA", sesion }`, define la contraseña nueva y entrega la sesión |
| `Gc1SolicitarRecuperacionFunction` | `src/handlers/solicitar-recuperacion` | `POST /api/v1/auth/recuperacion` | no | `{ numeroCuenta }` → Cognito manda un código al correo verificado de la cuenta. Responde `202` exista o no la cuenta |
| `Gc1ConfirmarRecuperacionFunction` | `src/handlers/confirmar-recuperacion` | `POST /api/v1/auth/recuperacion/confirmar` | no | `{ numeroCuenta, codigo, contrasenaNueva }` → cambia la contraseña |
| `Gc1ObtenerSesionFunction` | `src/handlers/obtener-sesion` | `GET /api/v1/auth/me` | sí | Rol, ruta de inicio y permisos del token (para recargar la página sin volver a iniciar sesión) |
| `Gc1ConsultarRolesFunction` | `src/handlers/consultar-roles` | `GET /api/v1/roles` | sí, Administrador | Roles y sus permisos |

- **Número de cuenta:** 10 dígitos, el mismo formato que la boleta de GC-2 (`AAAA` + 2 dígitos + consecutivo de 4, ej. `2027350001`). Es el `username` de Cognito.
- **Sesión de 30 minutos:** el Access Token y el ID Token duran 30 min y el login no entrega Refresh Token; al vencer, el portal vuelve a pedir el login. El portal manda `Authorization: Bearer <accessToken>` a todas las rutas del SAES; API Gateway lo valida y cada GC revisa `cognito:groups`.
- **Recuperación:** el User Pool solo recupera por **correo verificado** (`AccountRecoverySetting`). GC-2 registra el correo del alumno ya verificado al darlo de alta.
- **Errores** (`{ codigo, mensaje, campos }`): `CREDENCIALES_INVALIDAS` (401, no revela si la cuenta existe), `CONTRASENA_TEMPORAL_VENCIDA` (401), `CONTRASENA_NO_VALIDA`, `CODIGO_INVALIDO`, `CODIGO_VENCIDO`, `RECUPERACION_NO_DISPONIBLE` (400), `DEMASIADOS_INTENTOS` (429). Cognito bloquea temporalmente una cuenta tras varios intentos fallidos.

Ejemplo de uso desde el portal:

```js
const r = await fetch(`${API_URL}/api/v1/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ numeroCuenta: '2027350001', contrasena }),
});
const sesion = await r.json();          // { accessToken, rol, rutaInicio, permisos, ... } o { desafio, sesion }
// Después: fetch(`${API_URL}/api/v1/...`, { headers: { Authorization: `Bearer ${sesion.accessToken}` } })
```

## Estructura

```
src/handlers/*.mjs     un handler por Lambda: cada uno ejecuta SOLO su operación
src/operaciones.mjs    operación -> ruta y función, con el manejo de errores común (no usa el SDK: se prueba sin AWS)
src/cognito.mjs        cliente de Cognito (solo lo cargan las 4 Lambdas de autenticación)
src/autenticacion.mjs  login, primer ingreso y recuperación de contraseña
src/sesion.mjs         GET /auth/me
src/roles.mjs          GET /roles
src/permisos.mjs       permisos y pantalla de inicio por rol (fijos por ahora)
src/comun.mjs          claims, grupos, respuestas y errores
events/                peticiones de ejemplo (formato HTTP API 2.0)
test/                  pruebas con node:test (operaciones y una Lambda por funcionalidad)
scripts/crear-primer-admin.ps1
```

## Probar

Requisito: Node.js 20 o superior (no hace falta instalar paquetes).

```bash
cd services/gc-1-identidad
npm test
```

Con SAM: `cd infrastructure && sam build Gc1IniciarSesionFunction` (o el nombre de cualquier Lambda de la tabla).

## Primer Administrador (una sola vez, después del primer despliegue)

Las altas de GC-2 exigen un Administrador, así que el primero se crea desde la terminal con AWS CLI (perfil `saes`). El correo queda verificado para que pueda recuperar su contraseña:

```powershell
.\services\gc-1-identidad\scripts\crear-primer-admin.ps1 -Nombre "Ana" -Apellidos "López Ruiz" -Correo "ana@ejemplo.com"
```

Usa el número `AAAA990001` (mismo formato de 10 dígitos) e imprime la contraseña temporal.

## Pendiente

- `PUT /api/v1/roles/{id}/permisos`: requiere guardar los permisos en MariaDB (`gc1`); hoy están fijos en `src/permisos.mjs` y la ruta no está publicada.
- Actualizar `docs/GC-1/GC-1_DiagramaSecuencia.puml` al login por la API.
- App Client M2M para llamadas entre servicios (ver comentario en el template).
