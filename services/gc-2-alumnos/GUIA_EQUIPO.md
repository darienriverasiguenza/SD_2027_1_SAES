# Guía del equipo GC-2 · Gestión de alumnos

Esta guía explica **paso a paso** qué instalar, cómo descargar el proyecto, cómo probarlo y qué le toca
revisar a cada quien. No necesitas saber nada de antemano: sigue los pasos en orden.

> **Equipo:** Paola Becerra (líder) · Alejandro Luna · Alejandro Ramos · Karina · Itzel Arroyo
> **Rama de trabajo:** `gc-2/lambda-base`
> **Código:** carpeta `services/gc-2-alumnos/`
> **Contrato (qué debe hacer cada endpoint):** `docs/contratos/GC-2_GestionAlumnos.json`
> **Diagrama de secuencia:** `docs/GC-2/GC-2_DiagramaSecuencia.png`

---

## ✅ Resumen: lo que tienes que hacer

El código ya está hecho. **Tu trabajo es comprobar que funciona, revisar tu parte y aportar los eventos
que faltan.** Son 4 pasos:

| Paso | Qué haces | Cómo sabes que terminaste | Sección |
|---|---|---|---|
| 1 | Instalar Git, Python 3.12 y VS Code, y descargar el proyecto | Abres la carpeta en VS Code | 2 y 3 |
| 2 | Correr las pruebas automáticas | La consola dice `Ran 65 tests` y `OK` | 4.1 |
| 3 | Revisar tu archivo contra el contrato | Le mandas a Paola "revisé mi parte: todo bien" o lo que encontraste | 6 |
| 4 | Crear los eventos que faltan de tu endpoint y subirlos en tu rama | Le mandas a Paola el nombre de tu rama | 6 y 7 |

**No necesitas** cuenta de AWS ni base de datos. Docker y SAM (sección 4.2) son **opcionales**: solo si
quieres ver la API funcionando en tu computadora.

---

## Índice

1. [Qué es lo que hicimos (en palabras simples)](#1-qué-es-lo-que-hicimos-en-palabras-simples)
2. [Qué tienes que instalar](#2-qué-tienes-que-instalar)
3. [Descargar el proyecto](#3-descargar-el-proyecto)
4. [Probar que todo funciona](#4-probar-que-todo-funciona)
5. [Qué ya está hecho](#5-qué-ya-está-hecho)
6. [Qué le toca a cada quien](#6-qué-le-toca-a-cada-quien)
7. [Cómo subir un cambio](#7-cómo-subir-un-cambio)
8. [Qué está pendiente](#8-qué-está-pendiente)
9. [Si algo sale mal](#9-si-algo-sale-mal)
10. [Glosario](#10-glosario)

---

## 1. Qué es lo que hicimos (en palabras simples)

GC-2 es el módulo de **alumnos** del SAES: dar de alta, buscar, consultar, actualizar, ver el expediente y
dar de baja. Funciona así:

```
Portal web ──► API Gateway ──► Lambda de GC-2 ──► Base de datos MariaDB (esquema gc2)
                 (revisa que                         
                  tengas sesión                      
                  con Cognito)                       
```

- **Cognito** es el "login": cada usuario pertenece a un grupo (`Administrador`, `Alumno` o `Docente`).
- **API Gateway** es la puerta de entrada: rechaza a quien no inició sesión.
- **Lambda** es una función que corre en la nube solo cuando alguien la llama. **Tenemos una Lambda por
  endpoint (6 en total)** y todas revisan que el rol del usuario tenga permiso.
- **MariaDB** guarda los alumnos, su domicilio, sus documentos y su historial.

Todo el código está en **Python 3.12**.

---

## 2. Qué tienes que instalar

Todo es **gratis**. Las instrucciones son para **Windows**. Abre **PowerShell** (botón de Inicio → escribe
`PowerShell` → Enter) y copia los comandos uno por uno.

| # | Programa | Para qué sirve | Obligatorio |
|---|---|---|---|
| 1 | **Git** | Descargar el proyecto y subir cambios | ✅ |
| 2 | **Python 3.12** | Correr el código y las pruebas | ✅ |
| 3 | **Visual Studio Code** | Abrir y leer el código | ✅ |
| 4 | **Docker Desktop** | Simular AWS en tu computadora | Solo para el paso 4.2 |
| 5 | **AWS SAM CLI** | Compilar y correr las Lambdas en tu computadora | Solo para el paso 4.2 |

### 2.1 Instalar todo

```powershell
winget install --id Git.Git -e
winget install --id Python.Python.3.12 -e
winget install --id Microsoft.VisualStudioCode -e
winget install --id Docker.DockerDesktop -e
winget install --id Amazon.SAM-CLI -e
```

> Si te pregunta si aceptas los términos, escribe `Y` y Enter.
> **Al terminar, cierra PowerShell y vuelve a abrirlo** (si no, no reconoce los programas nuevos).
> Docker Desktop puede pedir **reiniciar la computadora** y activar **WSL** la primera vez: acepta.

### 2.2 Comprobar que se instalaron

```powershell
git --version
py -3.12 --version
sam --version
docker --version
```

Cada comando debe mostrar un número de versión. Si alguno dice *"no se reconoce"*, ve a la sección 9.

### 2.3 Decirle a Git quién eres (una sola vez)

Usa el mismo correo de tu cuenta de GitHub:

```powershell
git config --global user.name "Tu Nombre"
git config --global user.email "tu-correo@ejemplo.com"
```

### 2.4 Cuenta de GitHub

Necesitas una cuenta en https://github.com. Pásale tu usuario a Paola o a Darien para que te den acceso
al repositorio (si no, no podrás subir cambios).

> **No necesitas cuenta de AWS.** Solo la líder (Paola) entra a AWS.

---

## 3. Descargar el proyecto

### 3.1 Clonar (solo la primera vez)

Elige una carpeta, por ejemplo `Documentos`:

```powershell
cd $HOME\Documents
git clone https://github.com/darienriverasiguenza/SD_2027_1_SAES.git
cd SD_2027_1_SAES
```

### 3.2 Cambiarte a la rama de GC-2

```powershell
git fetch origin
git checkout gc-2/lambda-base
```

### 3.3 Si ya lo tenías descargado, actualízalo

```powershell
cd $HOME\Documents\SD_2027_1_SAES
git checkout gc-2/lambda-base
git pull
```

### 3.4 Abrirlo en VS Code

```powershell
code .
```

En el panel izquierdo abre `services/gc-2-alumnos/`. Ahí está todo nuestro código.

---

## 4. Probar que todo funciona

### 4.1 Pruebas automáticas (no necesitan Docker ni AWS)

```powershell
cd services\gc-2-alumnos
py -3.12 -m unittest discover -s tests -v
```

Al final debe decir algo como:

```
Ran 65 tests in 0.5s

OK
```

> Verás algunos mensajes con `RuntimeError` en medio: **es normal**. Son pruebas que simulan a propósito
> que la base de datos o Cognito fallan, para comprobar que no queda nada a medias.

Las pruebas usan una base de datos y un Cognito **simulados**, por eso no necesitas internet ni AWS.

### 4.2 Probar la API en tu computadora (necesita Docker)

1. Abre **Docker Desktop** y espera a que diga *"Engine running"* (abajo a la izquierda).
2. En PowerShell, desde la carpeta del proyecto:

   ```powershell
   cd $HOME\Documents\SD_2027_1_SAES\infrastructure
   sam build --use-container
   sam local start-api
   ```

   La primera vez tarda varios minutos (descarga la imagen de Python de AWS). Cuando veas líneas como
   `Mounting Gc2RegistrarAlumnoFunction at http://127.0.0.1:3000/api/v1/alumnos [POST]`, ya está lista.
   **Deja esa ventana abierta.**

3. Abre **otra** ventana de PowerShell y genera un token de prueba:

   ```powershell
   cd $HOME\Documents\SD_2027_1_SAES\services\gc-2-alumnos
   $docente = py -3.12 tests/token_prueba.py Docente
   $admin   = py -3.12 tests/token_prueba.py Administrador
   ```

4. Haz peticiones (usa `curl.exe`, **con** `.exe`):

   ```powershell
   # Un docente intenta buscar alumnos -> 403 SIN_PERMISO
   curl.exe -s "http://127.0.0.1:3000/api/v1/alumnos?criterio=lopez" -H "Authorization: Bearer $docente"

   # Un administrador busca con 1 sola letra -> 400 DATOS_INVALIDOS
   curl.exe -s "http://127.0.0.1:3000/api/v1/alumnos?criterio=a" -H "Authorization: Bearer $admin"
   ```

5. Para apagarla, en la primera ventana presiona `Ctrl + C`.

> En tu computadora **no hay base de datos**, así que un administrador con datos correctos recibe
> `500 ERROR_INTERNO`. Es lo esperado: lo que sí puedes probar en local son los permisos (403/404) y las
> validaciones (400).

| Prueba | Respuesta esperada en local |
|---|---|
| Docente en cualquier endpoint | `403 SIN_PERMISO` |
| Alumno en alta, búsqueda, expediente o baja | `403 SIN_PERMISO` |
| Alumno consulta o actualiza **otra** boleta | `404 ALUMNO_NO_ENCONTRADO` |
| Datos mal escritos o campo no permitido para el rol | `400 DATOS_INVALIDOS` |
| Administrador con datos correctos | `500 ERROR_INTERNO` (falta la BD, es normal) |

---

## 5. Qué ya está hecho

Lo hizo **Paola Becerra** (líder) y está en la rama `gc-2/lambda-base`.

### 5.1 Los 6 endpoints del contrato

| Endpoint | Qué hace | Quién puede usarlo | Lambda | Estado |
|---|---|---|---|---|
| `POST /api/v1/alumnos` | Dar de alta un alumno | Administrador | `Gc2RegistrarAlumnoFunction` | ✅ |
| `GET /api/v1/alumnos?criterio=` | Buscar por boleta, CURP o nombre | Administrador | `Gc2ConsultarAlumnosFunction` | ✅ |
| `GET /api/v1/alumnos/{boleta}` | Ver la ficha de un alumno | Administrador, Alumno (solo la suya) | `Gc2ConsultarAlumnoFunction` | ✅ |
| `PUT /api/v1/alumnos/{boleta}` | Actualizar datos | Administrador, Alumno (solo su contacto) | `Gc2ActualizarAlumnoFunction` | ✅ |
| `GET /api/v1/alumnos/{boleta}/expediente` | Ver documentos entregados y faltantes | Administrador | `Gc2ConsultarExpedienteFunction` | ✅ |
| `PATCH /api/v1/alumnos/{boleta}/situacion` | Cambiar situación / dar de baja | Administrador | `Gc2ActualizarSituacionFunction` | ✅ |

### 5.2 Lo demás

- ✅ **Control de acceso por rol** con el token de Cognito en los 6 endpoints (`403` si no tienes permiso).
- ✅ **Alta conectada con Cognito:** al registrar un alumno se le crea su usuario (su boleta) y Cognito le
  manda su contraseña temporal por correo.
- ✅ **Baja definitiva** desactiva al alumno en Cognito (ya no puede entrar).
- ✅ **Boleta:** año + `35` + consecutivo de 4 dígitos (ej. `2027350001`).
- ✅ **Cada Lambda tiene solo los permisos que necesita** (las de consulta no pueden tocar Cognito).
- ✅ **Script de la base de datos** en `database/001_gc2_alumnos.sql`, en la raíz del repo: 5 tablas.
- ✅ **65 pruebas automáticas** + pruebas con `sam local start-api` + pruebas contra una MariaDB 11.8 real
  en Docker.
- ✅ **Documentación:** `README.md` de esta carpeta (qué hace cada archivo y las reglas de negocio).

---

## 6. Qué le toca a cada quien

Cada quien es **responsable de un archivo**: tiene que **entenderlo, revisarlo y poder explicarlo** (el
profesor puede preguntar). El nombre del responsable está al inicio de cada archivo.

### Lista de revisión (para todos)

Abre tu archivo en VS Code y, al mismo tiempo, el contrato `docs/contratos/GC-2_GestionAlumnos.json` y el
diagrama `docs/GC-2/GC-2_DiagramaSecuencia.png`. Revisa:

- [ ] ¿Mi endpoint recibe los mismos campos que dice el contrato?
- [ ] ¿Responde los mismos campos y códigos (200, 201, 400, 403, 404, 409) que el contrato y el diagrama?
- [ ] ¿Quién puede usarlo (rol) coincide con el `x-roles` del contrato?
- [ ] ¿Entiendo qué hace cada línea? (si no, pregúntale a Paola)
- [ ] ¿Pasan mis pruebas? (busca en `tests/test_gc2.py` la clase de tu endpoint)
- [ ] **Tarea:** crear los **eventos** de tu endpoint que faltan en `events/` (ver tu tabla) y subirlos en tu
      propia rama (sección 7).

### ¿Qué es un evento y qué es una prueba (test)?

- **Evento** (`events/*.json`): es un **ejemplo de petición**, el JSON que API Gateway le manda a la Lambda
  (ruta, boleta, cuerpo y el rol del usuario). Es la **entrada**. Por sí solo no comprueba nada.
- **Prueba / test** (`tests/test_gc2.py`): es código que **toma un evento, se lo da a la Lambda y revisa
  que la respuesta sea la correcta** (por ejemplo, que un docente reciba 403). Es lo que corre con
  `py -3.12 -m unittest ...` y dice `OK` o `FAILED`.

Ahorita solo hay eventos de **alta** y **baja**. Faltan los de los demás endpoints: esa es tu tarea.

**Cómo crear tu evento:**
1. Copia `events/baja-administrador.json` y renómbralo (ej. `buscar-administrador.json`).
2. Cambia estos campos para que coincidan con tu endpoint:
   - `routeKey`: método + ruta del template, ej. `"GET /api/v1/alumnos"`.
   - `rawPath` y `requestContext.http.method` / `path`: la ruta real, ej. `/api/v1/alumnos`.
   - `pathParameters`: la boleta (si tu ruta tiene `{boleta}`), o bórralo si no tiene.
   - `queryStringParameters`: solo para buscar, ej. `{"criterio": "lopez"}`.
   - `body`: el JSON que manda el portal (bórralo en los `GET`).
   - `cognito:groups` y `username`: el rol que quieres probar (`[Administrador]`, `[Alumno]`, `[Docente]`).
     Para un alumno, el `username` es su boleta.
3. Comprueba que lo escribiste bien (debe responder 403, 400 o 404 según el rol; o 500 si todo está bien
   pero no hay base de datos):
   ```powershell
   py -3.12 -c "import json,app; print(app.handler(json.load(open('events/buscar-docente.json', encoding='utf-8'))))"
   ```
4. **Opcional:** agrega en `tests/test_gc2.py` una prueba que lo use con la función `evento("tu-archivo.json")`
   (copia una de la clase `TestRoles` como ejemplo).

### Cómo revisar

1. **En GitHub (sin instalar nada):** abre
   https://github.com/darienriverasiguenza/SD_2027_1_SAES/compare/main...gc-2/lambda-base, busca tu archivo
   en la pestaña *Files changed*, pasa el mouse sobre una línea, da clic en el **+** azul y escribe tu
   comentario o duda.
2. **En tu computadora:** abre tu archivo en VS Code junto al contrato y responde la lista de arriba.
3. **Avísale a Paola** por WhatsApp: "Revisé `mi-archivo.py`: todo bien" o "encontré esto: …". Si algo no
   coincide con el contrato, **no lo cambies sin avisar**: puede ser el contrato el que está mal.

### 👩‍💼 Paola Becerra (líder)
| | |
|---|---|
| **Archivos** | `consultar.py`, `app.py`, `seguridad.py`, `errores.py`, sección GC-2 de `infrastructure/template.yaml` |
| **Endpoint** | `GET /api/v1/alumnos/{boleta}` (consultar alumno) |
| **Eventos que faltan** | `consultar-administrador.json`, `consultar-alumno-propio.json`, `consultar-alumno-ajeno.json` |
| **Pendiente** | Seguir el PR con Darien · crear en Cognito los usuarios de prueba (admin, alumno, docente) · prueba real de roles con Darien · revisar los logs en CloudWatch · revisar las ramas del equipo |

### 👨‍💻 Alejandro Luna
| | |
|---|---|
| **Archivos** | `registrar.py`, `repositorio.py`, `db.py`, `cognito_usuarios.py`, `database/001_gc2_alumnos.sql` (en la raíz del repo) |
| **Endpoint** | `POST /api/v1/alumnos` (dar de alta) |
| **Eventos que faltan** | `registrar-datos-invalidos.json` (ej. CURP mal escrita) |
| **Pruebas en `tests/test_gc2.py`** | `TestRegistrarAlumno`, `TestRoles` |
| **Revisar** | Validaciones del alta, CURP o correo repetidos (409), cómo se arma la boleta |
| **Pendiente** | Crear las tablas en la base de datos real cuando esté encendida · probar en AWS que el alumno reciba el correo con su contraseña |

### 👨‍💻 Alejandro Ramos
| | |
|---|---|
| **Archivos** | `buscar.py`, `formato.py` |
| **Endpoint** | `GET /api/v1/alumnos?criterio=` (buscar alumnos) |
| **Eventos que faltan** | `buscar-administrador.json`, `buscar-docente.json`, `buscar-criterio-corto.json` |
| **Pruebas en `tests/test_gc2.py`** | `TestConsultas` (las que empiezan con `test_buscar`) |
| **Revisar** | Que busque por boleta, CURP y nombre; que responda lista vacía si no hay resultados |
| **Pendiente** | Probar la búsqueda en AWS después del merge |

### 👩‍💻 Karina
| | |
|---|---|
| **Archivos** | `actualizar.py`, `validaciones.py` |
| **Endpoint** | `PUT /api/v1/alumnos/{boleta}` (actualizar alumno) |
| **Eventos que faltan** | `actualizar-administrador.json`, `actualizar-alumno.json`, `actualizar-alumno-campo-prohibido.json` |
| **Pruebas en `tests/test_gc2.py`** | `TestActualizar` |
| **Revisar** | Que el alumno solo cambie su correo, teléfono y domicilio; que el admin pueda cambiar todo |
| **Pendiente** | Preguntar a Darien de dónde salen los documentos (`documentoId`, ver sección 8) · probar en AWS |

### 👩‍💻 Itzel Arroyo
| | |
|---|---|
| **Archivos** | `expediente.py`, `situacion.py` |
| **Endpoints** | `GET /api/v1/alumnos/{boleta}/expediente` y `PATCH /api/v1/alumnos/{boleta}/situacion` |
| **Eventos que faltan** | `expediente-administrador.json`, `expediente-alumno.json` (los de baja ya existen) |
| **Pruebas en `tests/test_gc2.py`** | `TestExpediente`, `TestBaja` |
| **Revisar** | Documentos faltantes y expediente completo; que desde `BAJA_DEFINITIVA` ya no se pueda cambiar |
| **Pendiente** | Probar el expediente y la baja en AWS |

---

## 7. Cómo subir un cambio

**Nunca trabajes directo en `main`.** Cada quien usa su propia rama.

```powershell
cd $HOME\Documents\SD_2027_1_SAES

# 1. Trae lo último
git checkout gc-2/lambda-base
git pull

# 2. Crea tu rama (cambia "nombre" y "tarea")
git checkout -b gc-2/nombre-tarea          # ej. gc-2/karina-prueba-telefono

# 3. Haz tu cambio en VS Code y guarda

# 4. Corre las pruebas: deben decir OK
cd services\gc-2-alumnos
py -3.12 -m unittest discover -s tests -v
cd ..\..

# 5. Sube tu cambio
git add services/gc-2-alumnos
git commit -m "GC-2: describe tu cambio"
git push -u origin gc-2/nombre-tarea
```

Después **avísale a Paola** por WhatsApp con el nombre de tu rama. Ella lo revisa y Darien hace el Pull
Request hacia `main`.

**Reglas:**
- Solo cambia **tus archivos**. Si necesitas tocar uno de otra persona (o el template), avísale primero.
- Antes de subir, las pruebas deben decir `OK`.
- Nadie sube nada a AWS a mano: se despliega solo cuando Darien hace el merge a `main`.

### Ver y comentar el código en GitHub (sin instalar nada)

Aquí se ven todos los cambios de GC-2 y puedes dejar comentarios en cualquier línea:
https://github.com/darienriverasiguenza/SD_2027_1_SAES/compare/main...gc-2/lambda-base

---

## 8. Qué está pendiente

### Del contrato
**No falta ninguna funcionalidad:** los 6 endpoints están hechos y probados en tu computadora.

### Para que funcione en AWS
| Pendiente | Quién | Depende de |
|---|---|---|
| Pull Request y merge a `main` | Darien | Que revise la rama |
| Aplicar el script de tablas en la base real (`database/001_gc2_alumnos.sql`, ya está escrito) | Alejandro Luna con Paola | Que la BD esté encendida (AWS la enciende sola el **15 de diciembre de 2026**, o Paola la enciende antes desde la consola) |
| Crear usuarios de prueba en Cognito (admin, alumno, docente) | Paola | El merge |
| Prueba real de roles con tokens de Cognito | Paola con Darien | Lo anterior |
| Probar cada endpoint en AWS | Cada responsable | Lo anterior |

### Por definir con otros equipos
| Tema | Situación |
|---|---|
| **Documentos del expediente** | El contrato dice que se relacionan documentos "ya subidos" (`documentoId`), pero ningún endpoint sube archivos. Hay que decidir quién los sube y de dónde sale ese id. |
| **SNS y SQS** | Los pidió el profesor; **otra persona los va a definir**. GC-2 no los implementa por ahora. |
| **Calificaciones en el expediente** | Van vacías (`[]`) porque se acordó que no hay comunicación entre GC. |
| **Scripts SQL** | Ya están en `database/` como pide el README general (`001_gc2_alumnos.sql`). |

---

## 9. Si algo sale mal

| Problema | Solución |
|---|---|
| `git`, `py` o `sam` *"no se reconoce como comando"* | Cierra y vuelve a abrir PowerShell. Si sigue, reinicia la computadora. |
| `py -3.12` dice que no encuentra Python | Reinstala con `winget install --id Python.Python.3.12 -e`. |
| `python` abre la Microsoft Store | Usa `py -3.12` en lugar de `python`. |
| `sam build` dice *"requires a container runtime"* | Abre Docker Desktop y espera a que diga *Engine running*. |
| `curl` da un error raro de PowerShell | Escribe `curl.exe` (con `.exe`). |
| `git push` pide usuario y contraseña | Inicia sesión con tu cuenta de GitHub en la ventana que se abre. Si dice *permission denied*, pide acceso a Paola o Darien. |
| Las pruebas dicen `FAILED` | Lee qué prueba falló (dice el nombre) y avísale a Paola con una captura. |
| `git pull` dice que hay conflictos | No borres nada; avísale a Paola. |

---

## 10. Glosario

| Palabra | Qué significa |
|---|---|
| **Endpoint** | Una "dirección" de la API, por ejemplo `POST /api/v1/alumnos` |
| **Lambda** | Función que corre en la nube de AWS solo cuando la llaman |
| **API Gateway** | La puerta de entrada de AWS que recibe las peticiones del portal |
| **Cognito** | El servicio de AWS para iniciar sesión; guarda los usuarios y sus grupos |
| **Token** | "Credencial" que recibes al iniciar sesión; dice quién eres y tu rol |
| **Rol / grupo** | `Administrador`, `Alumno` o `Docente` |
| **Contrato** | Documento que dice qué recibe y qué responde cada endpoint |
| **Rama (branch)** | Copia del proyecto donde trabajas sin afectar a los demás |
| **Commit** | Un "guardado" de tus cambios en Git |
| **Push** | Subir tus commits a GitHub |
| **Pull Request (PR)** | Solicitud para juntar una rama con `main`; alguien la revisa antes |
| **Merge** | Juntar una rama con otra |
| **SAM** | Herramienta de AWS para compilar y probar Lambdas en tu computadora |
| **Docker** | Programa que simula el ambiente de AWS en tu computadora |
| **403** | No tienes permiso · **404** No existe · **400** Datos mal · **409** Ya existe · **500** Error del servidor |
