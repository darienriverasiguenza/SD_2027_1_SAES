// Al publicar resultados GC-6 manda el evento RESULTADOS_PUBLICADOS (SNS → cola SQS de GC-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearRepositorioMemoria } from './apoyo.js';
import { crearResultadosService } from '../src/servicios/resultados.js';

test('publicar resultados manda el evento con las boletas', async () => {
  const repo = crearRepositorioMemoria();
  await repo.crearConsolidacion({ periodo: '2027-1', claveMateria: 'C101', totalAlumnos: 2 }, [
    { boleta: '2027630002', claveMateria: 'C101', idGrupo: 1, promedio: 8, resultado: 'APROBADA' },
    { boleta: '2027630001', claveMateria: 'C101', idGrupo: 1, promedio: 5, resultado: 'REPROBADA' },
  ]);
  const enviados = [];
  const servicio = crearResultadosService({ repo, publicar: async (tipo, datos) => enviados.push({ tipo, ...datos }) });
  const r = await servicio.publicarResultados({ ruta: { id: 1 } });
  assert.equal(r.status, 200);
  assert.deepEqual(enviados, [{ tipo: 'RESULTADOS_PUBLICADOS', idConsolidacion: 1, periodo: '2027-1', claveMateria: 'C101', boletas: ['2027630001', '2027630002'] }]);
});

test('sin GC6_TOPIC_ARN no se publica nada', async () => {
  const { publicarEvento } = await import('../src/lib/eventos.js');
  delete process.env.GC6_TOPIC_ARN;
  assert.equal(await publicarEvento('X', {}), undefined);
});
