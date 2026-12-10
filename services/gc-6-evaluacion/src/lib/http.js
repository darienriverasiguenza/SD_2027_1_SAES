// Convierte un servicio (objeto { operationId: función }) en un handler de Lambda para
// API Gateway HTTP (payload 2.0). Por cada petición:
//   1. busca la operación del contrato por routeKey; si es de otra Lambda (otro tag) → 404
//   2. exige token (401) y que el rol esté en x-roles (403)
//   3. valida ruta, query y cuerpo contra el contrato (400)
//   4. llama al método del servicio y responde { status, cuerpo }

import { buscarOperacion, camposDeErrores, PREFIJO } from './contrato.js';
import { identidad } from './auth.js';
import { ErrorApi, datosInvalidos, noAutenticado, sinPermiso } from './errores.js';

const responder = (statusCode, cuerpo) => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: cuerpo === undefined ? '' : JSON.stringify(cuerpo),
});

// Códigos de error específicos del contrato para errores de validación de un campo
// (por defecto DATOS_INVALIDOS). Ej.: calificación fuera de rango → CALIFICACION_INVALIDA.
const CODIGO_POR_CAMPO = {
  asignarCalificacion: { calificacion: 'CALIFICACION_INVALIDA' },
};

function validar(op, entrada) {
  const campos = [];
  if (!op.validarRuta(entrada.ruta)) campos.push(...camposDeErrores(op.validarRuta.errors, 'ruta'));
  if (!op.validarQuery(entrada.query)) campos.push(...camposDeErrores(op.validarQuery.errors, 'query'));
  if (op.validarCuerpo) {
    if (entrada.cuerpo === undefined) campos.push({ campo: 'cuerpo', mensaje: 'Se requiere un cuerpo JSON.' });
    else if (!op.validarCuerpo(entrada.cuerpo)) campos.push(...camposDeErrores(op.validarCuerpo.errors, 'cuerpo'));
  }
  if (!campos.length) return;
  const especificos = CODIGO_POR_CAMPO[op.operationId] || {};
  const codigos = new Set(campos.map((c) => especificos[c.campo] || 'DATOS_INVALIDOS'));
  const codigo = codigos.size === 1 ? [...codigos][0] : 'DATOS_INVALIDOS';
  throw datosInvalidos('Hay campos con errores.', campos, codigo);
}

// URL base de la API por la que llegó la petición: la misma SaesApi donde están los demás GC.
// Se toma del evento y no del template porque una Lambda que referencia a SaesApi en sus
// variables crea una dependencia circular (la API también depende de la Lambda).
function urlApi(evento) {
  const dominio = evento.requestContext?.domainName;
  return dominio ? `https://${dominio}${PREFIJO}` : undefined;
}

function leerCuerpo(evento) {
  if (!evento.body) return undefined;
  const texto = evento.isBase64Encoded ? Buffer.from(evento.body, 'base64').toString('utf8') : evento.body;
  try {
    return JSON.parse(texto);
  } catch {
    throw datosInvalidos('El cuerpo no es JSON válido.', [{ campo: 'cuerpo', mensaje: 'JSON inválido' }]);
  }
}

// tag: clase de servicio que atiende esta Lambda (Evaluaciones, Calificaciones o Resultados).
export function crearHandler(obtenerServicio, { tag } = {}) {
  return async (evento) => {
    try {
      const op = buscarOperacion(evento.routeKey);
      if (!op || (tag && op.tag !== tag)) {
        return responder(404, { codigo: 'RUTA_NO_ENCONTRADA', mensaje: `Sin operación para ${evento.routeKey}`, campos: [] });
      }

      const quien = identidad(evento);
      if (!quien) throw noAutenticado();
      if (!quien.roles.some((r) => op.roles.includes(r))) throw sinPermiso();

      const entrada = {
        ruta: { ...(evento.pathParameters || {}) },
        query: { ...(evento.queryStringParameters || {}) },
        cuerpo: leerCuerpo(evento),
        // Para llamar a otros GC (p. ej. GC-5): misma API y mismo token del usuario
        llamada: { urlApi: urlApi(evento), token: evento.headers?.authorization },
      };
      validar(op, entrada); // con coerceTypes, ruta y query quedan con sus tipos del contrato

      const servicio = await obtenerServicio();
      const metodo = servicio[op.operationId];
      if (!metodo) throw new Error(`El servicio no implementa ${op.operationId}`);
      const { status, cuerpo } = await metodo(entrada, quien);
      return responder(status, cuerpo);
    } catch (e) {
      if (e instanceof ErrorApi) return responder(e.status, e.cuerpo());
      console.error(JSON.stringify({ nivel: 'error', ruta: evento?.routeKey, mensaje: e.message, pila: e.stack }));
      return responder(500, { codigo: 'ERROR_INTERNO', mensaje: 'Error interno.', campos: [] });
    }
  };
}
