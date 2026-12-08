# GC-2 · Gestión de alumnos

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | Python 3.12 (`python3.12`) |
| Contrato | [`docs/contratos/GC-2_GestionAlumnos.json`](../../docs/contratos/GC-2_GestionAlumnos.json) |
| Esquema de BD | `gc2` |
| Función en el template | `Gc2AlumnosFunction` (sección `# --- GC-2 ...` de `infrastructure/template.yaml`) |

## Estado de las operaciones

| Operación | Ruta | Roles | Estado |
|---|---|---|---|
| `registrarAlumno` | `POST /api/v1/alumnos` | Administrador | ✅ Lista (también crea el usuario en Cognito) |
| `actualizarSituacion` | `PATCH /api/v1/alumnos/{boleta}/situacion` | Administrador | ✅ Lista (`BAJA_DEFINITIVA` desactiva el usuario en Cognito) |
| `consultarAlumnos` | `GET /api/v1/alumnos?criterio=` | Administrador | ✅ Lista (boleta o CURP exactas, o nombre parcial; máx. 50) |
| `consultarAlumno` | `GET /api/v1/alumnos/{boleta}` | Administrador, Alumno (solo la suya) | ✅ Lista (falta `Servicio GC-5`: no existe aún el token M2M) |
| `actualizarAlumno` | `PUT /api/v1/alumnos/{boleta}` | Administrador, Alumno (solo la suya) | ✅ Lista (solo cambia lo enviado; correo y nombre también en Cognito) |
| `consultarExpediente` | `GET /api/v1/alumnos/{boleta}/expediente` | Administrador | ⏳ Responde `501` |

Todas las rutas ya revisan el rol (`403 SIN_PERMISO` si el grupo de Cognito no está en el `x-roles` del contrato).

## Archivos

| Archivo | Qué hace |
|---|---|
| `app.py` | Handler: busca la operación por método + ruta, revisa el rol y responde el JSON del contrato |
| `seguridad.py` | Lee `username` y `cognito:groups` del token (API Gateway ya validó el token) |
| `validaciones.py` | Valida los cuerpos JSON (CURP, correo, fechas, situación, motivo) |
| `errores.py` | Errores con el formato `{codigo, mensaje, campos[]}` |
| `alumnos.py` | Alta de alumno |
| `situacion.py` | Cambio de situación / baja |
| `repositorio.py` | Consultas SQL del esquema `gc2` |
| `db.py` | Conexión a MariaDB con SSL (datos en Parameter Store `/saes/db/*`) |
| `cognito_usuarios.py` | Crear, desactivar y borrar usuarios de alumnos en Cognito |
| `certs/rds-global-bundle.pem` | Certificados públicos de AWS RDS para verificar la conexión SSL |
| `sql/001_crear_tablas.sql` | Tablas del esquema `gc2` |
| `events/` | Peticiones de ejemplo (administrador, alumno, docente, sin rol) |
| `tests/` | Pruebas con BD y Cognito simulados |

## Reglas de negocio

- **Boleta:** año + `35` + consecutivo de 4 dígitos (ej. `2027350001`). Se genera al registrar.
- **Alta:** CURP y correo únicos. Se guarda el alumno en `REGULAR`, el primer registro del historial y se crea su usuario en Cognito (username = boleta, grupo `Alumno`); Cognito le manda la contraseña temporal por correo. Si algo falla, no queda nada a medias.
- **Actualizar:** el Alumno solo cambia `correo`, `telefono` y `domicilio` de su boleta y recibe solo sus datos de contacto; el Administrador cambia datos personales, teléfono, domicilio y documentos, y recibe la ficha completa. Un campo no permitido para el rol, un correo o CURP de otro alumno, o un documento de otro alumno responden `400 DATOS_INVALIDOS`. `expediente.documentos` es la lista completa: reemplaza la anterior.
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
| Docente, Alumno o sin token dan de alta / de baja | `403 SIN_PERMISO` |
| Administrador con datos inválidos | `400 DATOS_INVALIDOS` |
| Administrador en una operación pendiente | `501 NO_IMPLEMENTADO` |
| Administrador con datos válidos | `500 ERROR_INTERNO` (necesita la BD encendida y credenciales de AWS) |

También se puede invocar la función con los eventos de `events/`:
`sam local invoke Gc2AlumnosFunction -e ../services/gc-2-alumnos/events/registrar-docente.json` → `403`.

## Base de datos

Aplicar una sola vez `sql/001_crear_tablas.sql` en el esquema `gc2` (usuario `saes_app`, con SSL). La BD debe estar encendida.
