// GC-6 se despliega como tres Lambdas, una por clase de servicio (tag del contrato).
// Estas pruebas revisan que el template, los handlers y el contrato coincidan.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { listarOperaciones, PREFIJO } from '../src/lib/contrato.js';
import { SERVICIOS, evento, leer } from './apoyo.js';

const TAGS = Object.keys(SERVICIOS);
const rutasDelTag = (tag) =>
  listarOperaciones().filter((o) => o.tag === tag).map((o) => `${o.metodo} ${PREFIJO}${o.ruta}`).sort();

test('template: cada Lambda de GC-6 tiene su handler y exactamente las rutas de su tag', (t) => {
  const archivo = new URL('../../../infrastructure/template.yaml', import.meta.url);
  if (!existsSync(archivo)) return t.skip('infrastructure/template.yaml no está en esta rama');
  const texto = readFileSync(archivo, 'utf8');
  const seccion = texto.slice(texto.indexOf('# --- GC-6'), texto.indexOf('\nOutputs:'));
  const funciones = {};
  let actual;
  for (const linea of seccion.split('\n')) {
    let m;
    if ((m = linea.match(/^ {2}(Gc6\w+Function):/))) funciones[(actual = m[1])] = { rutas: [] };
    else if ((m = linea.match(/Handler: src\/handlers\/(\w+)\.handler/))) funciones[actual].handler = m[1];
    else if ((m = linea.match(/Path: "?([^",]+)"?, Method: (\w+)/))) funciones[actual].rutas.push(`${m[2]} ${m[1]}`);
  }
  assert.deepEqual(Object.keys(funciones).sort(), TAGS.map((tag) => `Gc6${tag}Function`).sort());
  for (const tag of TAGS) {
    const f = funciones[`Gc6${tag}Function`];
    assert.equal(f.handler, tag.toLowerCase(), `Gc6${tag}Function debe usar src/handlers/${tag.toLowerCase()}.handler`);
    assert.deepEqual(f.rutas.sort(), rutasDelTag(tag), `rutas de Gc6${tag}Function`);
  }
});

for (const tag of TAGS) {
  test(`src/handlers/${tag.toLowerCase()}.js atiende solo las rutas de ${tag}`, async () => {
    const { handler } = await import(`../src/handlers/${tag.toLowerCase()}.js`);
    for (const op of listarOperaciones()) {
      const routeKey = `${op.metodo} ${PREFIJO}${op.ruta}`;
      // Sin token: sus rutas llegan hasta la revisión de identidad (401) sin tocar la BD;
      // las de otra Lambda se rechazan antes (404).
      const r = leer(await handler(evento(routeKey)));
      assert.equal(r.status, op.tag === tag ? 401 : 404, `${routeKey} en la Lambda de ${tag}`);
    }
  });
}

test('todos los validadores del contrato compilan (se compilan al primer uso)', () => {
  for (const op of listarOperaciones()) {
    assert.equal(typeof op.validarRuta, 'function', op.operationId);
    assert.equal(typeof op.validarQuery, 'function', op.operationId);
    assert.ok(op.validarCuerpo === null || typeof op.validarCuerpo === 'function', op.operationId);
    assert.equal(op.validarRuta, op.validarRuta, `${op.operationId}: se compila una sola vez`);
  }
});
