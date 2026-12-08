# Configuración de AWS (una sola vez)

Objetivo: **$0 de gasto**. Todo usa el *Free plan* de AWS (cuentas nuevas desde julio 2025: 6 meses, hasta $200 USD en créditos, **sin cobros mientras no se cambie a Paid plan**).

> ⚠️ Nunca aceptes "Upgrade to Paid plan". Si se acaban los créditos o los 6 meses, la cuenta se pausa, pero no cobra.

## Estado actual (2026-12-08)

| Recurso | Valor |
|---|---|
| Cuenta del proyecto | `022444446525` ("Minimum Delightful Product"), Free plan hasta 2027-06-07 |
| Región | **us-east-2 (Ohio)**, la única permitida |
| Presupuesto | `saes-zero-spend` (alerta > $0.01) |
| Base de datos | `saes-db` · MariaDB 11.8 · db.t4g.micro · 20 GB · pública · SSL obligatorio (`require_secure_transport=1` por defecto) · **DETENIDA** (AWS la enciende sola el 2026-12-15) |
| Esquemas BD | `gc1` … `gc6` · usuario de la aplicación `saes_app` (solo SSL, permisos solo sobre `gc%`) |
| Parameter Store | `/saes/db/host`, `/saes/db/user` (String) · `/saes/db/password` (SecureString) |
| Endpoint BD | `saes-db.cpywao0qw5xh.us-east-2.rds.amazonaws.com:3306` · usuario `admin` |
| Security group | `default` (sg-0123145c2be5248e4) con 3306 abierto a 0.0.0.0/0 |
| Rol de despliegue GitHub | `arn:aws:iam::022444446525:role/saes-github-deploy` (stack `saes-bootstrap`, solo acepta `repo:darienriverasiguenza@325501406/SD_2027_1_SAES@1471216071:ref:refs/heads/main`) |
| Stack `saes-dev` (desplegado) | Cognito `saes-usuarios` (grupos Alumno/Docente/Administrador, tier Lite) + API Gateway HTTP `/api/v1` con authorizer JWT. Las Lambdas las agrega cada equipo. |
| Outputs de `saes-dev` | `ApiUrl` = `https://nplor7qpr0.execute-api.us-east-2.amazonaws.com` (rutas en `/api/v1/...`) · `UserPoolId` = `us-east-2_QcGDAg3Gt` · `UserPoolClientId` = `6kontcrj746sk0ms7kgas9kp8j` |
| Acceso AWS | Solo **líderes de cada GC** (settings.aws.com → Equipo) + la propietaria |

Pendiente: protección de `main` (dueño del repo) · borrar el grupo de parámetros `saes-mariadb` (no se usa).

**Encender/apagar la BD:** RDS → Bases de datos → `saes-db` → Acciones → *Iniciar* / *Detener temporalmente*. AWS la vuelve a encender sola a los 7 días.

## 1. Crear la cuenta (lo hace 1 persona: la "dueña" de la cuenta)
1. https://aws.amazon.com → **Create an AWS account** → elegir **Free plan**. Pide tarjeta y teléfono, solo para verificar.
2. Región de trabajo: **US East (Ohio) `us-east-2`** (arriba a la derecha en la consola).
   > La cuenta usa la nueva experiencia de AWS por **Proyectos** (settings.aws.com). El proyecto "Minimum Delightful Product" (cuenta 022444446525) **solo permite us-east-2**: en otra región salen errores de "explicit deny" o la pantalla "Complete your account setup". Entra siempre desde settings.aws.com → Proyectos → **Consola de AWS**.
3. Usuario root → **Security credentials → Assign MFA**. Después de esto, el root no se vuelve a usar.

## 2. Alerta de gasto
**Billing and Cost Management → Budgets → Create budget → Use a template → Zero spend budget**, con el correo del equipo. Llega un aviso en cuanto algo cueste $0.01.

## 3. Acceso para los líderes de equipo
Solo la **propietaria** y **un líder por GC** entran a AWS. El resto del equipo programa y sube cambios por GitHub; no necesita cuenta de AWS.

1. **settings.aws.com → Equipo → Invitar un nuevo miembro del equipo**: correo del líder + proyecto **Minimum Delightful Product** → *Enviar invitación* (caduca en 14 días).
2. El líder acepta el correo, crea su contraseña y entra desde settings.aws.com → Proyectos → **Consola de AWS**. Tiene permisos de **desarrollador** (sin facturación ni administración de miembros).
3. En su máquina (opcional, para ver logs por terminal):
   ```bash
   aws configure sso          # usar el portal de acceso que aparece en el correo; región us-east-2; perfil: saes
   aws sts get-caller-identity --profile saes
   ```

## 4. Base de datos MariaDB (RDS)
**RDS → Create database**:

| Opción | Valor |
|---|---|
| Creation method | Standard create |
| Engine | **MariaDB** (última versión) |
| Templates | **Free tier** |
| DB instance identifier | `saes-db` |
| Master username | `admin` + contraseña fuerte (20+ caracteres) |
| Instance class | **db.t4g.micro** |
| Storage | gp2, **20 GB**, ❌ *Enable storage autoscaling* |
| Connectivity | Default VPC, **Public access: Yes**, nuevo security group `saes-db-sg` |
| Additional config → Initial database name | (vacío: se crea un esquema por GC, ver abajo) |
| Backup retention | 1 día |
| ❌ Desmarcar | Performance Insights, Enhanced monitoring, Multi-AZ |

**Por qué es pública:** las Lambdas corren fuera de la VPC. Meterlas a la VPC obliga a usar NAT Gateway o VPC endpoints para llegar a otros servicios de AWS (SQS, SNS, etc.), y eso cobra (~$7–32 USD al mes).

Después de crearla:
1. **Security group `saes-db-sg` → Inbound**: MySQL/Aurora 3306 desde `0.0.0.0/0`. Las Lambdas no tienen una IP fija.
2. **Forzar SSL**: RDS → Parameter groups → Create (familia `mariadbXX.X`, nombre `saes-mariadb`) → editar `require_secure_transport = 1` → asignarlo a la instancia (*Modify*) → reiniciar.
3. **Un esquema por GC + usuario de la aplicación** (no usar `admin` en el código):
   ```sql
   CREATE DATABASE gc1; CREATE DATABASE gc2; CREATE DATABASE gc3;
   CREATE DATABASE gc4; CREATE DATABASE gc5; CREATE DATABASE gc6;
   CREATE USER 'saes_app'@'%' IDENTIFIED BY '<otra-contraseña-fuerte>' REQUIRE SSL;
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON `gc%`.* TO 'saes_app'@'%';
   ```
   Cada GC trabaja solo en su esquema; si necesita datos de otro GC, los pide por la API (contrato), no por SQL.
4. **Guardar datos de conexión** en *Systems Manager → Parameter Store* (Standard tier = gratis):
   | Nombre | Tipo | Valor |
   |---|---|---|
   | `/saes/db/host` | String | endpoint de RDS |
   | `/saes/db/user` | String | `saes_app` |
   | `/saes/db/password` | **SecureString** | contraseña de `saes_app` |

> 💡 **Ahorra créditos**: *Actions → Stop temporarily* cuando nadie esté trabajando. AWS la vuelve a encender sola a los 7 días.

### Conectarse desde tu máquina
La contraseña de `saes_app` se generó al azar y **solo existe en Parameter Store**. El líder la consulta y la comparte con su equipo por un canal privado (nunca en el repo):
```bash
aws ssm get-parameter --name /saes/db/password --with-decryption --query Parameter.Value --output text --profile saes
# o en la consola: Systems Manager → Parameter Store → /saes/db/password → Mostrar
```
```bash
mariadb -h <endpoint> -u saes_app -p --ssl gc2      # tu esquema
# DBeaver / HeidiSQL / Workbench también sirven: activar "Use SSL".
```

## 5. Conectar GitHub Actions (despliegue automático)
1. **CloudFormation → Create stack → Upload** `infrastructure/bootstrap-oidc.yaml` → nombre `saes-bootstrap` → marcar *I acknowledge IAM*.
   > Si sale el error "provider already exists", la cuenta ya tiene el proveedor OIDC de GitHub; borra ese recurso del template y usa el ARN que ya existe.
2. En la pestaña **Outputs** copiar `DeployRoleArn`.
3. GitHub → repo → **Settings → Secrets and variables → Actions → Variables → New**: `AWS_DEPLOY_ROLE_ARN` = ese ARN. Hace falta ser admin del repo.
4. GitHub → **Actions → Deploy AWS → Run workflow**. Al terminar debe existir el stack `saes-dev` en CloudFormation.

## 6. Comprobar que todo funciona
```bash
aws cloudformation describe-stacks --stack-name saes-dev --profile saes \
  --query "Stacks[0].StackStatus"                                   # CREATE_COMPLETE / UPDATE_COMPLETE
```
Cuando un GC agregue su Lambda: CloudWatch → Log groups → `/aws/lambda/saes-dev-Gc<n>…` muestra sus logs.

Billing → **Free plan**: créditos cerca de $200 y **$0** en cargos.

## Qué NO crear (cobra aunque estemos en Free plan / gasta créditos rápido)
NAT Gateway · VPC endpoints · RDS Proxy · Secrets Manager (usar Parameter Store) · Multi-AZ · instancias más grandes que `micro` · Elastic IPs sin usar.
