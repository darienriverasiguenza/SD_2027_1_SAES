// Carga el contrato OpenAPI de GC-6 y prepara, por operación, la validación de
// parámetros y cuerpo, y los roles permitidos (x-roles). El código no define rutas
// ni reglas de formato por su cuenta: todo sale de contrato/GC-6_EvaluacionCalificaciones.json.

import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const RUTA_CONTRATO = new URL('../../contrato/GC-6_EvaluacionCalificaciones.json', import.meta.url);
export const PREFIJO = '/api/v1';

const contrato = JSON.parse(readFileSync(RUTA_CONTRATO, 'utf8'));

// Ajv no conoce la raíz de un documento OpenAPI; se registra el contrato con $id
// y las referencias '#/components/...' se reescriben a 'contrato#/components/...'.
function crearAjv(opciones) {
  const ajv = new Ajv({ strict: false, allErrors: true, multipleOfPrecision: 6, ...opciones });
  addFormats(ajv);
  ajv.addSchema({ $id: 'contrato', components: contrato.components });
  return ajv;
}
const ajvParametros = crearAjv({ coerceTypes: true });
const ajvCuerpo = crearAjv({});

const reescribirRefs = (nodo) => {
  if (Array.isArray(nodo)) return nodo.map(reescribirRefs);
  if (nodo && typeof nodo === 'object') {
    return Object.fromEntries(
      Object.entries(nodo).map(([k, v]) => [
        k,
        k === '$ref' && typeof v === 'string' && v.startsWith('#/') ? `contrato${v}` : reescribirRefs(v),
      ]),
    );
  }
  return nodo;
};

const resolverParametro = (p) =>
  p.$ref ? p.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o[k], contrato) : p;

function esquemaParametros(parametros, ubicacion) {
  const lista = parametros.filter((p) => p.in === ubicacion);
  return {
    type: 'object',
    properties: Object.fromEntries(lista.map((p) => [p.name, reescribirRefs(p.schema)])),
    required: lista.filter((p) => p.required).map((p) => p.name),
  };
}

// Los validadores se compilan la primera vez que se usan: cada Lambda compila solo los de sus rutas.
const alUsar = (compilar) => {
  let validador;
  return () => (validador ??= compilar());
};

// Índice "MÉTODO /ruta" → operación
const operaciones = new Map();
for (const [ruta, item] of Object.entries(contrato.paths)) {
  for (const [metodo, op] of Object.entries(item)) {
    if (metodo === 'parameters') continue;
    const parametros = [...(item.parameters || []), ...(op.parameters || [])].map(resolverParametro);
    const cuerpo = op.requestBody?.content?.['application/json']?.schema;
    const validarRuta = alUsar(() => ajvParametros.compile(esquemaParametros(parametros, 'path')));
    const validarQuery = alUsar(() => ajvParametros.compile(esquemaParametros(parametros, 'query')));
    const validarCuerpo = cuerpo ? alUsar(() => ajvCuerpo.compile(reescribirRefs(cuerpo))) : () => null;
    operaciones.set(`${metodo.toUpperCase()} ${ruta}`, {
      operationId: op.operationId,
      tag: (op.tags || [])[0], // Evaluaciones | Calificaciones | Resultados → clase de servicio y Lambda
      metodo: metodo.toUpperCase(),
      ruta,
      roles: op['x-roles'] || [],
      get validarRuta() { return validarRuta(); },
      get validarQuery() { return validarQuery(); },
      get validarCuerpo() { return validarCuerpo(); },
    });
  }
}

export const listarOperaciones = () => [...operaciones.values()];

// Valida una respuesta contra el esquema del contrato (se usa en las pruebas).
// Devuelve la lista de errores; vacía si coincide o si la respuesta no tiene esquema JSON.
const validadoresRespuesta = new Map();
export function erroresDeRespuesta(operationId, status, cuerpo) {
  const clave = `${operationId} ${status}`;
  if (!validadoresRespuesta.has(clave)) {
    const op = Object.values(contrato.paths).flatMap((i) => Object.values(i)).find((o) => o.operationId === operationId);
    const esquema = op?.responses?.[status]?.content?.['application/json']?.schema;
    validadoresRespuesta.set(clave, esquema ? ajvCuerpo.compile(reescribirRefs(esquema)) : null);
  }
  const validar = validadoresRespuesta.get(clave);
  if (!validar || validar(cuerpo)) return [];
  return camposDeErrores(validar.errors, 'respuesta');
}

// routeKey de API Gateway HTTP: "PUT /api/v1/evaluaciones/{idEvaluacion}/calificaciones/{boleta}"
export function buscarOperacion(routeKey) {
  const [metodo, ruta = ''] = String(routeKey).split(' ');
  return operaciones.get(`${metodo} ${ruta.startsWith(PREFIJO) ? ruta.slice(PREFIJO.length) : ruta}`);
}

// Convierte los errores de Ajv al formato {campo, mensaje} del contrato
export function camposDeErrores(errores, siVacio) {
  return (errores || []).map((e) => {
    const campo = [e.instancePath.replace(/^\//, '').replace(/\//g, '.'), e.params?.missingProperty]
      .filter(Boolean)
      .join('.');
    return { campo: campo || siVacio, mensaje: e.message };
  });
}
