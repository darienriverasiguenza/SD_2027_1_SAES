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

import { etiqueta, textoCelda, convertir, leerSesiones, aplanarOferta } from './logica.js';

test('etiqueta y textoCelda', () => {
  assert.equal(etiqueta('claveMateria'), 'Clave materia');
  assert.equal(textoCelda('x', null), '—');
  assert.equal(textoCelda('x', true), 'Sí');
  assert.equal(textoCelda('x', ['a', 'b']), 'a; b');
  assert.equal(textoCelda('x', { a: 'Z', b: null, c: 3 }), 'Z · 3');
});

test('convertir respeta tipos y omite vacíos', () => {
  const campos = [{ nombre: 'id', tipo: 'number' }, { nombre: 'motivo' }, { nombre: 'vacio' }];
  assert.deepEqual(convertir(campos, { id: '7', motivo: 'x', vacio: '' }), { id: 7, motivo: 'x' });
});

test('leerSesiones valida el formato', () => {
  assert.deepEqual(leerSesiones('lunes 07:00 08:30 A 101\n\n'),
    [{ dia: 'LUNES', horaInicio: '07:00', horaFin: '08:30', aula: 'A 101' }]);
  assert.throws(() => leerSesiones('DOMINGO 07:00 08:30 A'), /Línea 1/);
  assert.throws(() => leerSesiones('LUNES 7:00 08:30 A'), /Línea 1/);
});

test('aplanarOferta da una fila por grupo', () => {
  const filas = aplanarOferta([{ clave: 'M1', nombre: 'Cálculo', creditos: 8,
    grupos: [{ id: 3, claveGrupo: '1CV1', disponibles: 5, cupoTotal: 30,
      sesiones: [{ dia: 'LUNES', horaInicio: '07:00', horaFin: '08:30', aula: 'A1' }] }] }]);
  assert.deepEqual(filas, [{ id: 3, materia: 'M1 · Cálculo', creditos: 8, grupo: '1CV1', disponibles: 5,
    cupoTotal: 30, horario: 'LUN 07:00-08:30 A1' }]);
});
