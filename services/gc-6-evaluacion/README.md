# GC-6 · Evaluación y calificaciones

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | Node.js 22 · `nodejs22.x` |
| Contrato | [`docs/contratos/GC-6_EvaluacionCalificaciones.json`](../../docs/contratos/GC-6_EvaluacionCalificaciones.json) |
| Esquema de BD | `gc6` ([`database/001_gc6_evaluacion.sql`](../../database/001_gc6_evaluacion.sql)) |
| Funciones en el template | `Gc6EvaluacionesFunction` · `Gc6CalificacionesFunction` · `Gc6ResultadosFunction` (sección `# --- GC-6 ...` de `infrastructure/template.yaml`) |

GC-6 se despliega como **tres Lambdas**, una por clase de servicio del diagrama de clases (el `tag` de
cada operación en el contrato). Las tres usan el código de esta carpeta y el esquema `gc6`; cada una
solo atiende sus rutas (si le llega otra responde `404`).

| Lambda | Clase | Operaciones |
|---|---|---|
| `Gc6EvaluacionesFunction` | `EvaluacionesService` | `POST /evaluaciones` · `GET /evaluaciones` · `PATCH /evaluaciones/{idEvaluacion}/acta` |
| `Gc6CalificacionesFunction` | `CalificacionesService` | `GET` y `PUT /evaluaciones/{idEvaluacion}/calificaciones[/{boleta}]` · `POST`, `GET` y `PATCH /solicitudes-correccion` |
| `Gc6ResultadosFunction` | `ResultadosService` | `POST /consolidaciones` · `PATCH /consolidaciones/{id}/publicacion` · `GET /alumnos/{boleta}/calificaciones` |

> El README principal pide una Lambda por GC; GC-6 usa tres por sugerencia del profesor.
> Medido en local, dividir no cambia el tiempo de respuesta con la Lambda encendida; cada Lambda
> compila solo los validadores de sus rutas.

## Qué hay aquí

```
src/handlers/             entrada de cada Lambda (Handler: src/handlers/<evaluaciones|calificaciones|resultados>.handler)
src/lib/http.js           busca la operación en el contrato por routeKey (otra Lambda → 404), revisa el rol
                          (cognito:groups vs x-roles → 403) y valida ruta, query y cuerpo (→ 400)
src/lib/contrato.js       carga contrato/GC-6_EvaluacionCalificaciones.json (copia del de docs/contratos);
                          compila cada validador la primera vez que se usa
src/servicios/            reglas del diagrama de secuencia de GC-6, una clase por archivo
src/repositorio/          consultas a MariaDB (esquema gc6)
src/clientes/gc5.js       GET /inscripciones?idGrupo de GC-5 (inscritos del grupo)
events/                   un ejemplo de petición por ruta del contrato
test/                     pruebas (node --test)
local/                    servidor para probar en tu máquina con MariaDB
```

- **El contrato manda.** Rutas, tipos, campos obligatorios y roles salen del JSON. Si el contrato cambia
  (primero PR a `docs/contratos/`), se copia a `contrato/`; una prueba falla si las dos copias difieren.
- **Errores:** siempre `{codigo, mensaje, campos}`. `503 DEPENDENCIA_NO_DISPONIBLE` si GC-5 no responde.
- **GC-5:** se le reenvía el token del docente o administrador que llamó (el contrato de GC-5 permite esos
  roles en esa operación), así no hace falta el App Client M2M de Cognito, que cobra fuera del Free plan.
- **Promedio:** ponderado, `Σ(calificación·ponderación) / Σ ponderaciones del grupo`; aprueba con 6 o más.

## Instalar y probar

```bash
cd services/gc-6-evaluacion
npm install
npm test                     # contrato, roles, validación, flujo completo, ejemplos de events/
                             # y que cada Lambda del template tenga las rutas de su clase

cd ../../infrastructure
sam build Gc6EvaluacionesFunction     # o Gc6CalificacionesFunction / Gc6ResultadosFunction
```

### En tu máquina con MariaDB (opcional, con Docker)

```bash
docker run -d --name saes-mariadb -e MARIADB_ROOT_PASSWORD=local -e MARIADB_DATABASE=gc6 -p 3306:3306 mariadb:11.8
docker exec -i saes-mariadb mariadb -uroot -plocal < database/001_gc6_evaluacion.sql
cd services/gc-6-evaluacion && npm run local   # http://localhost:3006/api/v1 ; GC-5 simulado con local/inscritos.json
```

El servidor local toma la identidad de encabezados (**solo desarrollo**):

```bash
curl -X POST localhost:3006/api/v1/evaluaciones \
  -H "x-usuario: D0001" -H "x-grupos: Docente" -H "content-type: application/json" \
  -d '{"idGrupo":10,"claveMateria":"C101","periodo":"2027-1","nombre":"Parcial 1","ponderacion":60}'
```

## En AWS

- Variables (del template): `DB_PARAM_PREFIX=/saes/db` (global) y `DB_NAME=gc6`.
- GC-5 se consulta por la misma API por la que llegó la petición (`requestContext.domainName`), con el
  token del usuario. No se pone `${SaesApi}` en las variables de la Lambda: la API depende de las Lambdas
  y CloudFormation rechaza el despliegue por dependencia circular (hay una prueba que lo revisa).
- Logs en CloudWatch: un grupo por Lambda (`/aws/lambda/saes-dev-Gc6EvaluacionesFunction-…`, etc.).
- Host, usuario y contraseña se leen de Parameter Store (`/saes/db/host`, `/saes/db/user`, `/saes/db/password`).
- Antes del primer despliegue hay que crear las tablas: `mariadb -h <host> -u saes_app -p --ssl gc6 < database/001_gc6_evaluacion.sql`.
