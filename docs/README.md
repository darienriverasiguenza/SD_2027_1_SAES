# Documentación SAES

## Contratos de la API REST (`contratos/`)

Un archivo **OpenAPI 3.0 en JSON** por grupo de capacidades. Cada archivo es independiente
(incluye seguridad, error estándar y esquemas comunes), así que se puede abrir directo en
[Swagger Editor](https://editor.swagger.io), importar en Postman o usar para generar código.

| Archivo | Recursos |
|---|---|
| `GC-1_IdentidadAcceso.json` | `/auth/me` (login, refresh, reset y logout son de Cognito) |
| `GC-2_GestionAlumnos.json` | `/alumnos`, `/alumnos/{boleta}`, `/expediente`, `/situacion` |
| `GC-3_GestionDocentes.json` | `/docentes`, `/carga-academica`, `/asignaciones` |
| `GC-4_OfertaAcademica.json` | `/materias`, `/grupos`, `/grupos/{id}/cupo`, `/horarios`, `/oferta-academica` |
| `GC-5_Inscripciones.json` | `/inscripciones`, `/reinscripciones`, `/movimientos-academicos` |
| `GC-6_EvaluacionCalificaciones.json` | `/evaluaciones`, `/solicitudes-correccion`, `/consolidaciones`, `/alumnos/{boleta}/calificaciones` |

Cada operación indica en `x-roles` qué grupos de Cognito pueden llamarla
(`Servicio GC-N` = llamada entre servicios con token M2M).

## Diagramas de secuencia (`GC-N/`)

| Archivo | Contenido |
|---|---|
| `GC-N_DiagramaSecuencia.puml` | Fuente (PlantUML). Es el único que se edita. |
| `GC-N_DiagramaSecuencia.png` | Imagen generada. |
| `GC-N_DiagramaSecuencia.pdf` | PDF generado. |

Todos los `.puml` empiezan con `!include ../estilo-secuencia.iuml`; no agregues `skinparam` propios.
Título: `GC-N: Nombre del módulo`.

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
