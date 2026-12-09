# GC-3 · Gestión de docentes

## Información del microservicio

| Elemento | Descripción |
|---|---|
| Líder | Pendiente de especificar |
| Lenguaje | Java 21 |
| Gestor de dependencias | Apache Maven |
| Runtime | java21 |
| Base de datos | MariaDB |
| Esquema de BD | gc3 |
| Infraestructura | AWS Lambda y API Gateway |
| Autenticación | Amazon Cognito JWT |
| Rol autorizado | Administrador |
| Contrato | [GC-3_GestionDocentes.json](../../docs/contratos/GC-3_GestionDocentes.json) |

## Descripción

Microservicio encargado de la consulta y actualización
de docentes, consulta de carga académica y gestión
de asignaciones de docentes a materias y grupos.

## Endpoints

| Método | Ruta | Funcionalidad |
|---|---|---|
| GET | /api/v1/docentes | Consultar docentes |
| PUT | /api/v1/docentes/{id} | Actualizar docente |
| GET | /api/v1/docentes/{id}/carga-academica | Consultar carga académica |
| POST | /api/v1/asignaciones | Asignar docente |
| GET | /api/v1/asignaciones | Consultar asignaciones |
| GET | /api/v1/asignaciones/{id} | Consultar una asignación |
| PUT | /api/v1/asignaciones/{id} | Actualizar asignación |

## Funciones Lambda

Las funciones se encuentran registradas en
`infrastructure/template.yaml`, en la sección GC-3.

- Gc3ConsultarDocentesFunction
- Gc3ActualizarDocenteFunction
- Gc3ConsultarCargaAcademicaFunction
- Gc3AsignarDocenteFunction
- Gc3ConsultarAsignacionesFunction
- Gc3ConsultarUnaAsignacionFunction
- Gc3ActualizarAsignacionFunction

## Estructura del proyecto

- `src/main/java/`: código fuente y handlers.
- `src/test/java/`: pruebas unitarias.
- `events/`: 34 archivos JSON de ejemplo.
- `database/`: script SQL y datos para pruebas.
- `pom.xml`: configuración y dependencias de Maven.

## Requisitos

- JDK 21.
- Apache Maven.
- AWS SAM CLI.
- MariaDB para pruebas de integración.

## Compilación

Desde la carpeta `services/gc-3-docentes`:

```bash
mvn clean compile
```

## Pruebas unitarias

```bash
mvn clean test
```

Las pruebas utilizan JUnit 5 y Mockito.

Resultados de la validación realizada:

| Indicador | Resultado |
|---|---|
| Pruebas ejecutadas | 56 |
| Fallos | 0 |
| Errores | 0 |
| Pruebas omitidas | 0 |
| Tasa de éxito | 100 % |

## Generación del paquete

```bash
mvn clean package
```

Los archivos generados se almacenan en `target/`.
Esta carpeta no debe incluirse en el repositorio.

## Configuración de base de datos

| Variable | Valor predeterminado |
|---|---|
| DB_NAME | gc3 |
| DB_PORT | 3306 |
| DB_SSL | true |
| DB_PARAM_PREFIX | /saes/db |

Para conexiones locales pueden utilizarse las variables:

- DB_HOST
- DB_USER
- DB_PASS

En AWS, las credenciales se obtienen mediante
SSM Parameter Store:

- /saes/db/host
- /saes/db/user
- /saes/db/password

No se deben almacenar credenciales en el repositorio.

## Script de base de datos

El script de creación del esquema se encuentra en:

`database/001_gc3_docentes.sql`

Contiene la creación de las tablas:

- docente
- asignacion

El script de migración no incluye registros de prueba.

## Validación de infraestructura

Desde la carpeta `infrastructure`:

```bash
sam validate --region us-east-1
sam validate --lint --region us-east-1
```

Ambas validaciones se ejecutaron correctamente.

## Construcción con AWS SAM

```bash
sam build Gc3ConsultarDocentesFunction
sam build Gc3ActualizarDocenteFunction
sam build Gc3ConsultarCargaAcademicaFunction
sam build Gc3AsignarDocenteFunction
sam build Gc3ConsultarAsignacionesFunction
sam build Gc3ConsultarUnaAsignacionFunction
sam build Gc3ActualizarAsignacionFunction
```

## Integración con GC-4

Actualmente, Gc4Client utiliza datos simulados para
consultar grupos, materias y horarios.

La comunicación con los endpoints reales de GC-4
se encuentra pendiente de integración.

## Consideraciones pendientes

- Aplicar el script SQL en RDS de desarrollo.
- Validar la conectividad real con MariaDB.
- Integrar la comunicación real con GC-4.
- Ejecutar la construcción completa de la infraestructura.
- Realizar pruebas de integración en AWS.