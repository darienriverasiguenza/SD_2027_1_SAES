// Llamadas a GC-5: misma API Gateway por la que llegó la petición y token del usuario.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { crearHandler } from '../src/lib/http.js';
import { crearClienteGC5 } from '../src/clientes/gc5.js';
import { evento } from './apoyo.js';

const API = 'https://abc123.execute-api.us-east-2.amazonaws.com/api/v1';
const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

function sinConfiguracionLocal() {
  delete process.env.GC5_API_URL;
  delete process.env.GC5_INSCRITOS_JSON;
}

test('el handler pasa al servicio la URL de la API (domainName) y el token', async () => {
  let llamada;
  const lambda = crearHandler(
    () => ({
      cerrarActa: async (entrada) => {
        llamada = entrada.llamada;
        return { status: 200, cuerpo: {} };
      },
    }),
    { tag: 'Evaluaciones' },
  );
  const ev = evento('PATCH /api/v1/evaluaciones/{idEvaluacion}/acta', {
    grupos: ['Docente'],
    usuario: 'D0001',
    ruta: { idEvaluacion: '1' },
    cuerpo: { estado: 'CERRADA' },
  });
  ev.headers = { authorization: 'Bearer t' };
  ev.requestContext.domainName = 'abc123.execute-api.us-east-2.amazonaws.com';
  assert.equal((await lambda(ev)).statusCode, 200);
  assert.deepEqual(llamada, { urlApi: API, token: 'Bearer t' });
});

test('GC-5 se consulta en la misma API, con el token del usuario y solo inscripciones activas', async () => {
  sinConfiguracionLocal();
  let pedido;
  globalThis.fetch = async (url, opciones) => {
    pedido = { url: String(url), authorization: opciones.headers.authorization };
    return new Response(JSON.stringify([
      { idGrupo: 10, periodo: '2027-1', boleta: '2027630001', estado: 'ACTIVA' },
      { idGrupo: 10, periodo: '2027-1', boleta: '2027630002', estado: 'BAJA' },
    ]));
  };
  const inscritos = await crearClienteGC5().inscritosDelGrupo(10, '2027-1', { urlApi: API, token: 'Bearer t' });
  assert.equal(pedido.url, `${API}/inscripciones?idGrupo=10&periodo=2027-1`);
  assert.equal(pedido.authorization, 'Bearer t');
  assert.deepEqual(inscritos.map((i) => i.boleta), ['2027630001']);
});

test('sin URL de la API, GC-5 se reporta como no disponible (503)', async () => {
  sinConfiguracionLocal();
  await assert.rejects(crearClienteGC5().inscritosDelGrupo(10, '2027-1', {}), (e) => e.status === 503);
});
