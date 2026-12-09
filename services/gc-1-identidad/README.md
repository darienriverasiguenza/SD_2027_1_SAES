# GC-1 · Identidad y acceso

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | Node.js 24 · `nodejs24.x` (arm64). Sin dependencias: el runtime ya trae el AWS SDK v3 |
| Contrato | [`docs/contratos/GC-1_IdentidadAcceso.json`](../../docs/contratos/GC-1_IdentidadAcceso.json) |
| Esquema de BD | `gc1` (todavía sin uso, ver *Pendiente*) |
| Función en el template | `Gc1IdentidadFunction` + tabla `Gc1ContadoresTable` (sección `# --- GC-1 ...` de `infrastructure/template.yaml`) |

## Qué hace

Una sola Lambda atiende todas las rutas de GC-1. API Gateway ya validó el Access Token de Cognito; la Lambda revisa el rol con `cognito:groups` contra el `x-roles` del contrato y responde `403 SIN_PERMISO` si no coincide.

| Ruta | Roles | Qué hace |
|---|---|---|
| `GET /api/v1/auth/me` | todos | Rol, ruta de inicio (`/alumno`, `/docente`, `/admin`) y permisos del usuario. El portal lo llama después de `signIn()` |
| `GET /api/v1/roles` | Administrador | Roles y sus permisos |
| `POST /api/v1/usuarios` | Administrador | Alta: genera el número de cuenta y una contraseña temporal, crea la cuenta en Cognito y la mete al grupo de su rol |
| `GET /api/v1/usuarios?rol=` | Administrador | Lista las cuentas de un rol (50 por página, `siguiente` para la que sigue) |

**Número de cuenta:** `AAAA` + dígito de rol (`1` Alumno, `2` Docente, `9` Administrador) + consecutivo de 5 dígitos. Ej. `2027100001`. El consecutivo sale de un contador atómico en DynamoDB (`Rol#año`), así dos altas simultáneas nunca repiten número.

**Primer ingreso:** la cuenta queda en `FORCE_CHANGE_PASSWORD`. Al iniciar sesión con la contraseña temporal (caduca en 7 días), Cognito responde el desafío `NEW_PASSWORD_REQUIRED` y el portal pide la nueva (`confirmSignIn()` de Amplify).

**Correo y cambio de contraseña (sin Lambda):** el portal los hace directo contra Cognito con la sesión del usuario:
- Registrar o cambiar correo: `updateUserAttributes({ userAttributes: { email } })` → llega un código al correo → `confirmUserAttribute({ userAttributeKey: 'email', confirmationCode })`. Hasta verificarlo, el correo anterior sigue vigente (`UserAttributeUpdateSettings` del User Pool). Con el correo verificado ya funciona *Olvidé mi contraseña*.
- Cambiar contraseña: `updatePassword({ oldPassword, newPassword })`.

## Estructura

```
src/index.mjs      handler: conecta las rutas con Cognito y DynamoDB
src/rutas.mjs      enrutador por routeKey (no usa el SDK: se prueba sin AWS)
src/sesion.mjs     GET /auth/me
src/roles.mjs      GET /roles
src/usuarios.mjs   POST y GET /usuarios, número de cuenta, contraseña temporal
src/permisos.mjs   permisos por rol (fijos por ahora)
src/comun.mjs      claims, grupos, respuestas y errores {codigo, mensaje, campos}
events/            peticiones de ejemplo (formato HTTP API 2.0)
test/              pruebas con node:test
scripts/crear-primer-admin.ps1
```

## Probar

Requisito: Node.js 20 o superior (no hace falta instalar paquetes).

```bash
cd services/gc-1-identidad
npm test
```

Con SAM: `cd infrastructure && sam build Gc1IdentidadFunction`.

## Primer Administrador (una sola vez, después del primer despliegue)

Las altas requieren un Administrador, así que el primero se crea desde la terminal con AWS CLI (perfil `saes`):

```powershell
.\services\gc-1-identidad\scripts\crear-primer-admin.ps1 -Nombre "Ana" -Apellidos "López Ruiz"
```

Usa el número reservado `AAAA900000` e imprime la contraseña temporal.

## Pendiente

- `PUT /api/v1/roles/{id}/permisos`: requiere guardar los permisos en MariaDB (`gc1`); hoy están fijos en `src/permisos.mjs` y la ruta no está publicada.
- App Client M2M para llamadas entre servicios (ver comentario en el template).
