import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerIdsGrupo, lineasDeError, mismaSeleccion } from './logica.js';

test('leerIdsGrupo acepta comas y espacios y quita repetidos', () => {
  assert.deepEqual(leerIdsGrupo('1, 2 3,2'), [1, 2, 3]);
  assert.equal(leerIdsGrupo(''), null);
  assert.equal(leerIdsGrupo('1, x'), null);
  assert.equal(leerIdsGrupo('0'), null);
  assert.equal(leerIdsGrupo('1.5'), null);
});

test('lineasDeError usa mensaje y campos del contrato', () => {
  const cuerpo = { codigo: 'VALIDACION_FALLIDA', mensaje: 'La selección tiene 1 problema(s).',
    campos: [{ campo: 'grupos[3]', mensaje: 'El horario se cruza.' }] };
  assert.deepEqual(lineasDeError(cuerpo, 409), ['La selección tiene 1 problema(s).', 'El horario se cruza.']);
  assert.deepEqual(lineasDeError(null, 401), ['Tu sesión expiró. Vuelve a iniciar sesión.']);
  assert.deepEqual(lineasDeError({ message: 'Not Found' }, 404), ['Error inesperado (404).']);
});

test('mismaSeleccion ignora el orden', () => {
  assert.equal(mismaSeleccion([2, 1], [1, 2]), true);
  assert.equal(mismaSeleccion([1], [1, 2]), false);
  assert.equal(mismaSeleccion(null, [1]), false);
});
