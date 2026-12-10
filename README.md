# SD_2027_1_SAES
El proyecto se trata de una propuesta de actualización para el sistema de gestión escolar SAES mediante la implementación de una solución en la nube mediante una arquitectura SOA montada en AWS

- Configuración de AWS y estado actual: [docs/aws-setup.md](docs/aws-setup.md)
- Flujo de trabajo para los equipos (PDF): [docs/Flujo_Trabajo_SAES.pdf](docs/Flujo_Trabajo_SAES.pdf)
- Contratos de la API (qué hace cada GC): [docs/contratos/](docs/contratos/)

## Arquitectura en una línea

`Portal web` → **API Gateway** `/api/v1` (valida el token de **Cognito**) → **una Lambda por GC**, cada una en el lenguaje de su equipo → **MariaDB** (un esquema por GC).
Todo se define en `infrastructure/template.yaml` y se despliega solo al hacer merge a `main`.

## Equipos y lenguajes

Cada equipo elige su lenguaje. **Al elegirlo, el líder llena su fila** (runtimes válidos: [lista de AWS](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html)).

| GC | Módulo | Líder (acceso AWS) | Lenguaje / `Runtime` | Carpeta | Recurso en el template |
|---|---|---|---|---|---|
| GC-1 | Identidad y acceso | TODO | Node.js 24 / `nodejs24.x` | `services/gc-1-identidad/` | Una por funcionalidad: `Gc1IniciarSesionFunction` · `Gc1NuevaContrasenaFunction` · `Gc1SolicitarRecuperacionFunction` · `Gc1ConfirmarRecuperacionFunction` · `Gc1ObtenerSesionFunction` · `Gc1ConsultarRolesFunction` |
| GC-2 | Gestión de alumnos | TODO | Python 3.12 / `python3.12` | `services/gc-2-alumnos/` | 6 `Gc2…Function`, una por endpoint (`Gc2RegistrarAlumnoFunction`, `Gc2ConsultarAlumnoFunction`, …) |
| GC-3 | Gestión de docentes | TODO | Java 21 / `java21` | `services/gc-3-docentes/` | `Gc3ConsultarDocentesFunction` · `Gc3ActualizarDocenteFunction` · `Gc3ConsultarCargaAcademicaFunction` · `Gc3AsignarDocenteFunction` · `Gc3ConsultarAsignacionesFunction` · `Gc3ConsultarUnaAsignacionFunction` · `Gc3ActualizarAsignacionFunction` |
| GC-4 | Oferta académica | TODO | Java 17 / `java17` | `services/gc-4-oferta/` | `Gc4GruposCuposFunction` · `Gc4MateriasOfertaFunction` · `Gc4HorariosFunction` (+ SNS/SQS de eventos `Gc4Cambios…`) |
| GC-5 | Inscripciones | TODO | Python 3.12 / `python3.12` | `services/gc-5-inscripciones/` | 11 `Gc5…Function`, una por endpoint (ver [README de GC-5](services/gc-5-inscripciones/README.md)) |
| GC-6 | Evaluación y calificaciones | TODO | Node.js 22 / `nodejs22.x` | `services/gc-6-evaluacion/` | `Gc6EvaluacionesFunction` · `Gc6CalificacionesFunction` · `Gc6ResultadosFunction` |

Los equipos se comunican **solo por HTTP + JSON según los contratos**, así que el lenguaje de cada uno no afecta a los demás.

## Estado actual (2026-12-10)

### Lo que ya funciona

- **Portal:** https://main.d11jxoclpg0078.amplifyapp.com (Amplify Hosting, se publica solo al hacer merge a `main`). Login con Cognito y menú distinto por rol:
  - **Alumno:** inscripción y reinscripción con horario en vivo y validación automática, mis inscripciones, altas/cambios/bajas, calificaciones, mis datos.
  - **Docente:** solo ve **sus** grupos (los asignados en GC-3), mi carga académica, alumnos por grupo, evaluaciones, captura de calificaciones con cierre de acta, solicitudes de corrección.
  - **Administrador:** alumnos, expediente, docentes, asignaciones, materias, grupos, horarios, bitácora de movimientos, consolidación, roles.
- **API:** `https://nplor7qpr0.execute-api.us-east-2.amazonaws.com/api/v1`, 36 Lambdas de los 6 GC desplegadas en el stack `saes-dev` (tabla de arriba). Toda ruta exige token de Cognito (sin token → 401), salvo las 4 de inicio de sesión y recuperación de contraseña de GC-1, y cada Lambda revisa el rol (→ 403).
- **Base de datos:** `saes-db` (MariaDB 11.8 en RDS), un esquema por GC. Los scripts de `database/` están aplicados hasta `091`.
- **Comunicación entre GC** (siempre por la API, nunca leyendo la BD de otro):

  | Quién | A quién | Para qué |
  |---|---|---|
  | GC-3 | GC-4 | Validar grupo, materia y horario al asignar docente; armar la carga académica |
  | GC-5 | GC-4 | Grupos y horarios reales; descontar/devolver lugares (invoca la Lambda de cupos con la identidad de servicio `servicio-gc5`) |
  | GC-6 | GC-5 | Lista de alumnos inscritos en un grupo para capturar calificaciones |
  | GC-2 | Cognito | Crear la cuenta del alumno al registrarlo (usuario = boleta) |

- **CI/CD:** en cada PR, `validate` revisa el template, compila todas las Lambdas (Maven corre las pruebas de Java al compilar) y prueba y compila el portal; al hacer merge a `main`, `deploy` despliega backend y portal (GitHub Actions con rol OIDC, sin llaves guardadas).
- **Datos de prueba** (`database/090_datos_prueba.sql`): materias C101–C201, grupos 1–6 del periodo 2027-1, alumnos `2027630001` (Ana), `2027630002` (Luis), `2027630003` (Marta), docentes Carlos, Laura y Sofía. Usuarios de Cognito: los 3 alumnos, el docente `1000000001` (Carlos) y el administrador `9000000001`.

### Pendiente o desactualizado

- **GC-5 sigue en modo `mixto`:** grupos, horarios y cupos son reales (GC-4), pero alumno, periodo, historial, límite de créditos y prerrequisitos son **simulados** (`gc5/dependencias.py`), porque GC-7 y GC-10 no existen y GC-4 no guarda prerrequisitos.
- **Sin App Client M2M en Cognito:** GC-3, GC-5 y GC-6 reenvían el token del usuario al llamar a otro GC.
- **El docente solo está limitado en el portal:** GC-6 todavía acepta consultas de un docente sobre grupos que no son suyos si llama directo a la API.
- **Solo Carlos (`1000000001`) está ligado** a su registro de GC-3 (`docente.numero_empleado`); Laura y Sofía no tienen usuario.
- **Node.js 22 (GC-6 y el CI) pierde soporte en Lambda el 2027-05-30:** hay que pasar las 3 Lambdas de GC-6 a `nodejs24.x` antes de esa fecha.
- **Contratos sin actualizar** en `docs/contratos/`:
  - GC-3: `GET /docentes/{id}/carga-academica` acepta `id = yo` para el rol Docente (el contrato solo dice Administrador).
  - GC-5: `GET /movimientos-academicos` acepta el rol Alumno (solo sus movimientos).
- **Documentos desactualizados:**
  - `docs/aws-setup.md`, en "Estado actual" (2026-12-08), dice que las Lambdas aún no existen y que la BD está detenida.
  - `services/gc-5-inscripciones/README.md` todavía describe el modo `simulado`.
- **Seguridad pendiente:** CORS abierto (`*`), `saes-db` pública con el puerto 3306 abierto a internet (con SSL obligatorio), y falta la protección de `main` (ver abajo).
- **Operación:**
  - El CI no corre las pruebas de GC-2, GC-5 ni GC-6 (Python y Node).
  - Los scripts SQL se aplican a mano desde CloudShell; el CI no los corre.
  - La primera petición tras un rato sin uso tarda 5–10 s (arranque en frío de las Lambdas).
  - Falta llenar la columna *Líder* de la tabla de equipos.

## Cómo arrancar (cada integrante)

**Requisitos:** Git · [SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) · **el lenguaje de tu equipo** (la misma versión que el `Runtime` de tu Lambda, ej. Python 3.12, Java 21, Node 22) y su herramienta de pruebas · cliente MariaDB (DBeaver/HeidiSQL).
*Opcional:* Docker, solo si quieres simular la API completa con `sam local` (ver abajo).
Solo los **líderes** necesitan además [AWS CLI v2](https://aws.amazon.com/cli/) y su usuario de AWS (`aws configure sso`, perfil `saes`, región `us-east-2`).

```bash
git clone https://github.com/darienriverasiguenza/SD_2027_1_SAES.git
cd SD_2027_1_SAES
cp .env.example .env            # valores de conexión: pídelos a tu líder. .env NUNCA se sube
cd infrastructure
sam build Gc2RegistrarAlumnoFunction   # tu función (ej. GC-2): compila SOLO tu Lambda con tu lenguaje
```

**Probar tu Lambda (sin Docker):** una Lambda es una función que recibe un JSON (`event`) y regresa otro. Guarda ejemplos de peticiones en `services/gc-N-xxx/events/` (ej. `registrar_alumno.json`) y escribe pruebas que llamen a tu función con ellos, con la herramienta de tu lenguaje (`pytest`, `jest`, `JUnit`, `xUnit`…).

**Opcional, con Docker:** simula la API completa en tu máquina:
```bash
sam local start-api             # http://127.0.0.1:3000/api/v1/... (no valida el token de Cognito)
```
Con Docker también puedes compilar sin instalar el lenguaje: `sam build --use-container`. GitHub Actions compila así; tú no necesitas Docker para que se despliegue.

- **Base de datos:** la de AWS (`saes-db`, tu esquema `gcN`; ver docs/aws-setup.md) o MariaDB instalado en tu máquina para pruebas. Los scripts van en `database/` y se aplican en orden numérico.
- **Frontend (SPA):** React + Vite + librería Amplify en [`frontend/`](frontend/README.md) (todas las pantallas por rol; se publica en Amplify Hosting, Output `PortalUrl`). Usa los *Outputs* del despliegue: `ApiUrl`, `UserPoolId` y `UserPoolClientId`.

## Agregar tu Lambda (una por equipo)

1. Crea la carpeta de tu GC (tabla de arriba) con tu código.
2. En `infrastructure/template.yaml`, debajo de **tu** comentario `# --- GC-N ...`, agrega tu función con **las rutas de tu contrato**:
   ```yaml
   Gc2AlumnosFunction:
     Type: AWS::Serverless::Function
     Properties:
       Runtime: python3.12                     # el lenguaje de tu equipo
       CodeUri: ../services/gc-2-alumnos/
       Handler: app.handler
       Policies:
         - SSMParameterReadPolicy: { ParameterName: saes/db/* }   # leer datos de la BD
       Events:
         RegistrarAlumno: { Type: HttpApi, Properties: { ApiId: !Ref SaesApi, Path: /api/v1/alumnos, Method: POST } }
         ConsultarAlumno: { Type: HttpApi, Properties: { ApiId: !Ref SaesApi, Path: /api/v1/alumnos/{boleta}, Method: GET } }
   ```
3. **Seguridad:** API Gateway ya rechaza peticiones sin token válido de Cognito. Tu Lambda revisa el rol con el claim `cognito:groups` contra el `x-roles` de tu contrato y responde `403` si no coincide.
4. Una ruta pública (sin login) lleva `Auth: { Authorizer: NONE }` en sus `Properties`; úsalo solo si tu contrato lo indica.

## Flujo de trabajo

```
rama gc-N/tarea → programar → pruebas locales → commit/push → Pull Request
   → GitHub Actions valida y compila (✔ obligatorio) → revisión del líder → merge a main
   → GitHub Actions despliega saes-dev → la Lambda se actualiza → visible en <ApiUrl>/api/v1/...
```

1. **Rama por tarea**, siempre desde `main` actualizado:
   ```bash
   git checkout main && git pull origin main
   git checkout -b gc-2/registrar-alumno      # gc-<n>/<tarea>
   ```
2. **Programa** en tu carpeta respetando tu contrato. **Solo tocas tu carpeta y tu sección del template.**
3. **Prueba local:** `sam build <TuFunction>` + tus pruebas unitarias con los eventos de ejemplo. *(Opcional con Docker: `sam local start-api`.)*
4. **Sube y abre Pull Request** hacia `main`:
   ```bash
   git add <archivos> && git commit -m "GC-2: registrar alumno"
   git push -u origin gc-2/registrar-alumno
   ```
5. **GitHub Actions** valida el template y compila todas las Lambdas. Si sale ❌, se corrige antes de seguir.
6. **Revisión:** el líder (u otro integrante) aprueba. Mueve la tarjeta en Miro.
7. **Antes del merge:** `git pull origin main` y resuelve conflictos (casi siempre en `template.yaml`).
8. **Merge → despliegue automático** al stack `saes-dev` (2–5 min). Resultado en la pestaña **Actions**; el líder revisa los logs en CloudWatch (`/aws/lambda/saes-dev-Gc<n>…`).

**Reglas:**
- Nadie hace `sam deploy` manual ni edita Lambdas en la consola (el siguiente despliegue lo borraría).
- **Cambiar un contrato va primero**: PR al JSON de `docs/contratos/`, aprobado por el GC dueño, y después el código.
- Un PR que rompe el template rompe el despliegue de **todos**: PRs chicos y frecuentes.
- SQL: `database/NNN_descripcion.sql`; **nunca edites un script ya aplicado**, crea uno nuevo.
- Costo $0: no crear recursos a mano en la consola; nada de NAT Gateway, VPC endpoints ni instancias grandes; detener RDS al terminar.

**Para el admin del repo (una vez):** Settings → Branches → regla para `main`: *Require a pull request* (1 aprobación) + *Require status checks* (`validate`). Así nadie sube directo a `main`.
