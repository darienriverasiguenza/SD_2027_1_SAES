// GC-3 Gestión de docentes.
import { Bloque, PERIODO } from '../comunes.jsx';
import { ADMIN } from './roles.js';

const ESTATUS = ['ACTIVO', 'INACTIVO', 'LICENCIA'];
const ID = { nombre: 'id', etiqueta: 'Id', tipo: 'number', requerido: true };
const ASIGNACION = [
  { nombre: 'idDocente', etiqueta: 'Id docente', tipo: 'number', requerido: true },
  { nombre: 'claveMateria', etiqueta: 'Clave de materia', requerido: true },
  { nombre: 'idGrupo', etiqueta: 'Id grupo', tipo: 'number', requerido: true },
];
const sinId = ({ id, ...resto }) => resto;

export default [
  {
    id: 'docentes', titulo: 'Docentes', roles: [ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Lista de docentes" ruta={() => '/docentes'} auto
          campos={[{ nombre: 'estatus', tipo: 'select', opciones: ESTATUS }]} />
        <Bloque titulo="Actualizar docente" metodo="PUT" ruta={(v) => `/docentes/${v.id}`} cuerpo={sinId}
          campos={[{ ...ID, etiqueta: 'Id docente' }, { nombre: 'nombre', requerido: true }, { nombre: 'apellidos', requerido: true },
            { nombre: 'correo', requerido: true }, { nombre: 'estatus', tipo: 'select', opciones: ESTATUS, requerido: true }]} />
        <Bloque titulo="Carga académica" ruta={(v) => `/docentes/${v.id}/carga-academica`} query={({ periodo }) => ({ periodo })}
          campos={[{ ...ID, etiqueta: 'Id docente' }, { nombre: 'periodo', inicial: PERIODO }]} />
      </>
    ),
  },
  {
    id: 'asignaciones', titulo: 'Asignaciones', roles: [ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Buscar asignaciones" ruta={() => '/asignaciones'} campos={ASIGNACION.map((c) => ({ ...c, requerido: false }))} />
        <Bloque titulo="Asignar docente a materia y grupo" metodo="POST" ruta={() => '/asignaciones'} campos={ASIGNACION} boton="Asignar" />
        <Bloque titulo="Consultar asignación" ruta={(v) => `/asignaciones/${v.id}`} query={() => null} campos={[ID]} />
        <Bloque titulo="Modificar asignación" metodo="PUT" ruta={(v) => `/asignaciones/${v.id}`} cuerpo={sinId} campos={[ID, ...ASIGNACION]} />
      </>
    ),
  },
];
