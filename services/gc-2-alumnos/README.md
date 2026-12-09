# GC-2 · Gestión de alumnos

| | |
|---|---|
| Líder | Paola Becerra |
| Equipo | Alejandro Luna · Alejandro Ramos · Karina · Itzel Arroyo · Paola Becerra |
| Lenguaje / Runtime | Python 3.12 (`python3.12`) |
| Contrato | [`docs/contratos/GC-2_GestionAlumnos.json`](../../docs/contratos/GC-2_GestionAlumnos.json) |
| Esquema de BD | `gc2` |
| Lambdas en el template | Una por endpoint (sección `# --- GC-2 ...` de `infrastructure/template.yaml`) |

## Lambdas (una por endpoint)

Todas comparten esta carpeta; cada una usa su propio handler de `app.py` y **solo los permisos que necesita**.

| Lambda | Endpoint | Roles | Archivo | Permisos extra | Responsable | Estado |
|---|---|---|---|---|---|---|
| `Gc2RegistrarAlumnoFunction` | `POST /api/v1/alumnos` | Administrador | `registrar.py` | Cognito: crear usuario, agregar a grupo, borrar | Alejandro Luna | ✅ |
| `Gc2ConsultarAlumnosFunction` | `GET /api/v1/alumnos?criterio=` | Administrador | `buscar.py` | — | Alejandro Ramos | ✅ |
| `Gc2ConsultarAlumnoFunction` | `GET /api/v1/alumnos/{boleta}` | Administrador, Alumno (solo la suya) | `consultar.py` | — | Paola Becerra | ✅ |
| `Gc2ActualizarAlumnoFunction` | `PUT /api/v1/alumnos/{boleta}` | Administrador, Alumno (solo la suya) | `actualizar.py` | Cognito: actualizar correo y nombre | Karina | ✅ |
| `Gc2ConsultarExpedienteFunction` | `GET /api/v1/alumnos/{boleta}/expediente` | Administrador | `expediente.py` | — | Itzel Arroyo | ✅ |
| `Gc2ActualizarSituacionFunction` | `PATCH /api/v1/alumnos/{boleta}/situacion` | Administrador | `situacion.py` | Cognito: desactivar / reactivar usuario | Itzel Arroyo | ✅ |

Todas leen los datos de conexión de Parameter Store (`/saes/db/*`). Si el grupo de Cognito del usuario no está
en el `x-roles` del contrato, responden `403 SIN_PERMISO`.

## Archivos

| Archivo | Qué hace | Responsable |
|---|---|---|
| `app.py` | Un handler por Lambda: revisa el rol, ejecuta la operación y responde el JSON del contrato | Paola Becerra |
| `seguridad.py` | Lee `username` y `cognito:groups` del token (API Gateway ya validó el token) | Paola Becerra |
| `errores.py` | Errores con el formato `{codigo, mensaje, campos[]}` | Paola Becerra |
| `formato.py` | Convierte filas de la BD al JSON del contrato (lo usan varios endpoints) | Alejandro Ramos |
| `validaciones.py` | Valida los cuerpos JSON (CURP, correo, fechas, domicilio, documentos, situación) | Karina |
| `registrar.py` · `buscar.py` · `consultar.py` · `actualizar.py` · `expediente.py` · `situacion.py` | Un archivo por endpoint (ver tabla de Lambdas) | Cada responsable |
| `repositorio.py` | Consultas SQL del esquema `gc2` | Alejandro Luna |
| `db.py` | Conexión a MariaDB con SSL | Alejandro Luna |
| `cognito_usuarios.py` | Crear, actualizar, desactivar y borrar usuarios de alumnos en Cognito | Alejandro Luna |
| `certs/rds-global-bundle.pem` | Certificados públicos de AWS RDS para verificar la conexión SSL | — |
| `database/001_gc2_alumnos.sql` (en la raíz del repo) | Tablas del esquema `gc2` | Alejandro Luna |
| `events/` | Peticiones de ejemplo (administrador, alumno, docente, sin rol) | — |
| `tests/test_gc2.py` | Pruebas con BD y Cognito simulados (cada quien cuida las de su endpoint) | Todos |

## Reglas de negocio

- **Boleta:** año + `35` + consecutivo de 4 dígitos (ej. `2027350001`). Se genera al registrar.
- **Alta:** CURP y correo únicos (`409`). Se guarda el alumno en `REGULAR`, el primer registro del historial y se crea su usuario en Cognito (username = boleta, grupo `Alumno`); Cognito le manda la contraseña temporal por correo. Si algo falla, no queda nada a medias.
- **Buscar:** boleta o CURP exactas, o nombre parcial (sin importar mayúsculas ni acentos); máximo 50 resultados.
- **Consultar:** un Alumno solo ve su propia boleta; otra boleta responde `404` (no revela si existe).
- **Actualizar:** el Alumno solo cambia `correo`, `telefono` y `domicilio` de su boleta y recibe solo sus datos de contacto; el Administrador cambia datos personales, teléfono, domicilio y documentos, y recibe la ficha completa. Un campo no permitido para el rol, un correo o CURP de otro alumno, o un documento de otro alumno responden `400 DATOS_INVALIDOS`. `expediente.documentos` es la lista completa: reemplaza la anterior.
- **Expediente:** documentos entregados, faltantes (de los 5 tipos) y `expedienteCompleto`. `calificaciones` va vacía: no hay comunicación entre GC.
- **Baja:** `BAJA_DEFINITIVA` desactiva el usuario en Cognito; `BAJA_TEMPORAL` no. Desde `BAJA_DEFINITIVA` no hay más cambios. Cambiar a la misma situación responde `400 CAMBIO_NO_PERMITIDO`.

## Comandos

Desde `services/gc-2-alumnos/`:
```bash
python -m unittest discover -s tests -v       # pruebas (no necesitan AWS ni Docker)
```

Desde `infrastructure/` (requiere Docker encendido), como dice el flujo de trabajo:
```bash
sam build --use-container
sam local start-api                       # http://127.0.0.1:3000/api/v1/alumnos
```

**Probar roles con `sam local start-api`:** en local no existe el authorizer de Cognito, así que la Lambda
lee `username` y `cognito:groups` del token del header `Authorization` **sin verificarlo**. Esto solo pasa
cuando SAM pone `AWS_SAM_LOCAL=true` (en tu computadora); en AWS el rol sale siempre del authorizer.
Un token de prueba es `base64url(header).base64url(payload).firma`, por ejemplo con Python:
```bash
python -c "import base64,json;b=lambda d:base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=');print(b({'alg':'none'})+'.'+b({'username':'admin.prueba','cognito:groups':['Administrador']})+'.x')"
curl -X POST http://127.0.0.1:3000/api/v1/alumnos -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"nombre":""}'
```

| Prueba | Respuesta esperada sin BD |
|---|---|
| Docente en cualquier endpoint; Alumno o sin token en alta, búsqueda, expediente o baja | `403 SIN_PERMISO` |
| Alumno consulta o actualiza otra boleta | `404 ALUMNO_NO_ENCONTRADO` |
| Datos inválidos o campo no permitido para el rol | `400 DATOS_INVALIDOS` |
| Administrador con datos válidos | `500 ERROR_INTERNO` (necesita la BD encendida y credenciales de AWS) |

También se puede invocar una Lambda con los eventos de `events/`:
`sam local invoke Gc2RegistrarAlumnoFunction -e ../services/gc-2-alumnos/events/registrar-docente.json` → `403`.

## Base de datos

Aplicar una sola vez `database/001_gc2_alumnos.sql` (en la raíz del repo) en el esquema `gc2` (usuario `saes_app`, con SSL). La BD debe estar encendida.

## Cómo colaborar

1. Rama propia desde la rama de GC-2 actualizada: `git checkout -b gc-2/<tarea>` (ej. `gc-2/expediente-pruebas`).
2. Cambia **solo tu archivo** (y tus pruebas). Si necesitas tocar un archivo compartido (`app.py`, `validaciones.py`, `repositorio.py`, el template), avísale a su responsable.
3. Antes de subir: `py -3.12 -m unittest discover -s tests -v` y `sam build --use-container` deben pasar.
4. Sube tu rama y pide revisión a otra persona del equipo; Darien hace el PR hacia `main`.

## Qué le toca al equipo y cómo probarlo

El código ya está hecho. A cada integrante le toca:

1. **Instalar y descargar:** Git, Python 3.12 y VS Code; clonar el repo y cambiarse a `gc-2/lambda-base`.
2. **Correr las pruebas automáticas:** `py -3.12 -m unittest discover -s tests -v` → debe decir `Ran 65 tests` y `OK`.
3. **Revisar su archivo contra el contrato** (`docs/contratos/GC-2_GestionAlumnos.json`): mismos campos, mismos códigos de respuesta y mismos roles. Avisar a Paola el resultado.
4. **Crear los eventos que faltan** de su endpoint en `events/` y subirlos en su propia rama.

**Cómo se prueba:**

| Forma | Necesita | Qué se puede probar | ¿Obligatorio? |
|---|---|---|---|
| Pruebas automáticas (`unittest`) | Solo Python | Los 6 endpoints con BD y Cognito simulados | ✅ Sí |
| API local (`sam local start-api` + `tests/token_prueba.py` + `curl.exe`) | Docker y SAM | Permisos (403/404) y validaciones (400). Con datos correctos responde 500 porque no hay BD local | Opcional |
| BD y Cognito reales en AWS | Merge a `main` y `saes-db` encendida | Todo el flujo real | Lo coordina Paola después del merge |

Instrucciones paso a paso, desde cero: [GUIA_EQUIPO.md](GUIA_EQUIPO.md).
