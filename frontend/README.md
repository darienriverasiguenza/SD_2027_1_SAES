# Portal web SAES (SPA)

React + Vite, con la librería **Amplify** solo para iniciar sesión contra el User Pool `saes-usuarios`
(App Client `saes-portal-web`). No usa Amplify Hosting ni crea backend: la API es la de `saes-dev`.

Por ahora solo tiene las pantallas de GC-5:

| Pantalla | Tarea del tablero | Endpoints (contrato GC-5) |
|---|---|---|
| Inscribirme | Inscripción de un alumno | `GET /inscripciones/elegibilidad`, `POST /inscripciones/validacion`, `POST /inscripciones` (+ `GET /grupos` de GC-4) |
| Mis inscripciones | Consulta de inscripciones | `GET /inscripciones?boleta&periodo` |

Las pueden usar los roles Alumno (con su propia boleta) y Administrador (escribe la boleta del alumno).

## Correr en local

```powershell
cd frontend
copy .env.example .env     # ya trae los Outputs de saes-dev
npm install
npm run dev                # http://localhost:5173
npm test                   # pruebas de src/logica.js
```

Inicia sesión con una cuenta del User Pool. La base de datos `saes-db` debe estar encendida
para que respondan las rutas de GC-5.

## Pendientes / shortcuts

- **Periodo fijo** (`VITE_PERIODO`) mientras no exista GC-10. Después se pide a `GET /api/v1/periodos`.
- **Oferta de GC-4:** si `GET /grupos` falla (GC-4 todavía no está en `main`), el alumno escribe los ids de grupo a mano.
- **Login:** se hace con Amplify directamente contra Cognito (SRP). GC-1 también publica `POST /api/v1/auth/login`.
  Los dos usan el mismo User Pool y mandan el mismo `Authorization: Bearer <accessToken>`.
  Hay que acordar con GC-1 cuál usará el portal final.
