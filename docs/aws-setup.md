# Configuración de AWS (una sola vez)

Objetivo: **$0 de gasto**. Todo usa el *Free plan* de AWS (cuentas nuevas desde julio 2025: 6 meses, hasta $200 USD en créditos, **sin cobros mientras no se cambie a Paid plan**).

> ⚠️ Nunca aceptes "Upgrade to Paid plan". Si se acaban los créditos o los 6 meses, la cuenta se pausa, pero no cobra.

## Estado actual (2026-12-07)

| Recurso | Valor |
|---|---|
| Cuenta del proyecto | `022444446525` ("Minimum Delightful Product"), Free plan hasta 2027-06-07 |
| Región | **us-east-2 (Ohio)**, la única permitida |
| Presupuesto | `saes-zero-spend` (alerta > $0.01) |
| Base de datos | `saes-db` · MariaDB 11.8 · db.t4g.micro · 20 GB · pública · SSL obligatorio (`require_secure_transport=1` por defecto) · **DETENIDA** |
| Endpoint BD | `saes-db.cpywao0qw5xh.us-east-2.rds.amazonaws.com:3306` · usuario `admin` |
| Security group | `default` (sg-0123145c2be5248e4) con 3306 abierto a 0.0.0.0/0 |
| Rol de despliegue GitHub | `arn:aws:iam::022444446525:role/saes-github-deploy` (stack `saes-bootstrap`) |

Pendiente: variable `AWS_DEPLOY_ROLE_ARN` en GitHub · `CREATE DATABASE saes` + usuario `saes_app` (la creación sencilla no crea la BD inicial) · parámetros `/saes/db/*` en Parameter Store · invitar al equipo desde settings.aws.com → Equipo.

**Encender/apagar la BD:** RDS → Bases de datos → `saes-db` → Acciones → *Iniciar* / *Detener temporalmente*. AWS la vuelve a encender sola a los 7 días.

## 1. Crear la cuenta (lo hace 1 persona: la "dueña" de la cuenta)
1. https://aws.amazon.com → **Create an AWS account** → elegir **Free plan**. Pide tarjeta y teléfono, solo para verificar.
2. Región de trabajo: **US East (Ohio) `us-east-2`** (arriba a la derecha en la consola).
   > La cuenta usa la nueva experiencia de AWS por **Proyectos** (settings.aws.com). El proyecto "Minimum Delightful Product" (cuenta 022444446525) **solo permite us-east-2**: en otra región salen errores de "explicit deny" o la pantalla "Complete your account setup". Entra siempre desde settings.aws.com → Proyectos → **Consola de AWS**.
3. Usuario root → **Security credentials → Assign MFA**. Después de esto, el root no se vuelve a usar.

## 2. Alerta de gasto
**Billing and Cost Management → Budgets → Create budget → Use a template → Zero spend budget**, con el correo del equipo. Llega un aviso en cuanto algo cueste $0.01.

## 3. Acceso para el equipo (IAM Identity Center, gratis)
1. **IAM Identity Center → Enable**.
2. **Permission sets**: crear `AdministratorAccess` (para la dueña) y `PowerUserAccess` (para el equipo).
3. **Groups**: crear `Admins` y `Devs`. **Users**: un usuario por integrante (les llega un correo).
4. **AWS accounts** → seleccionar la cuenta → asignar `Admins`→AdministratorAccess y `Devs`→PowerUserAccess.
5. Copiar el **AWS access portal URL** (`https://d-xxxx.awsapps.com/start`) y pasarlo al equipo.
6. Cada integrante, en su máquina:
   ```bash
   aws configure sso          # SSO start URL = el portal; región us-east-2; perfil: saes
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
| Additional config → Initial database name | `saes` |
| Backup retention | 1 día |
| ❌ Desmarcar | Performance Insights, Enhanced monitoring, Multi-AZ |

**Por qué es pública:** las Lambdas corren fuera de la VPC. Meterlas a la VPC obliga a usar NAT Gateway o VPC endpoints para llegar a SQS, y eso cobra (~$7–32 USD al mes).

Después de crearla:
1. **Security group `saes-db-sg` → Inbound**: MySQL/Aurora 3306 desde `0.0.0.0/0`. Las Lambdas no tienen una IP fija.
2. **Forzar SSL**: RDS → Parameter groups → Create (familia `mariadbXX.X`, nombre `saes-mariadb`) → editar `require_secure_transport = 1` → asignarlo a la instancia (*Modify*) → reiniciar.
3. **Usuario de la aplicación** (no usar `admin` en el código):
   ```sql
   CREATE USER 'saes_app'@'%' IDENTIFIED BY '<otra-contraseña-fuerte>' REQUIRE SSL;
   GRANT SELECT, INSERT, UPDATE, DELETE ON saes.* TO 'saes_app'@'%';
   ```
4. **Guardar datos de conexión** en *Systems Manager → Parameter Store* (Standard tier = gratis):
   | Nombre | Tipo | Valor |
   |---|---|---|
   | `/saes/db/host` | String | endpoint de RDS |
   | `/saes/db/name` | String | `saes` |
   | `/saes/db/user` | String | `saes_app` |
   | `/saes/db/password` | **SecureString** | contraseña de `saes_app` |

> 💡 **Ahorra créditos**: *Actions → Stop temporarily* cuando nadie esté trabajando. AWS la vuelve a encender sola a los 7 días.

### Conectarse desde tu máquina
```bash
mariadb -h <endpoint> -u admin -p --ssl saes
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
  --query "Stacks[0].Outputs"                                       # copia SaesQueueUrl
aws sqs send-message --queue-url <SaesQueueUrl> --message-body hola --profile saes
```
CloudWatch → Log groups → `/aws/lambda/saes-dev-HealthFunction-…` → debe aparecer `mensaje recibido: hola`.

Billing → **Free plan**: créditos cerca de $200 y **$0** en cargos.

## Qué NO crear (cobra aunque estemos en Free plan / gasta créditos rápido)
NAT Gateway · VPC endpoints · RDS Proxy · Secrets Manager (usar Parameter Store) · Multi-AZ · instancias más grandes que `micro` · Elastic IPs sin usar.
