# Documentación SAES

## Contratos de la API REST (`contratos/`)

Un archivo **OpenAPI 3.0 en JSON** por grupo de capacidades. Cada archivo es independiente
(incluye seguridad, error estándar y esquemas comunes), así que se puede abrir directo en
[Swagger Editor](https://editor.swagger.io), importar en Postman o usar para generar código.

**[Contrato_API_SAES.pdf](Contrato_API_SAES.pdf)** es la versión legible de estos JSON: convenciones,
tabla de operaciones por GC, detalle de entradas y salidas, y la tabla de cambios respecto a la
propuesta original (`Grupos de capacidades.pdf`).

| Archivo | Operaciones |
|---|---|
| `GC-1_IdentidadAcceso.json` | `/auth/me`, `/roles`, `/roles/{id}/permisos` (login, logout y recuperación son de Cognito) |
| `GC-2_GestionAlumnos.json` | `/alumnos`, `/alumnos/{boleta}`, `/expediente`, `/situacion` |
| `GC-3_GestionDocentes.json` | `/docentes`, `/carga-academica`, `/asignaciones` |
| `GC-4_OfertaAcademica.json` | `/materias`, `/grupos`, `/grupos/{id}/cupo` (PUT asigna, PATCH aparta/devuelve), `/grupos/{id}/horario`, `/horarios`, `/oferta-academica` |
| `GC-5_Inscripciones.json` | `/inscripciones`, `/reinscripciones`, `/movimientos-academicos` (los cambios de grupo son movimientos `CAMBIO`) |
| `GC-6_EvaluacionCalificaciones.json` | `/evaluaciones`, `/evaluaciones/{id}/calificaciones/{boleta}`, `/evaluaciones/{id}/acta`, `/solicitudes-correccion`, `/consolidaciones`, `/alumnos/{boleta}/calificaciones` |

Cada operación indica en `x-roles` qué grupos de Cognito pueden llamarla
(`Servicio GC-N` = llamada entre servicios con token M2M). GC-7 a GC-11 aún no tienen contrato JSON.

### Contrato unificado: `SAES_API.json`

Un solo OpenAPI con las 49 operaciones de todos los GC (tags agrupados por GC con `x-tagGroups`,
cada operación marcada con `x-gc`). Se genera; no se edita a mano:

```
node scripts/unir_contratos.js
```

El script falla si dos GC repiten una ruta o definen distinto un esquema con el mismo nombre,
para que el conflicto se corrija en el contrato del GC.

## Mapa de servicios (`MapaServicios/`)

**[MapaServicios_SAES.pdf](MapaServicios/MapaServicios_SAES.pdf)** reúne todos los diagramas en un solo documento.

| Archivo | Contenido |
|---|---|
| `MapaServicios/MapaServicios_Componentes.puml` | Componentes: frontend, Cognito, API Gateway, un componente Lambda por GC con sus rutas, dependencias entre GC e infraestructura (RDS, S3, SNS, CloudWatch). Se edita a mano. |
| `MapaServicios/MapaServicios_Clases.puml` | Vista general (maestro): una clase de servicio por GC con todos sus métodos. **Generado.** |
| `GC-N/GC-N_DiagramaClases.puml` | Clases de servicio (métodos con parámetros, retorno, ruta y roles) y DTO de cada GC con sus campos. **Generado.** |

Las clases de servicio solo tienen métodos (cada método es una operación de la API); los
atributos están en los DTO, que son los campos del JSON. Las flechas "usa" entre servicios
del mismo GC se configuran en `USA` del script.

Los diagramas de clases se generan desde los contratos JSON; no se editan a mano:

```
node scripts/generar_diagramas_clases.js
```

Si agregas una dependencia entre GC, actualiza `DEPENDENCIAS` en el script y el diagrama de componentes.

## Diagramas de secuencia (`GC-N/`)

| Archivo | Contenido |
|---|---|
| `GC-N_DiagramaSecuencia.puml` | Fuente (PlantUML). Es el único que se edita. |
| `GC-N_DiagramaSecuencia.png` | Imagen generada. |
| `GC-N_DiagramaSecuencia.pdf` | PDF generado. |

Todos los `.puml` empiezan con `!include ../estilo-secuencia.iuml` e incluyen
`!include ../leyenda-secuencia.iuml` después de los participantes; no agregues `skinparam` propios.
Título: `GC-N: Nombre del módulo`.

### Plantilla común

| Elemento | Regla |
|---|---|
| Actores | Solo los grupos de Cognito: `Alumno`, `Docente`, `Administrador` |
| Participantes | `Portal web (SPA)` → `Amazon API Gateway (authorizer Cognito)` → **las clases de servicio del diagrama de clases** (`XService`, Lambda GC-N) → otros GC → `Amazon RDS (esquema gcN)` |
| Portal → API Gateway | Método HTTP + ruta `/api/v1` del contrato + `{cuerpo}` |
| API Gateway → servicio | El **método del diagrama de clases** (`operationId` del contrato), p. ej. `realizarInscripcion(cuerpo: SolicitudCarga)` |
| Servicio → otro GC | Ruta del contrato del otro GC + `(token M2M)` |
| Respuestas | Éxito: código HTTP + DTO (`201 Registro {folio, estado}`). Error: código HTTP + código de error (`409 SIN_CUPO`) |
| Login | Solo en GC-1. Los demás lo dan por hecho (la leyenda indica 401/403) |
| Secciones | `== N. Nombre · MÉTODO /api/v1/ruta ==`, una por operación o grupo de operaciones |

Cada método del contrato de un GC aparece al menos una vez en su diagrama de secuencia.

## Convenciones (diagramas y contratos)

- Prefijo de rutas: `/api/v1`.
- JSON en `camelCase`; códigos de error y enumeraciones en `MAYUSCULAS_CON_GUION_BAJO`.
- Alumnos se identifican en la ruta con `{boleta}` (es el `username` en Cognito).
- Autenticación con Amazon Cognito según GC-1 (`signIn()` + `GET /api/v1/auth/me`);
  header `Authorization: Bearer <Access Token>`.
- Autorización por operación (método + ruta) con `cognito:groups`. Un alumno solo accede a su boleta (si no, 404).
- Métodos: `GET` consultar, `POST` crear, `PUT` asignar/reemplazar, `PATCH` transacción especial
  (cambio de estado, cupo), `DELETE` eliminar.
- Todo error regresa `{codigo, mensaje, campos[{campo, mensaje}]}` con 400, 401, 403, 404 o 409.
- Si cambias un contrato, actualiza también el diagrama de secuencia (y viceversa).

## Regenerar imágenes

Desde `docs/`, con `plantuml.jar`:

```
java -jar plantuml.jar -charset UTF-8 -tpng GC-*/GC-*_DiagramaSecuencia.puml
```

Para el PDF, exporta a SVG (`-tsvg`) e imprímelo a PDF, o usa la extensión PlantUML de VS Code.
