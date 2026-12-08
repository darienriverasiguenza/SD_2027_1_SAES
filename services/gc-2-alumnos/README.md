# GC-2 · Gestión de alumnos

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | TODO (ej. `python3.12`, `nodejs22.x`, `java21`, `dotnet8`) |
| Contrato | [`docs/contratos/GC-2_GestionAlumnos.json`](../../docs/contratos/GC-2_GestionAlumnos.json) |
| Esquema de BD | `gc2` |
| Función en el template | `Gc2AlumnosFunction` (sección `# --- GC-2 ...` de `infrastructure/template.yaml`) |

## Qué va aquí
- El código de la Lambda de este GC (handler + dependencias de tu lenguaje).
- `events/`: ejemplos de peticiones en JSON (uno por ruta del contrato) para tus pruebas unitarias.
- Tus pruebas, con la herramienta de tu lenguaje.

## Cómo arrancar
1. Llena la tabla de arriba y la del README principal.
2. Agrega `Gc2AlumnosFunction` en tu sección del template, con las rutas de tu contrato (ver README principal → *Agregar tu Lambda*).
3. `cd infrastructure && sam build Gc2AlumnosFunction` y corre tus pruebas.

> TODO: comandos para instalar dependencias y correr pruebas en tu lenguaje.
