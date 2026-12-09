// Conexión a MariaDB (RDS, esquema gc6). En AWS los datos salen de Parameter Store
// (/saes/db/host, /saes/db/user y /saes/db/password como SecureString); en local, de DB_*.
// La conexión se crea una vez por contenedor de Lambda y se reutiliza entre invocaciones.

import mysql from 'mysql2/promise';

let pool;

async function leerParametros(prefijo) {
  const { SSMClient, GetParametersCommand } = await import('@aws-sdk/client-ssm');
  const nombres = ['host', 'user', 'password'].map((n) => `${prefijo}/${n}`);
  const r = await new SSMClient({}).send(new GetParametersCommand({ Names: nombres, WithDecryption: true }));
  if (r.InvalidParameters?.length) throw new Error(`Faltan parámetros en Parameter Store: ${r.InvalidParameters.join(', ')}`);
  const valor = (n) => r.Parameters.find((p) => p.Name === `${prefijo}/${n}`).Value;
  return { host: valor('host'), user: valor('user'), password: valor('password') };
}

async function configuracion() {
  const e = process.env;
  const datos = e.DB_HOST
    ? { host: e.DB_HOST, user: e.DB_USER, password: e.DB_PASSWORD }
    : await leerParametros(e.DB_PARAM_PREFIX || '/saes/db');
  return {
    ...datos,
    database: e.DB_NAME || 'gc6', // cada GC trabaja solo en su esquema
    port: Number(e.DB_PORT || 3306),
    // RDS exige SSL (require_secure_transport=1); mysql2 trae los certificados de Amazon RDS
    ssl: e.DB_SSL === 'false' ? undefined : 'Amazon RDS',
    connectionLimit: 2,
    decimalNumbers: true,
    timezone: 'Z',
  };
}

export async function obtenerPool() {
  if (!pool) pool = mysql.createPool(await configuracion());
  return pool;
}

export async function cerrarPool() {
  if (pool) await pool.end();
  pool = undefined;
}
