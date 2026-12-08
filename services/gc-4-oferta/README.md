# GC-4 · Oferta académica

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | TODO (ej. `python3.12`, `nodejs22.x`, `java21`, `dotnet8`) |
| Contrato | [`docs/contratos/GC-4_OfertaAcademica.json`](../../docs/contratos/GC-4_OfertaAcademica.json) |
| Esquema de BD | `gc4` |
| Función en el template | `Gc4OfertaFunction` (sección `# --- GC-4 ...` de `infrastructure/template.yaml`) |

## Qué va aquí
- El código de la Lambda de este GC (handler + dependencias de tu lenguaje).
- `events/`: ejemplos de peticiones en JSON (uno por ruta del contrato) para tus pruebas unitarias.
- Tus pruebas, con la herramienta de tu lenguaje.

## Cómo arrancar
1. Llena la tabla de arriba y la del README principal.
2. Agrega `Gc4OfertaFunction` en tu sección del template, con las rutas de tu contrato (ver README principal → *Agregar tu Lambda*).
3. `cd infrastructure && sam build Gc4OfertaFunction` y corre tus pruebas.

> TODO: comandos para instalar dependencias y correr pruebas en tu lenguaje.
