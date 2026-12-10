// Una Lambda por funcionalidad: cada handler atiende SOLO su operación y el template
// tiene una función por operación con la ruta del contrato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { OPERACIONES } from '../src/operaciones.mjs';

const template = readFileSync(new URL('../../../infrastructure/template.yaml', import.meta.url), 'utf8');
const seccionGc1 = template.slice(template.indexOf('# --- GC-1'), template.indexOf('# --- GC-2'));

// operación -> archivo del handler
const HANDLERS = {
  iniciarSesion: 'iniciar-sesion',
  establecerNuevaContrasena: 'nueva-contrasena',
  solicitarRecuperacion: 'solicitar-recuperacion',
  confirmarRecuperacion: 'confirmar-recuperacion',
  obtenerSesion: 'obtener-sesion',
  consultarRoles: 'consultar-roles',
};

test('hay un handler por cada operación', () => {
  assert.deepEqual(Object.keys(HANDLERS).sort(), Object.keys(OPERACIONES).sort());
  for (const [op, archivo] of Object.entries(HANDLERS)) {
    const ruta = new URL(`../src/handlers/${archivo}.mjs`, import.meta.url);
    assert.ok(existsSync(ruta), `falta src/handlers/${archivo}.mjs`);
    assert.ok(readFileSync(ruta, 'utf8').includes("ejecutar('" + op + "'"), `${archivo} no ejecuta ${op}`);
  }
});

test('el template tiene una Lambda por operación con su ruta y su handler', () => {
  const funciones = seccionGc1.match(/^ {2}Gc1\w+Function:/gm) ?? [];
  assert.equal(funciones.length, Object.keys(OPERACIONES).length);
  for (const [op, archivo] of Object.entries(HANDLERS)) {
    const [metodo, path] = OPERACIONES[op].ruta.split(' ');
    const bloque = seccionGc1.split(/\n\n/).find((b) => b.includes(`Handler: src/handlers/${archivo}.handler`));
    assert.ok(bloque, `no hay función con el handler ${archivo}`);
    assert.ok(bloque.includes(`Path: ${path},`) && bloque.includes(`Method: ${metodo}`), `ruta incorrecta en ${archivo}`);
    const publica = metodo === 'POST';
    assert.equal(bloque.includes('Authorizer: NONE'), publica, `${archivo}: Auth incorrecto`);
    assert.equal(bloque.includes('USER_POOL_CLIENT_ID'), publica, `${archivo}: variable del App Client`);
  }
  assert.ok(!/arm64/.test(seccionGc1), 'GC-1 debe compilar en x86_64');
});

test('los handlers con token responden solo su operación aunque llegue otra ruta', async () => {
  const claims = { username: '2026990001', 'cognito:groups': '[Administrador]' };
  const ev = { routeKey: 'GET /api/v1/roles', requestContext: { authorizer: { jwt: { claims } } } };
  const { handler: sesion } = await import('../src/handlers/obtener-sesion.mjs');
  const { handler: roles } = await import('../src/handlers/consultar-roles.mjs');
  const r1 = JSON.parse((await sesion(ev)).body);
  assert.equal(r1.rutaInicio, '/admin'); // obtenerSesion, no consultarRoles
  const r2 = await roles(ev);
  assert.equal(r2.statusCode, 200);
  assert.ok(Array.isArray(JSON.parse(r2.body)));
});
