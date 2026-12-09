# Crea el PRIMER Administrador del SAES (los demas se dan de alta con POST /api/v1/usuarios).
# Lo corre una sola vez un lider con AWS CLI configurado (perfil "saes").
#
#   .\services\gc-1-identidad\scripts\crear-primer-admin.ps1 -Nombre "Ana" -Apellidos "Lopez Ruiz"
#
# Numero de cuenta reservado: AAAA + 9 + 00000 (el contador de la Lambda empieza en 00001).
param(
  [Parameter(Mandatory = $true)][string]$Nombre,
  [Parameter(Mandatory = $true)][string]$Apellidos,
  [string]$Stack = 'saes-dev',
  [string]$Perfil = 'saes',
  [string]$Region = 'us-east-2'
)
$ErrorActionPreference = 'Stop'

$pool = aws cloudformation describe-stacks --stack-name $Stack --profile $Perfil --region $Region `
  --query "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue" --output text
if (-not $pool) { throw "No encontre el UserPoolId en el stack $Stack" }

$cuenta = "$((Get-Date).Year)900000"

# Contrasena temporal aleatoria: mayuscula, minuscula, numero y simbolo.
$bytes = [byte[]]::new(6)
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$temporal = 'Saes-' + (($bytes | ForEach-Object { $_.ToString('x2') }) -join '') + 'K7!'

aws cognito-idp admin-create-user --user-pool-id $pool --username $cuenta `
  --temporary-password $temporal --message-action SUPPRESS `
  --user-attributes Name=given_name,Value="$Nombre" Name=family_name,Value="$Apellidos" `
  --profile $Perfil --region $Region | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la cuenta.' }

aws cognito-idp admin-add-user-to-group --user-pool-id $pool --username $cuenta `
  --group-name Administrador --profile $Perfil --region $Region
if ($LASTEXITCODE -ne 0) { throw 'La cuenta se creo, pero no se pudo agregar al grupo Administrador.' }

Write-Host 'Administrador creado'
Write-Host "  Numero de cuenta:    $cuenta"
Write-Host "  Contrasena temporal: $temporal   (caduca en 7 dias)"
Write-Host 'En el primer ingreso el portal pedira la contrasena nueva.'
