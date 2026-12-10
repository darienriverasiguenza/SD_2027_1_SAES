// Utilidades de prueba: repositorio en memoria (misma interfaz que repositorio/mariadb.js),
// cliente GC-5 falso, las tres Lambdas de GC-6 y constructor de eventos de API Gateway HTTP (payload 2.0).

import { crearHandler } from '../src/lib/http.js';
import { buscarOperacion } from '../src/lib/contrato.js';
import { crearEvaluacionesService } from '../src/servicios/evaluaciones.js';
import { crearCalificacionesService } from '../src/servicios/calificaciones.js';
import { crearResultadosService } from '../src/servicios/resultados.js';

// Clase de servicio de cada Lambda (= tag del contrato), igual que en src/handlers/
export const SERVICIOS = {
  Evaluaciones: crearEvaluacionesService,
  Calificaciones: crearCalificacionesService,
  Resultados: crearResultadosService,
};

// Las tres Lambdas con las mismas dependencias en memoria. Cada evento va a la Lambda de su
// tag, como lo hace API Gateway con las rutas del template.
export function crearLambdas(deps) {
  deps = { gc3: crearGC3Falso(null), ...deps };
  const lambdas = Object.fromEntries(
    Object.entries(SERVICIOS).map(([tag, crear]) => {
      const servicio = crear(deps);
      return [tag, crearHandler(() => servicio, { tag })];
    }),
  );
  return (evento) => lambdas[buscarOperacion(evento.routeKey)?.tag ?? 'Evaluaciones'](evento);
}

export function crearRepositorioMemoria() {
  const t = { evaluaciones: [], calificaciones: [], solicitudes: [], consolidaciones: [], resultados: [] };
  const ahora = () => new Date('2027-03-01T10:00:00Z');
  const copia = (x) => (x ? structuredClone(x) : null);
  return {
    tablas: t,
    async transaccion(fn) {
      return fn(this);
    },
    async crearEvaluacion(e) {
      const nueva = {
        idEvaluacion: t.evaluaciones.length + 1,
        estadoActa: 'ABIERTA',
        idGrupo: e.idGrupo,
        claveMateria: e.claveMateria,
        periodo: e.periodo,
        nombre: e.nombre,
        ponderacion: e.ponderacion,
      };
      t.evaluaciones.push(nueva);
      return copia(nueva);
    },
    async obtenerEvaluacion(id) {
      return copia(t.evaluaciones.find((e) => e.idEvaluacion === id));
    },
    async listarEvaluaciones({ idGrupo, periodo }) {
      return t.evaluaciones.filter((e) => e.idGrupo === idGrupo && (!periodo || e.periodo === periodo)).map(copia);
    },
    async sumaPonderacion({ idGrupo, claveMateria, periodo }) {
      return t.evaluaciones
        .filter((e) => e.idGrupo === idGrupo && e.claveMateria === claveMateria && e.periodo === periodo)
        .reduce((s, e) => s + e.ponderacion, 0);
    },
    async cerrarActa(id) {
      t.evaluaciones.find((e) => e.idEvaluacion === id).estadoActa = 'CERRADA';
      return this.obtenerEvaluacion(id);
    },
    async evaluacionesDelAlcance({ periodo, claveMateria }) {
      return t.evaluaciones.filter((e) => e.periodo === periodo && (!claveMateria || e.claveMateria === claveMateria)).map(copia);
    },
    async calificacionesDeEvaluacion(id) {
      return t.calificaciones.filter((c) => c.idEvaluacion === id).map(copia);
    },
    async calificacionesDeEvaluaciones(ids) {
      return t.calificaciones.filter((c) => ids.includes(c.idEvaluacion)).map(copia);
    },
    async obtenerCalificacion(idEvaluacion, boleta) {
      return copia(t.calificaciones.find((c) => c.idEvaluacion === idEvaluacion && c.boleta === boleta));
    },
    async insertarCalificacion(c) {
      t.calificaciones.push({ ...c, motivo: null, fechaRegistro: ahora() });
      return this.obtenerCalificacion(c.idEvaluacion, c.boleta);
    },
    async actualizarCalificacion(c) {
      Object.assign(t.calificaciones.find((x) => x.idEvaluacion === c.idEvaluacion && x.boleta === c.boleta), c);
      return this.obtenerCalificacion(c.idEvaluacion, c.boleta);
    },
    async crearSolicitud(s) {
      const nueva = { id: t.solicitudes.length + 1, ...s, estado: 'PENDIENTE', observaciones: null, resueltaPor: null };
      t.solicitudes.push(nueva);
      return copia(nueva);
    },
    async obtenerSolicitud(id) {
      return copia(t.solicitudes.find((s) => s.id === id));
    },
    async solicitudPendiente(idEvaluacion, boleta) {
      return copia(t.solicitudes.find((s) => s.idEvaluacion === idEvaluacion && s.boleta === boleta && s.estado === 'PENDIENTE'));
    },
    async listarSolicitudes({ estado, solicitadaPor }) {
      return t.solicitudes.filter((s) => (!estado || s.estado === estado) && (!solicitadaPor || s.solicitadaPor === solicitadaPor)).map(copia);
    },
    async resolverSolicitud({ id, estado, observaciones, resueltaPor }) {
      Object.assign(t.solicitudes.find((s) => s.id === id), { estado, observaciones: observaciones ?? null, resueltaPor });
      return this.obtenerSolicitud(id);
    },
    async crearConsolidacion({ periodo, claveMateria, totalAlumnos }, resultados) {
      const nueva = { id: t.consolidaciones.length + 1, periodo, claveMateria: claveMateria ?? null, estado: 'CONSOLIDADA', fecha: ahora(), totalAlumnos };
      t.consolidaciones.push(nueva);
      resultados.forEach((r) => t.resultados.push({ ...r, idConsolidacion: nueva.id }));
      return copia(nueva);
    },
    async obtenerConsolidacion(id) {
      return copia(t.consolidaciones.find((c) => c.id === id));
    },
    async publicarConsolidacion(id) {
      t.consolidaciones.find((c) => c.id === id).estado = 'PUBLICADA';
      return this.obtenerConsolidacion(id);
    },
    async boletasDeConsolidacion(id) {
      return [...new Set(t.resultados.filter((r) => r.idConsolidacion === id).map((r) => r.boleta))].sort();
    },
    async resultadosPublicados({ boleta, periodo }) {
      const publicadas = t.consolidaciones.filter((c) => c.estado === 'PUBLICADA' && (!periodo || c.periodo === periodo));
      const ultimo = new Map();
      for (const c of publicadas) {
        for (const r of t.resultados.filter((x) => x.idConsolidacion === c.id && x.boleta === boleta)) {
          ultimo.set(`${c.periodo}|${r.claveMateria}`, { ...r, periodo: c.periodo });
        }
      }
      return [...ultimo.values()].map(({ claveMateria, idGrupo, periodo: p, promedio, resultado }) => ({ claveMateria, idGrupo, periodo: p, promedio, resultado }));
    },
    async detalleAlumno({ boleta, idGrupo, claveMateria, periodo }) {
      return t.evaluaciones
        .filter((e) => e.idGrupo === idGrupo && e.claveMateria === claveMateria && e.periodo === periodo)
        .flatMap((e) => {
          const c = t.calificaciones.find((x) => x.idEvaluacion === e.idEvaluacion && x.boleta === boleta);
          return c ? [{ nombre: e.nombre, ponderacion: e.ponderacion, calificacion: c.calificacion }] : [];
        });
    },
  };
}

export function crearGC5Falso(inscritos) {
  return {
    async inscritosDelGrupo(idGrupo, periodo) {
      return inscritos.filter((i) => i.idGrupo === idGrupo && i.periodo === periodo);
    },
  };
}

// Cliente GC-3 falso: asignaciones = {usuario: [idGrupo...]}; null = todo docente tiene todos los grupos.
export function crearGC3Falso(asignaciones) {
  return {
    async gruposDelDocente(usuario) {
      return asignaciones ? new Set(asignaciones[usuario] ?? []) : { has: () => true };
    },
  };
}

// Evento de API Gateway HTTP como lo entrega el autorizador JWT de Cognito
export function evento(routeKey, { grupos, usuario, scope, ruta, query, cuerpo } = {}) {
  const claims = grupos || scope ? { username: usuario, 'cognito:groups': grupos ? `[${grupos.join(' ')}]` : undefined, scope } : null;
  return {
    version: '2.0',
    routeKey,
    pathParameters: ruta,
    queryStringParameters: query,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    isBase64Encoded: false,
    requestContext: claims ? { authorizer: { jwt: { claims } } } : {},
  };
}

export const leer = (respuesta) => ({ status: respuesta.statusCode, cuerpo: respuesta.body ? JSON.parse(respuesta.body) : undefined });
