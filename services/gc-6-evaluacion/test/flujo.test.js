// Recorre el diagrama de secuencia de GC-6 completo a través de los handlers
// (validación del contrato + roles + servicios) con repositorio en memoria.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarOperacion, erroresDeRespuesta } from '../src/lib/contrato.js';
import { calcularResultados } from '../src/servicios/resultados.js';
import { crearRepositorioMemoria, crearGC3Falso, crearGC5Falso, crearLambdas, evento, leer } from './apoyo.js';

const respuestasRevisadas = new Set();
process.on('exit', () => console.log(`# respuestas validadas contra el contrato: ${respuestasRevisadas.size} combinaciones operación·código`));

const INSCRITOS = [
  { idGrupo: 10, periodo: '2027-1', boleta: '2027630001', nombreAlumno: 'Ana López' },
  { idGrupo: 10, periodo: '2027-1', boleta: '2027630002', nombreAlumno: 'Luis Pérez' },
];

function crearApi() {
  // Las tres Lambdas que se despliegan, compartiendo la misma base de datos (en memoria)
  const lambda = crearLambdas({ repo: crearRepositorioMemoria(), gc5: crearGC5Falso(INSCRITOS) });
  return async (routeKey, opciones) => {
    const op = buscarOperacion(routeKey);
    const r = leer(await lambda(evento(routeKey, opciones)));
    // Toda respuesta debe cumplir el esquema del contrato para su código (éxito o Error)
    const errores = erroresDeRespuesta(op.operationId, String(r.status), r.cuerpo);
    assert.deepEqual(errores, [], `${op.operationId} ${r.status} no cumple el contrato`);
    respuestasRevisadas.add(`${op.operationId} ${r.status}`);
    return r;
  };
}

const DOCENTE = { grupos: ['Docente'], usuario: 'D0001' };
const ADMIN = { grupos: ['Administrador'], usuario: 'A0001' };
const PUT_CALIF = 'PUT /api/v1/evaluaciones/{idEvaluacion}/calificaciones/{boleta}';
const calificar = (api, idEvaluacion, boleta, cuerpo) =>
  api(PUT_CALIF, { ...DOCENTE, ruta: { idEvaluacion: String(idEvaluacion), boleta }, cuerpo });

test('seguridad: sin token 401, rol no permitido 403', async () => {
  const api = crearApi();
  const cuerpo = { idGrupo: 10, claveMateria: 'C101', periodo: '2027-1', nombre: 'Parcial', ponderacion: 50 };
  assert.equal((await api('POST /api/v1/evaluaciones', { cuerpo })).status, 401);
  const r = await api('POST /api/v1/evaluaciones', { grupos: ['Alumno'], usuario: '2027630001', cuerpo });
  assert.equal(r.status, 403);
  assert.equal(r.cuerpo.codigo, 'SIN_PERMISO');
});

test('validación con el contrato: campos faltantes y calificación fuera de rango', async () => {
  const api = crearApi();
  const r = await api('POST /api/v1/evaluaciones', { ...DOCENTE, cuerpo: { idGrupo: 10, nombre: 'X' } });
  assert.equal(r.status, 400);
  assert.equal(r.cuerpo.codigo, 'DATOS_INVALIDOS');
  assert.deepEqual(r.cuerpo.campos.map((c) => c.campo).sort(), ['claveMateria', 'periodo', 'ponderacion']);

  const r2 = await calificar(api, 1, '2027630001', { calificacion: 11 });
  assert.equal(r2.status, 400);
  assert.equal(r2.cuerpo.codigo, 'CALIFICACION_INVALIDA');

  const r3 = await api('GET /api/v1/evaluaciones', { ...DOCENTE, query: { idGrupo: 'abc' } });
  assert.equal(r3.status, 400);
});

test('flujo completo del diagrama de secuencia de GC-6', async () => {
  const api = crearApi();
  const base = { idGrupo: 10, claveMateria: 'C101', periodo: '2027-1' };

  // 1. Registrar evaluaciones (60 + 40) y rechazar exceso de ponderación
  const e1 = await api('POST /api/v1/evaluaciones', { ...DOCENTE, cuerpo: { ...base, nombre: 'Parcial 1', ponderacion: 60 } });
  assert.equal(e1.status, 201);
  assert.equal(e1.cuerpo.estadoActa, 'ABIERTA');
  const e2 = await api('POST /api/v1/evaluaciones', { ...DOCENTE, cuerpo: { ...base, nombre: 'Proyecto', ponderacion: 40 } });
  const exceso = await api('POST /api/v1/evaluaciones', { ...DOCENTE, cuerpo: { ...base, nombre: 'Extra', ponderacion: 10 } });
  assert.equal(exceso.cuerpo.codigo, 'PONDERACION_EXCEDIDA');
  const id1 = e1.cuerpo.idEvaluacion;
  const id2 = e2.cuerpo.idEvaluacion;

  // 2. Consultar evaluaciones
  const lista = await api('GET /api/v1/evaluaciones', { ...DOCENTE, query: { idGrupo: '10', periodo: '2027-1' } });
  assert.equal(lista.cuerpo.length, 2);

  // 3. Lista de captura: inscritos de GC-5, sin calificación todavía
  const captura = await api('GET /api/v1/evaluaciones/{idEvaluacion}/calificaciones', { ...DOCENTE, ruta: { idEvaluacion: String(id1) } });
  assert.deepEqual(captura.cuerpo.map((c) => [c.boleta, c.calificacion]), [['2027630001', null], ['2027630002', null]]);

  // 4. Capturar (201), corregir sin motivo (400), corregir con motivo (200), alumno no inscrito (404)
  assert.equal((await calificar(api, id1, '2027630001', { calificacion: 8 })).status, 201);
  assert.equal((await calificar(api, id1, '2027630001', { calificacion: 9 })).cuerpo.codigo, 'MOTIVO_REQUERIDO');
  const corregida = await calificar(api, id1, '2027630001', { calificacion: 9, motivo: 'Error de captura' });
  assert.equal(corregida.status, 200);
  assert.equal(corregida.cuerpo.calificacion, 9);
  assert.equal((await calificar(api, id1, '2027639999', { calificacion: 7 })).cuerpo.codigo, 'ALUMNO_NO_INSCRITO');

  // 5. Cerrar acta: falta un alumno (409), luego se cierra (200) y ya no se puede capturar (409)
  const ACTA = 'PATCH /api/v1/evaluaciones/{idEvaluacion}/acta';
  const pendiente = await api(ACTA, { ...DOCENTE, ruta: { idEvaluacion: String(id1) }, cuerpo: { estado: 'CERRADA' } });
  assert.equal(pendiente.cuerpo.codigo, 'CALIFICACIONES_PENDIENTES');
  assert.deepEqual(pendiente.cuerpo.campos.map((c) => c.campo), ['2027630002']);
  await calificar(api, id1, '2027630002', { calificacion: 5 });
  assert.equal((await api(ACTA, { ...DOCENTE, ruta: { idEvaluacion: String(id1) }, cuerpo: { estado: 'CERRADA' } })).status, 200);
  assert.equal((await calificar(api, id1, '2027630002', { calificacion: 6, motivo: 'Revisión' })).cuerpo.codigo, 'ACTA_CERRADA');

  // 6. Corrección con acta cerrada: solicitar (201), duplicada (409), autorizar (200, cambia la calificación)
  const sol = await api('POST /api/v1/solicitudes-correccion', {
    ...DOCENTE,
    cuerpo: { idEvaluacion: id1, boleta: '2027630002', calificacionNueva: 6, motivo: 'Revisión de examen' },
  });
  assert.equal(sol.status, 201);
  assert.equal(sol.cuerpo.estado, 'PENDIENTE');
  assert.equal(sol.cuerpo.calificacionAnterior, 5);
  const dup = await api('POST /api/v1/solicitudes-correccion', {
    ...DOCENTE,
    cuerpo: { idEvaluacion: id1, boleta: '2027630002', calificacionNueva: 7, motivo: 'Otra vez' },
  });
  assert.equal(dup.cuerpo.codigo, 'SOLICITUD_DUPLICADA');
  const pendientes = await api('GET /api/v1/solicitudes-correccion', { ...ADMIN, query: { estado: 'PENDIENTE' } });
  assert.equal(pendientes.cuerpo.length, 1);
  const RESOLVER = 'PATCH /api/v1/solicitudes-correccion/{id}';
  const autorizada = await api(RESOLVER, { ...ADMIN, ruta: { id: String(sol.cuerpo.id) }, cuerpo: { decision: 'AUTORIZADA' } });
  assert.equal(autorizada.cuerpo.estado, 'AUTORIZADA');
  assert.equal((await api(RESOLVER, { ...ADMIN, ruta: { id: String(sol.cuerpo.id) }, cuerpo: { decision: 'RECHAZADA' } })).cuerpo.codigo, 'SOLICITUD_NO_PENDIENTE');
  // el docente no puede resolver
  assert.equal((await api(RESOLVER, { ...DOCENTE, ruta: { id: '1' }, cuerpo: { decision: 'AUTORIZADA' } })).status, 403);

  // 7. Consolidar: con acta abierta (409); se califica y cierra la segunda evaluación; consolidar (201)
  const CONS = 'POST /api/v1/consolidaciones';
  const abiertas = await api(CONS, { ...ADMIN, cuerpo: { periodo: '2027-1' } });
  assert.equal(abiertas.cuerpo.codigo, 'ACTAS_ABIERTAS');
  await calificar(api, id2, '2027630001', { calificacion: 10 });
  await calificar(api, id2, '2027630002', { calificacion: 4 });
  await api(ACTA, { ...DOCENTE, ruta: { idEvaluacion: String(id2) }, cuerpo: { estado: 'CERRADA' } });
  const cons = await api(CONS, { ...ADMIN, cuerpo: { periodo: '2027-1' } });
  assert.equal(cons.status, 201);
  assert.equal(cons.cuerpo.totalAlumnos, 2);

  // 9. Antes de publicar el alumno no ve nada
  const MIS = 'GET /api/v1/alumnos/{boleta}/calificaciones';
  const ana = { grupos: ['Alumno'], usuario: '2027630001' };
  assert.deepEqual((await api(MIS, { ...ana, ruta: { boleta: '2027630001' } })).cuerpo, []);

  // 8. Publicar (200) y no dos veces (409)
  const PUB = 'PATCH /api/v1/consolidaciones/{id}/publicacion';
  assert.equal((await api(PUB, { ...ADMIN, ruta: { id: String(cons.cuerpo.id) } })).cuerpo.estado, 'PUBLICADA');
  assert.equal((await api(PUB, { ...ADMIN, ruta: { id: String(cons.cuerpo.id) } })).cuerpo.codigo, 'YA_PUBLICADA');

  // 9. Consultar: Ana 9·0.6 + 10·0.4 = 9.4 aprobada; Luis 6·0.6 + 4·0.4 = 5.2 reprobada
  const propias = await api(MIS, { ...ana, ruta: { boleta: '2027630001' }, query: { periodo: '2027-1' } });
  assert.equal(propias.status, 200);
  assert.equal(propias.cuerpo[0].promedio, 9.4);
  assert.equal(propias.cuerpo[0].resultado, 'APROBADA');
  assert.equal(propias.cuerpo[0].evaluaciones.length, 2);
  assert.equal((await api(MIS, { ...ana, ruta: { boleta: '2027630002' } })).cuerpo.codigo, 'ALUMNO_NO_ENCONTRADO');
  const desdeGC2 = await api(MIS, { scope: 'saes-api/servicio.gc2', usuario: 'cliente-gc2', ruta: { boleta: '2027630002' } });
  assert.equal(desdeGC2.cuerpo[0].promedio, 5.2);
  assert.equal(desdeGC2.cuerpo[0].resultado, 'REPROBADA');
});

test('calcularResultados normaliza por la suma de ponderaciones del grupo', () => {
  const evals = [
    { idEvaluacion: 1, claveMateria: 'C1', idGrupo: 1, ponderacion: 30 },
    { idEvaluacion: 2, claveMateria: 'C1', idGrupo: 1, ponderacion: 30 },
  ];
  const r = calcularResultados(evals, [
    { idEvaluacion: 1, boleta: 'a', calificacion: 6 },
    { idEvaluacion: 2, boleta: 'a', calificacion: 7 },
  ]);
  assert.deepEqual(r, [{ boleta: 'a', claveMateria: 'C1', idGrupo: 1, promedio: 6.5, resultado: 'APROBADA' }]);
});

test('un docente solo trabaja con los grupos que GC-3 le asignó', async () => {
  const lambda = crearLambdas({
    repo: crearRepositorioMemoria(), gc5: crearGC5Falso(INSCRITOS), gc3: crearGC3Falso({ D0001: [10] }),
  });
  const api = async (routeKey, opciones) => leer(await lambda(evento(routeKey, opciones)));
  const nueva = (idGrupo) => ({ idGrupo, claveMateria: 'C101', periodo: '2027-1', nombre: 'Parcial', ponderacion: 50 });

  assert.equal((await api('POST /api/v1/evaluaciones', { ...DOCENTE, cuerpo: nueva(10) })).status, 201);
  const ajena = await api('POST /api/v1/evaluaciones', { ...DOCENTE, cuerpo: nueva(20) });
  assert.equal(ajena.status, 403);
  assert.equal(ajena.cuerpo.codigo, 'SIN_PERMISO');
  assert.equal((await api('GET /api/v1/evaluaciones', { ...DOCENTE, query: { idGrupo: '20' } })).status, 403);

  // El administrador sí registra en cualquier grupo; el docente no puede ver ni capturar esa evaluación.
  const deAdmin = await api('POST /api/v1/evaluaciones', { ...ADMIN, cuerpo: nueva(20) });
  assert.equal(deAdmin.status, 201);
  const id = String(deAdmin.cuerpo.idEvaluacion);
  assert.equal((await api('GET /api/v1/evaluaciones/{idEvaluacion}/calificaciones', { ...DOCENTE, ruta: { idEvaluacion: id } })).status, 403);
  assert.equal((await api(PUT_CALIF, { ...DOCENTE, ruta: { idEvaluacion: id, boleta: '2027630001' }, cuerpo: { calificacion: 8 } })).status, 403);
  assert.equal((await api('PATCH /api/v1/evaluaciones/{idEvaluacion}/acta', { ...DOCENTE, ruta: { idEvaluacion: id }, cuerpo: { estado: 'CERRADA' } })).status, 403);
});
