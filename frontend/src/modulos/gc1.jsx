// GC-1 Identidad y acceso.
import { Bloque } from '../comunes.jsx';
import { etiqueta } from '../logica.js';
import { ADMIN, TODOS } from './roles.js';

// "oferta:leer" -> "Oferta: consultar" (agrupado por recurso) para que se lea en lenguaje común.
const ACCIONES = { leer: 'consultar', escribir: 'modificar', administrar: 'administrar' };
export function textoPermisos(permisos = []) {
  const porRecurso = {};
  for (const p of permisos) {
    const [recurso, accion] = p.split(':');
    (porRecurso[recurso] ??= []).push(ACCIONES[accion] ?? accion);
  }
  return Object.entries(porRecurso).map(([r, a]) => `${etiqueta(r)}: ${a.join(', ')}`);
}

const VistaSesion = (d) => (
  <dl className="detalle">
    <div><dt>Rol</dt><dd>{d.rol}</dd></div>
    <div><dt>Usuario</dt><dd>{d.numeroCuenta ?? '—'}</dd></div>
    <div className="ancho"><dt>Lo que puedes hacer</dt><dd><ul>{textoPermisos(d.permisos).map((t) => <li key={t}>{t}</li>)}</ul></dd></div>
  </dl>
);

export default [
  {
    id: 'sesion', titulo: 'Mi sesión', roles: TODOS, descripcion: 'Tu rol y lo que puedes hacer en el portal.',
    Pantalla: () => <Bloque titulo="Rol y permisos de mi cuenta" ruta={() => '/auth/me'} auto vista={VistaSesion} />,
  },
  {
    id: 'roles', titulo: 'Roles y permisos', roles: [ADMIN], descripcion: 'Roles del sistema y sus permisos.',
    Pantalla: () => <Bloque titulo="Roles del sistema" ruta={() => '/roles'} auto
      columnas={[['id', 'Rol'], ['descripcion'], ['permisos', 'Permisos', (r) => textoPermisos(r.permisos).join(' · ')]]} />,
  },
];
