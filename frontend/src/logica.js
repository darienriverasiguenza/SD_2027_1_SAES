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
