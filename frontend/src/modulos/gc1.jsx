// GC-1 Identidad y acceso.
import { Bloque } from '../comunes.jsx';
import { ADMIN, TODOS } from './roles.js';

export default [
  {
    id: 'sesion', titulo: 'Mi sesión', roles: TODOS, descripcion: 'Tu rol y lo que puedes hacer en el portal.',
    Pantalla: () => <Bloque titulo="Rol y permisos de mi cuenta" ruta={() => '/auth/me'} auto />,
  },
  {
    id: 'roles', titulo: 'Roles y permisos', roles: [ADMIN], descripcion: 'Roles del sistema y sus permisos.',
    Pantalla: () => <Bloque titulo="Roles del sistema" ruta={() => '/roles'} auto
      columnas={[['id', 'Rol'], ['descripcion'], ['permisos', 'Permisos', (r) => r.permisos.join(', ')]]} />,
  },
];
