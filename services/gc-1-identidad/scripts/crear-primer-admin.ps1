# Crea el PRIMER Administrador del SAES (las altas de alumnos las hace GC-2 con un Administrador).
# Lo corre una sola vez un lider con AWS CLI configurado (perfil "saes").
#
#   .\services\gc-1-identidad\scripts\crear-primer-admin.ps1 -Nombre "Ana" -Apellidos "Lopez Ruiz" -Correo "ana@ejemplo.com"
#
# Numero de cuenta: 10 digitos como la boleta de GC-2 -> AAAA + 99 + 0001.
# El correo queda verificado para que funcione "Olvide mi contrasena".
param(
  [Parameter(Mandatory = $true)][string]$Nombre,
  [Parameter(Mandatory = $true)][string]$Apellidos,
  [Parameter(Mandatory = $true)][string]$Correo,
  [string]$NumeroCuenta = "$((Get-Date).Year)990001",
  [string]$Stack = 'saes-dev',
  [string]$Perfil = 'saes',
  [string]$Region = 'us-east-2'
)
$ErrorActionPreference = 'Stop'

$pool = aws cloudformation describe-stacks --stack-name $Stack --profile $Perfil --region $Region `
  --query "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue" --output text
if (-not $pool) { throw "No encontre el UserPoolId en el stack $Stack" }

# Contrasena temporal aleatoria: mayuscula, minuscula, numero y simbolo.
$bytes = [byte[]]::new(6)
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$temporal = 'Saes-' + (($bytes | ForEach-Object { $_.ToString('x2') }) -join '') + 'K7!'

aws cognito-idp admin-create-user --user-pool-id $pool --username $NumeroCuenta `
  --temporary-password $temporal --message-action SUPPRESS `
  --user-attributes Name=given_name,Value="$Nombre" Name=family_name,Value="$Apellidos" `
                    Name=email,Value="$Correo" Name=email_verified,Value=true `
  --profile $Perfil --region $Region | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la cuenta.' }

aws cognito-idp admin-add-user-to-group --user-pool-id $pool --username $NumeroCuenta `
  --group-name Administrador --profile $Perfil --region $Region
if ($LASTEXITCODE -ne 0) { throw 'La cuenta se creo, pero no se pudo agregar al grupo Administrador.' }

Write-Host 'Administrador creado'
Write-Host "  Numero de cuenta:    $NumeroCuenta"
Write-Host "  Contrasena temporal: $temporal   (caduca en 7 dias)"
Write-Host 'En el primer ingreso (POST /api/v1/auth/login) se pedira la contrasena nueva.'
