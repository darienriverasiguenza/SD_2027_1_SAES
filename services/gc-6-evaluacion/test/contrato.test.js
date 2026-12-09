import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { listarOperaciones, buscarOperacion } from '../src/lib/contrato.js';
import { identidad } from '../src/lib/auth.js';
import { crearEvaluacionesService } from '../src/servicios/evaluaciones.js';
import { crearCalificacionesService } from '../src/servicios/calificaciones.js';
import { crearResultadosService } from '../src/servicios/resultados.js';

const servicios = {
  Evaluaciones: crearEvaluacionesService({}),
  Calificaciones: crearCalificacionesService({}),
  Resultados: crearResultadosService({}),
};

test('cada operación del contrato está implementada en exactamente un servicio', () => {
  const ops = listarOperaciones();
  assert.equal(ops.length, 11);
  for (const op of ops) {
    const donde = Object.entries(servicios).filter(([, s]) => typeof s[op.operationId] === 'function').map(([n]) => n);
    assert.equal(donde.length, 1, `${op.operationId} implementado en: ${donde.join(', ') || 'ninguno'}`);
  }
  const implementados = Object.values(servicios).flatMap((s) => Object.keys(s));
  assert.deepEqual(implementados.sort(), ops.map((o) => o.operationId).sort(), 'no hay métodos fuera del contrato');
});

test('los servicios siguen los tags del contrato (= clases del diagrama de clases)', () => {
  const contrato = JSON.parse(readFileSync(new URL('../contrato/GC-6_EvaluacionCalificaciones.json', import.meta.url)));
  for (const item of Object.values(contrato.paths)) {
    for (const [m, op] of Object.entries(item)) {
      if (m === 'parameters') continue;
      assert.equal(typeof servicios[op.tags[0]][op.operationId], 'function', `${op.operationId} debe ir en ${op.tags[0]}Service`);
    }
  }
});

test('la copia del contrato es igual a docs/contratos (si existe en esta rama)', (t) => {
  const docs = new URL('../../../docs/contratos/GC-6_EvaluacionCalificaciones.json', import.meta.url);
  if (!existsSync(docs)) return t.skip('docs/contratos no está en esta rama');
  const copia = new URL('../contrato/GC-6_EvaluacionCalificaciones.json', import.meta.url);
  assert.deepEqual(JSON.parse(readFileSync(copia)), JSON.parse(readFileSync(docs)));
});

test('busca la operación por routeKey de API Gateway', () => {
  assert.equal(buscarOperacion('PUT /api/v1/evaluaciones/{idEvaluacion}/calificaciones/{boleta}').operationId, 'asignarCalificacion');
  assert.equal(buscarOperacion('GET /api/v1/no-existe'), undefined);
});

test('identidad: grupos de Cognito como texto y scope M2M', () => {
  const ev = (claims) => ({ requestContext: { authorizer: { jwt: { claims } } } });
  assert.deepEqual(identidad(ev({ username: 'd1', 'cognito:groups': '[Docente Administrador]' })), { usuario: 'd1', roles: ['Docente', 'Administrador'] });
  assert.deepEqual(identidad(ev({ client_id: 'abc', scope: 'saes-api/servicio.gc2' })), { usuario: 'abc', roles: ['Servicio GC-2'] });
  assert.equal(identidad({ requestContext: {} }), null);
});
