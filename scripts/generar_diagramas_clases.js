#!/usr/bin/env node
// Genera los diagramas de clases (PlantUML) del mapa de servicios a partir de los
// contratos OpenAPI en docs/contratos/GC-N_*.json.
//
//   node scripts/generar_diagramas_clases.js
//
// Salida:
//   docs/MapaServicios/MapaServicios_Clases.puml   (todos los servicios, vista general)
//   docs/GC-N/GC-N_DiagramaClases.puml             (servicio + DTO de cada GC)
//
// No editar los .puml generados: cambiar el contrato JSON y volver a ejecutar.

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const DIR_CONTRATOS = path.join(RAIZ, 'docs', 'contratos');
const DIR_MAPA = path.join(RAIZ, 'docs', 'MapaServicios');

// Dependencias entre servicios (quién consume a quién). Se dibujan en la vista general.
const DEPENDENCIAS = [
  ['GC-2', 'GC-6', 'calificaciones del expediente'],
  ['GC-3', 'GC-4', 'grupo y horario de la asignación'],
  ['GC-5', 'GC-2', 'situación del alumno'],
  ['GC-5', 'GC-4', 'grupos, horarios y cupo'],
  ['GC-6', 'GC-5', 'inscritos del grupo'],
];

// Atributos de cada clase de servicio = sus dependencias. Toda clase de servicio tiene además
// su repositorio (acceso a su esquema de RDS). Clave: 'GC-N/Tag' del contrato.
const ATRIBUTOS = {
  'GC-1/Sesión': ['userPool: CognitoUserPool'],
  'GC-2/Expediente': ['clienteGC6: ClienteGC6Calificaciones', 'documentos: AlmacenS3'],
  'GC-3/Asignaciones': ['clienteGC4: ClienteGC4Oferta'],
  'GC-5/Elegibilidad': ['clienteGC2: ClienteGC2Alumnos', 'clienteGC4: ClienteGC4Oferta', 'clienteGC7: ClienteGC7Trayectoria', 'clienteGC10: ClienteGC10Periodos'],
  'GC-5/Inscripciones': ['elegibilidad: ElegibilidadService', 'clienteGC4: ClienteGC4Oferta'],
  'GC-5/Reinscripciones': ['elegibilidad: ElegibilidadService', 'clienteGC4: ClienteGC4Oferta', 'comprobantes: AlmacenS3'],
  'GC-5/Movimientos': ['elegibilidad: ElegibilidadService', 'clienteGC4: ClienteGC4Oferta'],
  'GC-6/Calificaciones': ['clienteGC5: ClienteGC5Inscripciones'],
};
const sinAcentos = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const pascal = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Plural español → singular para nombrar los DTO de listas (evaluaciones → Evaluacion)
const singular = (s) => (/(ion|or|al|el|il|ad)es$/.test(s) ? s.slice(0, -2) : s.replace(/s$/, ''));
const ENCABEZADO = '\' Archivo generado por scripts/generar_diagramas_clases.js — no editar a mano.\n';

function cargar(archivo) {
  const doc = JSON.parse(fs.readFileSync(path.join(DIR_CONTRATOS, archivo), 'utf8'));
  const get = (ref) => ref.replace(/^#\//, '').split('/').reduce((o, k) => o[k], doc);
  const deref = (x) => { let n = 0; while (x && x.$ref && n++ < 20) x = get(x.$ref); return x; };
  const nombreRef = (x) => (x && x.$ref ? x.$ref.split('/').pop() : null);
  return { doc, deref, nombreRef };
}

// ---------- Tipos ----------
function crearTipos({ deref, nombreRef }) {
  const dtos = new Map(); // nombre -> esquema (objeto con propiedades)
  const enums = new Map(); // nombre -> valores

  function esObjeto(s) { return s && (s.type === 'object' || s.properties || s.allOf || s.oneOf); }

  function tipo(schema, sugerido) {
    if (!schema) return 'void';
    const ref = nombreRef(schema);
    const s = deref(schema);
    if (s.oneOf) return s.oneOf.map((o, i) => tipo(o, `${sugerido}${i + 1}`)).join(' | ');
    if (s.enum) {
      const vals = s.enum.filter((v) => v !== null);
      if (ref) { enums.set(ref, vals); return ref + (s.nullable ? '?' : ''); }
      return vals.join('|');
    }
    if (s.type === 'array') return `List<${tipo(s.items, sugerido && singular(sugerido))}>`;
    if (esObjeto(s)) {
      let nombre = ref || sugerido || 'Objeto';
      // Un objeto anónimo no debe tomar el nombre de otro DTO distinto
      for (let n = 2; dtos.has(nombre) && dtos.get(nombre) !== s; n++) nombre = `${ref || sugerido}${n}`;
      if (!dtos.has(nombre)) { dtos.set(nombre, s); campos(s, nombre); }
      return nombre;
    }
    if (ref && !['Boleta', 'Periodo', 'Permiso', 'Nota'].includes(ref)) return ref;
    if (ref) return ref;
    switch (s.type) {
      case 'integer': return 'Long';
      case 'number': return 'Decimal';
      case 'boolean': return 'Boolean';
      case 'string':
        if (s.format === 'date') return 'Date';
        if (s.format === 'date-time') return 'DateTime';
        if (s.format === 'binary') return 'Archivo';
        return 'String';
      default: return 'Object';
    }
  }

  // Campos de primer nivel (aplana allOf). Los objetos anónimos anidados se nombran
  // con el DTO padre como prefijo (CalificacionMateria.evaluaciones → CalificacionMateriaEvaluacion).
  function campos(schema, padre = '') {
    const s = deref(schema);
    if (s.allOf) {
      const req = new Set();
      s.allOf.forEach((p) => (deref(p).required || []).forEach((r) => req.add(r)));
      const m = new Map();
      s.allOf.forEach((p) => campos(p, padre).forEach((c) => m.set(c.nombre, { ...c, req: c.req || req.has(c.nombre) })));
      return [...m.values()];
    }
    const req = new Set(s.required || []);
    return Object.entries(s.properties || {}).map(([k, v]) => ({
      nombre: k,
      tipo: tipo(v, padre + pascal(k)),
      req: req.has(k),
    }));
  }

  return { tipo, campos, dtos, enums };
}

// ---------- Operaciones ----------
function operaciones(ctx, tipos) {
  const { doc, deref } = ctx;
  const ops = [];
  for (const [ruta, item] of Object.entries(doc.paths)) {
    for (const [m, op] of Object.entries(item)) {
      if (m === 'parameters') continue;
      const params = [...(item.parameters || []), ...(op.parameters || [])].map(deref).map((p) => ({
        nombre: p.name,
        tipo: tipos.tipo(p.schema),
        req: !!p.required,
      }));
      const rb = op.requestBody && deref(op.requestBody).content?.['application/json']?.schema;
      if (rb) params.push({ nombre: 'cuerpo', tipo: tipos.tipo(rb, pascal(op.operationId) + 'Request'), req: true });
      const exitos = Object.keys(op.responses).filter((c) => c < '400').sort();
      const ok = exitos[0];
      const cont = deref(op.responses[ok])?.content || {};
      let ret = 'void';
      if (cont['application/pdf']) ret = 'Archivo';
      else if (cont['application/json']) ret = tipos.tipo(cont['application/json'].schema, pascal(op.operationId) + 'Response');
      ops.push({ metodo: m.toUpperCase(), ruta, id: op.operationId, tag: (op.tags || ['Servicio'])[0], roles: op['x-roles'] || [], params, ret, codigo: exitos.join('/') });
    }
  }
  return ops;
}

const firma = (o) => `${o.id}(${o.params.map((p) => `${p.nombre}${p.req ? '' : '?'}: ${p.tipo}`).join(', ')}): ${o.ret}`;
const alias = (s) => sinAcentos(s).replace(/[^A-Za-z0-9]/g, '');
const esquemaRds = (gc) => `"${gc.toLowerCase().replace('-', '')}"`;
const atributosServicio = (gc, tag) => [
  `-repositorio: ${alias(tag)}Repositorio`,
  ...(ATRIBUTOS[`${gc}/${tag}`] || []).map((a) => `-${a}`),
];

// ---------- Generación ----------
const archivos = fs.readdirSync(DIR_CONTRATOS).filter((f) => /^GC-\d+_.*\.json$/.test(f)).sort();
const general = [];

for (const archivo of archivos) {
  const gc = archivo.match(/GC-\d+/)[0];
  const ctx = cargar(archivo);
  const tipos = crearTipos(ctx);
  const ops = operaciones(ctx, tipos);
  const titulo = ctx.doc.info.title.replace(/^GC-\d+\s*·\s*/, '');
  general.push({ gc, titulo, ops });

  // Asegura que todos los DTO anidados estén registrados
  let antes = -1;
  while (antes !== tipos.dtos.size) { antes = tipos.dtos.size; [...tipos.dtos].forEach(([n, s]) => tipos.campos(s, n)); }

  const porTag = new Map();
  ops.forEach((o) => { if (!porTag.has(o.tag)) porTag.set(o.tag, []); porTag.get(o.tag).push(o); });

  let p = `@startuml\n${ENCABEZADO}!include ../estilo-clases.iuml\n\n`;
  p += `title ${gc}: ${titulo}\\n<size:11>Diagrama de clases · servicios y DTO · contrato /api/v1</size>\n\n`;
  p += `package "${gc} · Servicios (AWS Lambda)" <<Rectangle>> {\n`;
  for (const [tag, lista] of porTag) {
    const cls = `${alias(tag)}Service`;
    p += `  class ${cls} <<servicio>> {\n`;
    atributosServicio(gc, tag).forEach((a) => { p += `    ${a}\n`; });
    p += '    --\n';
    lista.forEach((o, i) => {
      if (i) p += '    ..\n';
      p += `    +${firma(o)}\n`;
      p += `    <size:9><color:#5B6B7F>${o.metodo} /api/v1${o.ruta} → ${o.codigo} · ${o.roles.join(', ')}</color></size>\n`;
    });
    p += '  }\n';
  }
  p += '}\n\n';

  const usados = new Set();
  p += `package "${gc} · DTO (JSON)" <<Rectangle>> {\n`;
  for (const [nombre, s] of tipos.dtos) {
    if (nombre === 'Error') continue;
    usados.add(nombre);
    p += `  class ${nombre} <<dto>> {\n`;
    tipos.campos(s, nombre).forEach((c) => { p +=`    ${c.nombre}${c.req ? '' : '?'}: ${c.tipo}\n`; });
    p += '  }\n';
  }
  for (const [nombre, vals] of tipos.enums) {
    p += `  enum ${nombre} {\n${vals.map((v) => `    ${v}`).join('\n')}\n  }\n`;
  }
  p += '}\n\n';

  // Relaciones: servicio -> DTO de entrada/salida; DTO -> DTO anidado
  const rel = new Set();
  const nombresEn = (t) => (t.match(/[A-Z][A-Za-z0-9]*/g) || []).filter((n) => usados.has(n) || tipos.enums.has(n));
  for (const [tag, lista] of porTag) {
    const cls = `${alias(tag)}Service`;
    // Servicio que usa a otro servicio del mismo GC (atributo de tipo XService)
    (ATRIBUTOS[`${gc}/${tag}`] || []).forEach((a) => {
      const t = a.split(': ')[1];
      if (t.endsWith('Service') && [...porTag.keys()].some((k) => `${alias(k)}Service` === t)) rel.add(`${cls} --> ${t} : usa`);
    });
    lista.forEach((o) => {
      [...o.params.map((x) => x.tipo), o.ret].flatMap(nombresEn).forEach((n) => rel.add(`${cls} ..> ${n}`));
    });
  }
  for (const [nombre, s] of tipos.dtos) {
    if (!usados.has(nombre)) continue;
    tipos.campos(s, nombre).forEach((c) => nombresEn(c.tipo).filter((n) => n !== nombre).forEach((n) => {
      rel.add(c.tipo.startsWith('List<') ? `${nombre} "1" *-- "0..*" ${n}` : `${nombre} --> ${n}`);
    }));
  }
  p += [...rel].join('\n') + '\n\n';
  p += `note as Errores\n  Todo error responde **Error** {codigo, mensaje, campos[]}\n  con 400, 401, 403, 404 o 409.\n  Un campo con **?** es opcional.\nend note\n@enduml\n`;

  fs.writeFileSync(path.join(RAIZ, 'docs', gc, `${gc}_DiagramaClases.puml`), p);
  console.log(`${gc}: ${ops.length} métodos, ${usados.size} DTO, ${tipos.enums.size} enums`);
}

// ---------- Vista general ----------
let g = `@startuml\n${ENCABEZADO}!include ../estilo-clases.iuml\n\n`;
g += 'title Mapa de servicios SAES · Diagrama de clases (vista general)\\n<size:11>Una clase de servicio por grupo de capacidades · atributos = dependencias (repositorios, clientes de otros GC, S3) · métodos = operaciones del contrato /api/v1</size>\n\n';
g += 'package "Tipos comunes" <<Rectangle>> {\n'
  + '  class Error <<dto>> {\n    codigo: String\n    mensaje: String\n    campos: List<CampoError>\n  }\n'
  + '  class CampoError <<dto>> {\n    campo: String\n    mensaje: String\n  }\n'
  + '  class Boleta <<dataType>> {\n    String /^\\d{10}$/\n  }\n'
  + '  class Periodo <<dataType>> {\n    String AAAA-N\n  }\n'
  + '  enum Rol {\n    Alumno\n    Docente\n    Administrador\n  }\n'
  + '  Error "1" *-- "0..*" CampoError\n}\n\n';
for (const { gc, titulo, ops } of general) {
  g += `class "${gc} ${titulo}" as ${alias(gc)} <<servicio>> {\n`;
  g += `  -esquemaRds: String = ${esquemaRds(gc)}\n`;
  const tags = [...new Set(ops.map((o) => o.tag))];
  const extra = new Set(tags.flatMap((t) => ATRIBUTOS[`${gc}/${t}`] || []).filter((a) => !a.includes('Service')));
  tags.forEach((t) => { g += `  -${sinAcentos(t).charAt(0).toLowerCase() + alias(t).slice(1)}: ${alias(t)}Repositorio\n`; });
  extra.forEach((a) => { g += `  -${a}\n`; });
  g += '  --\n';
  ops.forEach((o) => { g += `  +${firma(o)}\n`; });
  g += '}\n';
}
g += '\n';
DEPENDENCIAS.forEach(([a, b, txt]) => { g += `${alias(a)} ..> ${alias(b)} : ${txt}\n`; });
g += 'GC1 <.. GC2 : <<valida token>>\nGC1 <.. GC3\nGC1 <.. GC4\nGC1 <.. GC5\nGC1 <.. GC6\n';
g += '\nnote "Dependencias hacia GC-7 (trayectoria) y GC-10 (periodos):\\nver diagrama de componentes." as N1\n@enduml\n';
fs.mkdirSync(DIR_MAPA, { recursive: true });
fs.writeFileSync(path.join(DIR_MAPA, 'MapaServicios_Clases.puml'), g);
console.log('Vista general: MapaServicios_Clases.puml');
