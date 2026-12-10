# Portal web SAES (SPA)

React + Vite, con la librería **Amplify** para iniciar sesión contra el User Pool `saes-usuarios`
(App Client `saes-portal-web`). La API es la de `saes-dev`; el portal se publica en **Amplify Hosting**.

## Pantallas

El menú muestra solo las pantallas del rol de la cuenta (`cognito:groups`). El Alumno trabaja con su propia
boleta; el Administrador la escribe.

| Módulo | Pantalla | Roles | Endpoints |
|---|---|---|---|
| GC-1 | Mi sesión · Roles y permisos | Todos · Admin | `GET /auth/me`, `GET /roles` |
| GC-2 | Mis datos | Alumno | `GET/PUT /alumnos/{boleta}` |
| GC-2 | Alumnos · Expediente y situación | Admin | `GET/POST /alumnos`, `GET/PUT /alumnos/{boleta}`, `GET …/expediente`, `PATCH …/situacion` |
| GC-3 | Docentes · Asignaciones | Admin | `GET /docentes`, `PUT /docentes/{id}`, `GET …/carga-academica`, `GET/POST /asignaciones`, `GET/PUT /asignaciones/{id}` |
| GC-4 | Oferta académica | Todos | `GET /oferta-academica` |
| GC-4 | Materias · Grupos y horarios | Admin | `GET/POST /materias`, `GET /materias/{clave}`, `GET/POST /grupos`, `GET/PUT /grupos/{id}/cupo`, `GET /horarios`, `PUT /grupos/{id}/horario` |
| GC-5 | Inscripción · Reinscripción · Mis inscripciones · Altas, cambios y bajas | Alumno, Admin | `/inscripciones/*`, `POST /reinscripciones`, `GET …/comprobante` (PDF), `POST/GET /movimientos-academicos` |
| GC-5 | Bitácora de movimientos | Admin | `GET /movimientos-academicos`, `PATCH …/{id}/estado` |
| GC-5 | Alumnos por grupo | Docente, Admin | `GET /inscripciones?idGrupo` |
| GC-6 | Evaluaciones · Captura de calificaciones · Solicitudes de corrección | Docente, Admin | `/evaluaciones/*`, `/solicitudes-correccion/*` |
| GC-6 | Consolidación y publicación | Admin | `POST /consolidaciones`, `PATCH …/publicacion` |
| GC-6 | Calificaciones | Alumno, Admin | `GET /alumnos/{boleta}/calificaciones` |

## Código

- `src/comunes.jsx`: `Bloque` (formulario → llamada a la API → tabla o detalle), `Formulario`, `Tabla`, `Detalle`.
  Casi todas las pantallas son una lista de `Bloque`s; para agregar una, edita el archivo de tu módulo.
- `src/modulos/gcN.jsx`: pantallas de cada GC (`{ id, titulo, roles, Pantalla }`). `App.jsx` arma el menú con ellas.
- Pantallas a la medida: `modulos/Inscripcion.jsx` (inscripción y reinscripción), captura de calificaciones (`gc6.jsx`).
- `src/logica.js`: funciones puras, probadas con `npm test`.

## Correr en local

```powershell
cd frontend
copy .env.example .env     # ya trae los Outputs de saes-dev
npm install
npm run dev                # http://localhost:5173
npm test
```

Inicia sesión con una cuenta del User Pool. La base de datos `saes-db` debe estar encendida.

## Despliegue

Automático con cada push a `main` (`.github/workflows/deploy.yml`): después de `sam deploy` compila el portal con
los Outputs del stack (`ApiUrl`, `UserPoolId`, `UserPoolClientId`) y lo sube a la app `saes-portal` de Amplify Hosting.
La URL sale en el Output **`PortalUrl`**.

## Pendientes / shortcuts

- **Periodo fijo** (`VITE_PERIODO` en `.env.example`) mientras no exista GC-10. Después se pide a `GET /api/v1/periodos`.
- **Ids a mano:** varias pantallas de administración piden el id (grupo, docente, evaluación) en lugar de elegirlo de una lista.
- **Login:** se hace con Amplify directamente contra Cognito (SRP). GC-1 también publica `POST /api/v1/auth/login`.
  Los dos usan el mismo User Pool y mandan el mismo `Authorization: Bearer <accessToken>`.
