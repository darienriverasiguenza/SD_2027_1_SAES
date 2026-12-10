// GC-1 Identidad y acceso.
import { Bloque } from '../comunes.jsx';
import { ADMIN, TODOS } from './roles.js';

export default [
  {
    id: 'sesion', titulo: 'Mi sesión', roles: TODOS,
    Pantalla: () => <Bloque titulo="Rol y permisos de mi cuenta" ruta={() => '/auth/me'} auto />,
  },
  {
    id: 'roles', titulo: 'Roles y permisos', roles: [ADMIN],
    Pantalla: () => <Bloque titulo="Roles del sistema" ruta={() => '/roles'} auto
      columnas={[['id', 'Rol'], ['descripcion'], ['permisos', 'Permisos', (r) => r.permisos.join(', ')]]} />,
  },
];
