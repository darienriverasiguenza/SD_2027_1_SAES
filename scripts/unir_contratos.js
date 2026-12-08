#!/usr/bin/env node
// Une los contratos OpenAPI de cada GC (docs/contratos/GC-N_*.json) en un solo archivo:
//   docs/contratos/SAES_API.json
//
//   node scripts/unir_contratos.js
//
// - Las rutas se copian tal cual (no puede haber rutas repetidas entre GC).
// - Los tags se prefijan con el GC ("GC-2 · Alumnos") y se agrupan con x-tagGroups.
// - Los componentes con el mismo nombre deben ser idénticos; si difieren, el script falla
//   para que el conflicto se resuelva en los contratos (no se renombra en silencio).

const fs = require('fs');
const path = require('path');

const DIR = path.resolve(__dirname, '..', 'docs', 'contratos');
const SALIDA = path.join(DIR, 'SAES_API.json');
const archivos = fs.readdirSync(DIR).filter((f) => /^GC-\d+_.*\.json$/.test(f)).sort();

const api = {
  openapi: '3.0.3',
  info: {
    title: 'SAES · API REST',
    version: '2.0.0',
    description: [
      'Contrato unificado de los grupos de capacidades del SAES. Generado con `node scripts/unir_contratos.js`',
      'a partir de `docs/contratos/GC-N_*.json`; no editar a mano.',
      '',
      '- Prefijo: `/api/v1`. JSON en `camelCase`. Alumno identificado con `{boleta}`.',
      '- Seguridad: `Authorization: Bearer <Access Token>` de Amazon Cognito.',
      '- `x-roles` en cada operación: grupos de Cognito (o servicio) que pueden llamarla.',
      '- Todo error regresa `{codigo, mensaje, campos[]}`.',
    ].join('\n'),
  },
  servers: [{ url: '/api/v1' }],
  security: [{ cognito: [] }],
  tags: [],
  'x-tagGroups': [],
  paths: {},
  components: {},
};

const errores = [];
for (const archivo of archivos) {
  const doc = JSON.parse(fs.readFileSync(path.join(DIR, archivo), 'utf8'));
  const gc = archivo.match(/GC-\d+/)[0];
  const titulo = doc.info.title;
  const prefijo = (t) => `${gc} · ${t}`;

  // Tags
  const tagsGc = [];
  for (const t of doc.tags || []) {
    api.tags.push({ ...t, name: prefijo(t.name) });
    tagsGc.push(prefijo(t.name));
  }
  // Rutas
  for (const [ruta, item] of Object.entries(doc.paths)) {
    if (api.paths[ruta]) { errores.push(`Ruta repetida ${ruta} (${gc})`); continue; }
    const copia = JSON.parse(JSON.stringify(item));
    for (const [m, op] of Object.entries(copia)) {
      if (m === 'parameters') continue;
      op.tags = (op.tags || []).map((t) => {
        const n = prefijo(t);
        if (!tagsGc.includes(n)) { tagsGc.push(n); api.tags.push({ name: n }); }
        return n;
      });
      op['x-gc'] = gc;
    }
    api.paths[ruta] = copia;
  }
  api['x-tagGroups'].push({ name: titulo, tags: tagsGc });

  // Componentes
  for (const [tipo, mapa] of Object.entries(doc.components || {})) {
    api.components[tipo] = api.components[tipo] || {};
    for (const [nombre, valor] of Object.entries(mapa)) {
      const previo = api.components[tipo][nombre];
      if (previo && JSON.stringify(previo) !== JSON.stringify(valor)) {
        errores.push(`Componente ${tipo}.${nombre} distinto en ${gc}`);
      } else {
        api.components[tipo][nombre] = valor;
      }
    }
  }
}

if (errores.length) {
  console.error('No se pudo unir:\n  ' + errores.join('\n  '));
  process.exit(1);
}

// Ordena componentes para que el archivo sea estable entre ejecuciones
for (const tipo of Object.keys(api.components)) {
  api.components[tipo] = Object.fromEntries(Object.entries(api.components[tipo]).sort(([a], [b]) => a.localeCompare(b)));
}
fs.writeFileSync(SALIDA, JSON.stringify(api, null, 2) + '\n');
const ops = Object.values(api.paths).reduce((n, i) => n + Object.keys(i).filter((k) => k !== 'parameters').length, 0);
console.log(`SAES_API.json: ${archivos.length} contratos, ${Object.keys(api.paths).length} rutas, ${ops} operaciones, ${Object.keys(api.components.schemas || {}).length} esquemas`);
