// Corre cada ejemplo de events/ (uno por ruta del contrato) contra la Lambda, con datos
// de prueba en memoria, y revisa el código esperado y que la respuesta cumpla el contrato.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { crearHandler } from '../src/lib/http.js';
import { buscarOperacion, listarOperaciones, erroresDeRespuesta } from '../src/lib/contrato.js';
import { crearServicioGc6 } from '../src/handler.js';
import { crearRepositorioMemoria, crearGC5Falso, leer } from './apoyo.js';

const DIR = new URL('../events/', import.meta.url);
const ESPERADO = {
  registrar_evaluacion: 201,
  consultar_evaluaciones: 200,
  cerrar_acta: 200,
  consultar_lista_captura: 200,
  asignar_calificacion: 200,
  solicitar_correccion: 201,
  consultar_solicitudes_correccion: 200,
  resolver_correccion: 200,
  consolidar: 201,
  publicar_resultados: 200,
  consultar_calificaciones: 200,
};

// Datos de partida: acta 1 abierta (C101, grupo 10) con todos calificados; acta 2 cerrada
// (C102, grupo 11) con una solicitud de corrección pendiente; una consolidación sin publicar.
async function lambdaConDatos() {
  const inscritos = [10, 11].flatMap((idGrupo) =>
    ['2027630001', '2027630002'].map((boleta) => ({ idGrupo, periodo: '2027-1', boleta, nombreAlumno: `Alumno ${boleta}` })),
  );
  const repo = crearRepositorioMemoria();
  await repo.crearEvaluacion({ idGrupo: 10, claveMateria: 'C101', periodo: '2027-1', nombre: 'Parcial 1', ponderacion: 60 });
  await repo.crearEvaluacion({ idGrupo: 11, claveMateria: 'C102', periodo: '2027-1', nombre: 'Final', ponderacion: 100 });
  for (const [id, boleta, calificacion] of [[1, '2027630001', 8], [1, '2027630002', 7], [2, '2027630001', 6], [2, '2027630002', 5]]) {
    await repo.insertarCalificacion({ idEvaluacion: id, boleta, calificacion, modificadaPor: 'D0001' });
  }
  repo.tablas.evaluaciones[1].estadoActa = 'CERRADA';
  await repo.crearSolicitud({ idEvaluacion: 2, boleta: '2027630002', calificacionAnterior: 5, calificacionNueva: 6, motivo: 'Suma mal hecha', solicitadaPor: 'D0001' });
  await repo.crearConsolidacion({ periodo: '2027-1', claveMateria: 'C101', totalAlumnos: 2 }, []);
  return crearHandler(() => crearServicioGc6({ repo, gc5: crearGC5Falso(inscritos) }));
}

const archivos = readdirSync(DIR).filter((f) => f.endsWith('.json'));

test('hay un evento de ejemplo por cada ruta del contrato', () => {
  const rutas = new Set(archivos.map((f) => JSON.parse(readFileSync(new URL(f, DIR))).routeKey));
  const contrato = listarOperaciones().map((o) => `${o.metodo} /api/v1${o.ruta}`);
  assert.deepEqual([...rutas].sort(), contrato.sort());
});

for (const archivo of archivos) {
  const nombre = archivo.replace(/\.json$/, '');
  test(`events/${archivo}`, async () => {
    const evento = JSON.parse(readFileSync(new URL(archivo, DIR)));
    const r = leer(await (await lambdaConDatos())(evento));
    assert.equal(r.status, ESPERADO[nombre], JSON.stringify(r.cuerpo));
    const op = buscarOperacion(evento.routeKey);
    assert.deepEqual(erroresDeRespuesta(op.operationId, String(r.status), r.cuerpo), [], 'la respuesta no cumple el contrato');
  });
}
