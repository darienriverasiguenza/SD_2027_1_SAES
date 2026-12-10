// Funciones puras (sin React ni red) para poder probarlas con `npm test`.

export const MOTIVOS_ELEGIBILIDAD = {
  FUERA_DE_PERIODO: 'No estás dentro del periodo de inscripciones.',
  SIN_CITA: 'No tienes cita de reinscripción.',
  CITA_NO_VIGENTE: 'Tu cita de reinscripción no está vigente.',
  SITUACION_NO_PERMITE: 'Tu situación académica no permite inscribirte.',
};

// "1, 2 3" -> [1, 2, 3]. Devuelve null si algo no es un entero positivo.
export function leerIdsGrupo(texto) {
  const partes = String(texto ?? '').split(/[\s,]+/).filter(Boolean);
  if (partes.length === 0) return null;
  const ids = partes.map(Number);
  return ids.every((n) => Number.isInteger(n) && n > 0) ? [...new Set(ids)] : null;
}

// Cuerpo de error del contrato {codigo, mensaje, campos[]} -> líneas para mostrar al usuario.
export function lineasDeError(cuerpo, status) {
  if (!cuerpo || typeof cuerpo !== 'object' || !cuerpo.mensaje) {
    return [status === 401 ? 'Tu sesión expiró. Vuelve a iniciar sesión.' : `Error inesperado (${status}).`];
  }
  return [cuerpo.mensaje, ...(cuerpo.campos ?? []).map((c) => c.mensaje)];
}

// Misma selección (sin importar el orden) -> la validación previa sigue sirviendo para confirmar.
export function mismaSeleccion(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  const x = [...a].sort((m, n) => m - n);
  const y = [...b].sort((m, n) => m - n);
  return x.every((v, i) => v === y[i]);
}

// Los nombres de campo del contrato van sin acentos; aquí se ponen para mostrarlos.
const ACENTOS = {
  situacion: 'situación', telefono: 'teléfono', numero: 'número', codigo: 'código', calificacion: 'calificación',
  evaluacion: 'evaluación', correccion: 'corrección', descripcion: 'descripción', creditos: 'créditos',
  inscripcion: 'inscripción', reinscripcion: 'reinscripción', decision: 'decisión', sesion: 'sesión',
  alcaldia: 'alcaldía', ponderacion: 'ponderación', accion: 'acción', consolidacion: 'consolidación',
  publicacion: 'publicación', miercoles: 'miércoles', sabado: 'sábado', academica: 'académica', academico: 'académico',
};

// "claveMateria" -> "Clave materia", "numeroCuenta" -> "Número cuenta" (encabezados y etiquetas genéricas).
export function etiqueta(clave) {
  const t = clave.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(' ').map((w) => ACENTOS[w] ?? w).join(' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Fechas: una fecha sola ("2005-01-01") se muestra tal cual, sin hora ni zona horaria
// (new Date('2005-01-01') es medianoche UTC y en CDMX cae el día anterior).
export function textoFecha(valor) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return new Date(`${valor}T00:00:00Z`).toLocaleDateString('es-MX', { timeZone: 'UTC' });
  return new Date(valor).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
}

// Valor de una celda en texto: fechas legibles, listas unidas y objetos resumidos.
export function textoCelda(clave, valor) {
  if (valor == null || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) return valor.map((x) => textoCelda('', x)).join('; ') || '—';
  if (typeof valor === 'object') return Object.values(valor).filter((x) => x != null && x !== '').map((x) => textoCelda('', x)).join(' · ');
  if (/^fecha/i.test(clave) && !Number.isNaN(Date.parse(valor))) return textoFecha(String(valor));
  return String(valor);
}

// Tipos de campo que viajan como número (los catálogos que guardan un id numérico).
const NUMERICOS = ['number', 'grupo', 'docente', 'inscrito', 'evaluacion', 'solicitud', 'asignacion'];

// Valores del formulario (texto) -> tipos del contrato; los vacíos no se mandan.
export function convertir(campos, valores) {
  const r = {};
  for (const c of campos) {
    const v = valores[c.nombre];
    if (v == null || v === '') continue;
    r[c.nombre] = NUMERICOS.includes(c.tipo) ? Number(v) : v;
  }
  return r;
}

const DIAS = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
// "LUNES 07:00 08:30 A-101" (una sesión por línea) -> [{dia, horaInicio, horaFin, aula}].
export function leerSesiones(texto) {
  return String(texto ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((linea, i) => {
    const [dia, horaInicio, horaFin, ...aula] = linea.split(/\s+/);
    const hora = /^\d{2}:\d{2}$/;
    if (!DIAS.includes(dia?.toUpperCase()) || !hora.test(horaInicio) || !hora.test(horaFin) || !aula.length) {
      throw new Error(`Línea ${i + 1}: usa el formato "LUNES 07:00 08:30 A-101".`);
    }
    return { dia: dia.toUpperCase(), horaInicio, horaFin, aula: aula.join(' ') };
  });
}

// Oferta de GC-4 (materias con grupos y sesiones) -> una fila por grupo.
export function aplanarOferta(oferta) {
  return (oferta ?? []).flatMap((m) => (m.grupos ?? []).map((g) => ({
    id: g.id,
    materia: `${m.clave} · ${m.nombre}`,
    creditos: m.creditos,
    grupo: g.claveGrupo,
    disponibles: g.disponibles,
    cupoTotal: g.cupoTotal,
    claveMateria: m.clave,
    nombreMateria: m.nombre,
    sesiones: g.sesiones ?? [],
    horario: (g.sesiones ?? []).map((s) => `${s.dia.slice(0, 3)} ${s.horaInicio}-${s.horaFin} ${s.aula}`).join(', '),
  })));
}

export const DIAS_SEMANA = DIAS;
const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };

// Grupos con sesiones -> bloques para el horario semanal: columna del día y posición en minutos.
export function bloquesHorario(grupos) {
  return grupos.flatMap((g) => (g.sesiones ?? []).map((s) => ({
    id: g.id, titulo: g.titulo, subtitulo: g.subtitulo, aula: s.aula,
    dia: DIAS.indexOf(String(s.dia).toUpperCase()),
    inicio: minutos(s.horaInicio), fin: minutos(s.horaFin), texto: `${s.horaInicio}–${s.horaFin}`,
  }))).filter((b) => b.dia >= 0);
}

// Pares de grupos distintos con sesiones que se enciman el mismo día (aviso inmediato; GC-5 valida de verdad).
export function choques(grupos) {
  const b = bloquesHorario(grupos);
  const ids = new Set();
  for (let i = 0; i < b.length; i++) {
    for (let j = i + 1; j < b.length; j++) {
      const x = b[i]; const y = b[j];
      if (x.id !== y.id && x.dia === y.dia && x.inicio < y.fin && y.inicio < x.fin) { ids.add(x.id); ids.add(y.id); }
    }
  }
  return ids;
}
