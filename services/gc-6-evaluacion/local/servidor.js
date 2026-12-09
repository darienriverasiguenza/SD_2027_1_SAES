// Servidor de desarrollo: simula API Gateway HTTP + autorizador de Cognito para probar
// las tres Lambdas de GC-6 en tu máquina, con MariaDB local y GC-5 simulado.
// SOLO PARA DESARROLLO: la identidad se toma de encabezados, no de un token real.
//
//   docker run -d --name saes-mariadb -e MARIADB_ROOT_PASSWORD=local -e MARIADB_DATABASE=gc6 -p 3306:3306 mariadb:11.8
//   docker exec -i saes-mariadb mariadb -uroot -plocal < ../../database/001_gc6_evaluacion.sql
//   npm run local
//
//   curl -X POST localhost:3006/api/v1/evaluaciones -H "x-usuario: D0001" -H "x-grupos: Docente" \
//        -H "content-type: application/json" \
//        -d '{"idGrupo":10,"claveMateria":"C101","periodo":"2027-1","nombre":"Parcial 1","ponderacion":60}'
//
// Encabezados de identidad: x-usuario (username), x-grupos (Alumno,Docente,Administrador), x-scope (M2M)

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { listarOperaciones, PREFIJO } from '../src/lib/contrato.js';
import * as evaluaciones from '../src/handlers/evaluaciones.js';
import * as calificaciones from '../src/handlers/calificaciones.js';
import * as resultados from '../src/handlers/resultados.js';

// Como API Gateway: cada ruta va a la Lambda de su tag
const LAMBDAS = { Evaluaciones: evaluaciones.handler, Calificaciones: calificaciones.handler, Resultados: resultados.handler };

const env = process.env;
env.DB_HOST ??= '127.0.0.1';
env.DB_NAME ??= 'gc6';
env.DB_USER ??= 'root';
env.DB_PASSWORD ??= 'local';
env.DB_SSL ??= 'false';
env.GC5_INSCRITOS_JSON ??= fileURLToPath(new URL('./inscritos.json', import.meta.url));
const PUERTO = Number(env.PUERTO || 3006);

// Plantilla de ruta del contrato → expresión regular con nombres de parámetros
const rutas = listarOperaciones().map((op) => {
  const nombres = [];
  const patron = op.ruta.replace(/\{(\w+)\}/g, (_, n) => (nombres.push(n), '([^/]+)'));
  return { op, nombres, regex: new RegExp(`^${PREFIJO}${patron}$`) };
});

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PUERTO}`);
  let encontrada;
  for (const r of rutas) {
    const m = r.op.metodo === req.method && url.pathname.match(r.regex);
    if (m) encontrada = { ...r, valores: m.slice(1).map(decodeURIComponent) };
  }
  if (!encontrada) {
    res.writeHead(404, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ codigo: 'RUTA_NO_ENCONTRADA', mensaje: `${req.method} ${url.pathname}`, campos: [] }));
  }
  let body = '';
  for await (const parte of req) body += parte;

  const grupos = req.headers['x-grupos'];
  const scope = req.headers['x-scope'];
  const claims = grupos || scope
    ? { username: req.headers['x-usuario'], 'cognito:groups': grupos ? `[${grupos.split(',').join(' ')}]` : undefined, scope }
    : null;
  const evento = {
    version: '2.0',
    routeKey: `${req.method} ${PREFIJO}${encontrada.op.ruta}`,
    rawPath: url.pathname,
    pathParameters: Object.fromEntries(encontrada.nombres.map((n, i) => [n, encontrada.valores[i]])),
    queryStringParameters: url.searchParams.size ? Object.fromEntries(url.searchParams) : undefined,
    body: body || undefined,
    isBase64Encoded: false,
    requestContext: claims ? { authorizer: { jwt: { claims } } } : {},
  };
  const r = await LAMBDAS[encontrada.op.tag](evento);
  console.log(`${req.method} ${url.pathname} → Gc6${encontrada.op.tag}Function · ${encontrada.op.tag}Service.${encontrada.op.operationId} → ${r.statusCode}`);
  res.writeHead(r.statusCode, r.headers);
  res.end(r.body);
}).listen(PUERTO, () => console.log(`GC-6 local en http://localhost:${PUERTO}${PREFIJO} (identidad por encabezados, solo desarrollo)`));
