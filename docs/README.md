# Diagramas de secuencia

Cada grupo de capacidades tiene una carpeta `GC-N/` con tres archivos:

| Archivo | Contenido |
|---|---|
| `GC-N_DiagramaSecuencia.puml` | Fuente (PlantUML). Es el único que se edita. |
| `GC-N_DiagramaSecuencia.png` | Imagen generada. |
| `GC-N_DiagramaSecuencia.pdf` | PDF generado. |

## Convenciones

- Todos los `.puml` empiezan con `!include ../estilo-secuencia.iuml`; no agregues `skinparam` propios.
- Título: `GC-N: Nombre del módulo`.
- Rutas con prefijo `/api/v1`. Los alumnos se identifican en la ruta con `{boleta}`.
- Autenticación siempre con Amazon Cognito según GC-1 (`signIn()` + `GET /api/v1/auth/me`).
- Autorización por operación (método + ruta) con `cognito:groups`.
- Todo error regresa `{codigo, mensaje, campos}`.

## Regenerar imágenes

Desde `docs/`, con `plantuml.jar`:

```
java -jar plantuml.jar -charset UTF-8 -tpng GC-*/GC-*_DiagramaSecuencia.puml
```

Para el PDF, exporta a SVG (`-tsvg`) e imprímelo a PDF, o usa la extensión PlantUML de VS Code.
