# SD_2027_1_SAES
El proyecto se trata de una propuesta de actualización para el sistema de gestión escolar SAES mediante la implementación de una solución en la nube mediante una arquitectura SOA montada en AWS

Configuración inicial de AWS (una sola vez): ver [docs/aws-setup.md](docs/aws-setup.md).

## Cómo arrancar la aplicación

> Las partes marcadas **TODO (stack por definir)** se completan cuando el equipo elija lenguaje/framework.

**Requisitos:** Git · [AWS CLI v2](https://aws.amazon.com/cli/) · [SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) · cliente MariaDB (o DBeaver/HeidiSQL) · Docker (opcional, solo para `sam local`) · **TODO (stack por definir): runtime (Node/Python/Java…)**

1. **Clonar y entrar con tu usuario de AWS**
   ```bash
   git clone https://github.com/darienriverasiguenza/SD_2027_1_SAES.git
   cd SD_2027_1_SAES
   aws configure sso                       # perfil: saes, región: us-east-2
   aws sts get-caller-identity --profile saes
   ```
2. **Variables de entorno:** copiar `.env.example` a `.env` y llenar valores (están en Parameter Store `/saes/*`). `.env` **nunca** se sube.
3. **Backend (Lambdas)**
   ```bash
   cd infrastructure
   sam validate --lint
   sam build
   sam local invoke HealthFunction         # requiere Docker
   ```
   TODO (stack por definir): instalar dependencias / correr pruebas de cada servicio.
4. **Base de datos:** conectar a MariaDB (ver docs/aws-setup.md) y aplicar `database/*.sql` en orden numérico.
   TODO (stack por definir): herramienta de migraciones.
5. **Frontend (SPA)**
   TODO (stack por definir): `<instalar dependencias>` / `<arrancar en local>` / URL local.

## Cómo trabajar y actualizar tu módulo

1. **Rama por tarea**, siempre desde `main` actualizado:
   ```bash
   git checkout main && git pull origin main
   git checkout -b gc-2/alta-alumno         # gc-<n>/<tarea>
   ```
2. **Dónde va tu código**
   - Lambdas: `services/gc-<n>-<nombre>/` (ej. `services/gc-2-alumnos/`).
   - Recursos AWS: agrégalos en `infrastructure/template.yaml` con prefijo `Gc<n>` (ej. `Gc2AltaAlumnoFunction`, `Gc5InscripcionesQueue`) para no chocar con otros módulos.
   - SQL: `database/NNN_descripcion.sql` (ej. `003_crear_alumnos.sql`). **Nunca edites un script ya aplicado**; crea uno nuevo.
3. **Prueba local** antes de subir: `sam validate --lint && sam build` (y `sam local invoke` si aplica).
4. **Sube y abre Pull Request**
   ```bash
   git add <archivos> && git commit -m "GC-2: alta de alumno"
   git push -u origin gc-2/alta-alumno
   ```
   Abre el PR hacia `main`; GitHub Actions valida el template. Necesita **1 revisión** de otro integrante. Mueve la tarjeta en Miro.
5. **Antes del merge** trae lo último de `main` y resuelve conflictos (casi siempre en `template.yaml`):
   ```bash
   git pull origin main
   ```
6. **Despliegue:** al hacer merge a `main`, GitHub Actions despliega solo al stack `saes-dev`. **Nadie hace `sam deploy` manual.**
7. **Reglas de costo ($0):** no crear recursos a mano en la consola (salvo lo de docs/aws-setup.md), nada de NAT Gateway / VPC endpoints / instancias grandes, y detener RDS al terminar el día.
