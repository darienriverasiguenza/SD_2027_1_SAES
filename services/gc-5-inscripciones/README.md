# GC-5 · Inscripciones y reinscripciones

| | |
|---|---|
| Líder | TODO |
| Lenguaje / Runtime | Python 3.12 / `python3.12` (igual que GC-2) |
| Contrato | [`docs/contratos/GC-5_Inscripciones.json`](../../docs/contratos/GC-5_Inscripciones.json) (v2.0.0) |
| Esquema de BD | `gc5` ([`database/050_gc5_esquema.sql`](../../database/050_gc5_esquema.sql)) |
| Funciones en el template | 11, una por endpoint: `Gc5…Function` (sección `# --- GC-5 ...` de `infrastructure/template.yaml`) |

## Endpoints → Lambda → archivo

| Operación | Ruta (`/api/v1`) | Roles | Función del template | Handler |
|---|---|---|---|---|
| Consultar elegibilidad | `GET /inscripciones/elegibilidad?boleta&tipoProceso` | Alumno, Admin | `Gc5ConsultarElegibilidadFunction` | `src/handlers/consultar_elegibilidad.py` |
| Validar selección | `POST /inscripciones/validacion` | Alumno, Admin | `Gc5ValidarSeleccionFunction` | `src/handlers/validar_seleccion.py` |
| Realizar inscripción | `POST /inscripciones` | Alumno, Admin | `Gc5RealizarInscripcionFunction` | `src/handlers/realizar_inscripcion.py` |
| Consultar inscripciones | `GET /inscripciones?boleta\|idGrupo&periodo` | Alumno, Docente, Admin, GC-6 | `Gc5ConsultarInscripcionesFunction` | `src/handlers/consultar_inscripciones.py` |
| Consultar inscripción | `GET /inscripciones/{id}` | Alumno, Admin | `Gc5ConsultarInscripcionFunction` | `src/handlers/consultar_inscripcion.py` |
| Realizar reinscripción | `POST /reinscripciones` | Alumno, Admin | `Gc5RealizarReinscripcionFunction` | `src/handlers/realizar_reinscripcion.py` |
| Descargar comprobante | `GET /reinscripciones/{id}/comprobante?boleta` | Alumno, Admin | `Gc5DescargarComprobanteFunction` | `src/handlers/descargar_comprobante.py` |
| Registrar movimiento | `POST /movimientos-academicos` | Alumno, Admin | `Gc5RegistrarMovimientoFunction` | `src/handlers/registrar_movimiento.py` |
| Consultar bitácora | `GET /movimientos-academicos?boleta&tipo&estado` | Admin | `Gc5ConsultarMovimientosFunction` | `src/handlers/consultar_movimientos.py` |
| Consultar movimiento | `GET /movimientos-academicos/{id}` | Alumno, Admin | `Gc5ConsultarMovimientoFunction` | `src/handlers/consultar_movimiento.py` |
| Aprobar/rechazar baja | `PATCH /movimientos-academicos/{id}/estado` | Admin | `Gc5ResolverMovimientoFunction` | `src/handlers/resolver_movimiento.py` |

## Cómo está organizado el código

```
services/gc-5-inscripciones/
├── src/                      ← esto es lo que se sube a AWS (CodeUri del template)
│   ├── requirements.txt      ← dependencias de la Lambda (pymysql, segno)
│   ├── certs/                ← CA de RDS (rds-global-bundle.pem, el mismo de GC-2) para verificar SSL
│   ├── handlers/             ← UNA Lambda por archivo: lee la petición y llama a gc5/
│   └── gc5/                  ← código compartido por todas las Lambdas
│       ├── http.py           ← leer el event, armar respuestas, decorador @manejador
│       ├── seguridad.py      ← roles (cognito:groups) y "un alumno solo ve su boleta"
│       ├── entrada.py        ← validación de datos → 400 DATOS_INVALIDOS
│       ├── servicios.py      ← lógica de negocio (lo del diagrama de secuencia)
│       ├── reglas.py         ← cupo, traslape, prerrequisitos y créditos (funciones puras)
│       ├── dependencias.py   ← llamadas a GC-2/4/7/10 (HTTP real o simuladas)
│       ├── repositorio_mysql.py   ← SQL contra MariaDB (esquema gc5)
│       ├── repositorio_memoria.py ← lo mismo pero en memoria (pruebas y servidor local)
│       ├── contexto.py       ← decide qué repositorio/dependencias usar
│       └── pdf.py            ← comprobante PDF con QR
├── events/                   ← un evento de ejemplo por endpoint (como los manda API Gateway)
├── tests/                    ← pruebas con pytest (no necesitan AWS ni BD)
├── servidor_local.py         ← simula API Gateway en tu máquina, sin Docker
└── requirements-dev.txt      ← pytest + lo de src/
```

Todas las Lambdas comparten `src/`; en el template solo cambia el `Handler`
(`handlers.<archivo>.handler`). Así cada endpoint escala, se monitorea y tiene logs por separado
(`/aws/lambda/saes-dev-Gc5RealizarInscripcion…`), sin duplicar código.

## 1. Configurar tu entorno (una vez)

**Todos los integrantes**

1. **Git** y una copia del repo (`git clone …`).
2. **Python 3.12** (la misma versión que el runtime de la Lambda). Si ya tienes otra versión,
   puedes tener varias: en Windows `winget install Python.Python.3.12` (o el instalador de python.org) y después usas `py -3.12`.
3. **Entorno virtual** con las dependencias, desde esta carpeta:
   ```powershell
   cd services/gc-5-inscripciones
   py -3.12 -m venv .venv
   .venv\Scripts\Activate.ps1          # en macOS/Linux: source .venv/bin/activate
   pip install -r requirements-dev.txt
   ```
   (`.venv` no se sube; agrégalo a `.gitignore` si no está.)
4. **AWS SAM CLI** ([instalador](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html)) para `sam build` y `sam validate`.
5. **Cliente de MariaDB** (DBeaver o HeidiSQL) para ver el esquema `gc5`; activa *Use SSL*.

**Opcional:** Docker, solo si quieres `sam local start-api` o `sam build --use-container`.
**Solo el líder:** AWS CLI v2 + `aws configure sso` (perfil `saes`, región `us-east-2`).

## 2. Trabajar día a día

```powershell
py -3.12 -m pytest -q             # 70 pruebas, ~1 s, sin AWS ni BD
python servidor_local.py           # API en http://127.0.0.1:3005/api/v1 con datos simulados
```

Con el servidor local, el "token" se simula con encabezados:
```powershell
curl.exe -H "X-Usuario: 2027630001" -H "X-Roles: Alumno" "http://127.0.0.1:3005/api/v1/inscripciones/elegibilidad?boleta=2027630001&tipoProceso=INSCRIPCION"
```

Datos simulados (`gc5/dependencias.py`): alumnos `2027630001` (regular), `2027630002` (irregular, aprobó C101),
`2027630003` (baja temporal); grupos 1–6 del periodo `2027-1` (el 3 se traslapa con el 1, el 4 no tiene cupo,
el 5 pide C101 aprobada). Las dos primeras boletas tienen cita de reinscripción.

Antes del PR, compila igual que GitHub Actions:
```powershell
cd ../../infrastructure
sam validate --lint --region us-east-2
sam build Gc5RealizarInscripcionFunction     # o sin nombre para todas
```

## 3. Agregar un endpoint nuevo (receta)

1. Crea `src/handlers/mi_endpoint.py` con `@manejador(ROLES…)` y una función `handler(event, usuario)`.
2. Pon la lógica en `gc5/servicios.py` (y SQL en **los dos** repositorios: memoria y MySQL).
3. Agrega `events/mi_endpoint.json` y una prueba en `tests/`.
4. Copia un bloque `Gc5…Function` en el template: cambia nombre, `Handler`, `Path` y `Method`.
   **Rutas con `{id}` van entre comillas** (`Path: "/api/v1/x/{id}"`): dentro de `{ … }` YAML no acepta llaves sueltas.
5. Si cambia el contrato: primero PR al JSON de `docs/contratos/`, luego el código.

## 4. Pasar a producción con los otros GC

- **Base de datos:** el líder aplica en `gc5`, en orden: `database/050_gc5_esquema.sql`, `051_…` (citas de prueba) y `052_gc5_inscripcion_unica.sql` (impide inscribir dos veces la misma materia).
- **Dependencias reales:** cuando GC-2, GC-4, GC-7 y GC-10 estén desplegados (y resuelto el punto de
  *Llamadas entre GC* de abajo), en el template cambia `GC5_DEPENDENCIAS: simulado` → `http`. **No se agrega
  ninguna URL al template:** la URL de los otros GC se toma de la petición (`https://<requestContext.domainName>`),
  igual que GC-6. Poner `${SaesApi}` en las variables de una Lambda crea una dependencia circular en
  CloudFormation (la API depende de las Lambdas) y el despliegue falla. `SAES_API_URL` queda solo como
  override para pruebas locales.
  Revisa los supuestos sobre GC-7 y GC-10 al inicio de `gc5/dependencias.py`: todavía no tienen contrato.
- **Si otro GC falla:** no responde, responde 5xx o rechaza la llamada (401/403) → GC-5 responde
  `503 DEPENDENCIA_NO_DISPONIBLE` (como GC-6) y deja en CloudWatch la ruta y el status del otro GC. Si ya se
  habían apartado cupos en GC-4, se devuelven.

## Pendientes / shortcuts conocidos

- **Llamadas entre GC (decisión pendiente entre equipos, no se resuelve solo en GC-5).** GC-5 reenvía el
  token del usuario (Alumno o Administrador) a GC-2 y GC-4. Eso funciona para `GET /alumnos/{boleta}`, pero el
  contrato de GC-4 solo permite el rol `Servicio GC-5` en `PATCH /grupos/{id}/cupo`, así que con el token del
  usuario GC-4 responderá 403 (GC-5 lo convierte en 503 claro, no en 500). Además GC-2 dejó en su `app.py`
  que "el equipo acordó que no hay comunicación entre GC". Por eso el template sigue en
  `GC5_DEPENDENCIAS: simulado`. Opciones:
  1. **App Client M2M en GC-1** (*client credentials*, ya previsto como shortcut en el template): GC-5 pide un
     token de servicio y GC-4 lo acepta como `Servicio GC-5`. Es lo que dicen los contratos, pero Cognito
     cobra M2M fuera del Free plan.
  2. **Que GC-4 acepte `Alumno` y `Administrador` en `PATCH /grupos/{id}/cupo`** (cambio al contrato de GC-4,
     lo aprueba GC-4). Sin costo, pero cualquier alumno con token podría mover cupos llamando directo a GC-4.
  Hay que decidirlo con GC-1, GC-2 y GC-4; GC-5 ya está listo para cualquiera de las dos.
- **SSL de la BD:** verifica hostname y certificado con `src/certs/rds-global-bundle.pem` (el de GC-2).
  `DB_SSL_CA` sirve solo para usar otro archivo.
- **Bajas TEMPORAL/DEFINITIVA:** no avisan a GC-2 (`PATCH /alumnos/{boleta}/situacion`); el diagrama no lo pide.
- **`repositorio_mysql.py`** no tiene pruebas automáticas (necesita MariaDB); pruébalo contra `saes-db` antes del primer merge.
