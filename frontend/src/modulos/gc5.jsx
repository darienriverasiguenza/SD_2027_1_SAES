// GC-5 Inscripciones.
import { Bloque, PERIODO } from '../comunes.jsx';
import Inscripcion from './Inscripcion.jsx';
import MisInscripciones from './MisInscripciones.jsx';
import { ADMIN, ALUMNO, BOLETA, DOCENTE, fijosAlumno } from './roles.js';

const TIPOS = ['ALTA', 'CAMBIO', 'BAJA'];
const ID = { nombre: 'id', etiqueta: 'Id del movimiento', tipo: 'number', requerido: true };

export default [
  { id: 'inscripcion', titulo: 'Inscripción', roles: [ALUMNO, ADMIN], Pantalla: (p) => <Inscripcion {...p} tipo="INSCRIPCION" /> },
  { id: 'reinscripcion', titulo: 'Reinscripción', roles: [ALUMNO, ADMIN], Pantalla: (p) => <Inscripcion {...p} tipo="REINSCRIPCION" /> },
  { id: 'mis-inscripciones', titulo: 'Mis inscripciones', roles: [ALUMNO, ADMIN], Pantalla: MisInscripciones },
  {
    id: 'movimientos', titulo: 'Altas, cambios y bajas', roles: [ALUMNO, ADMIN],
    Pantalla: ({ usuario, esAdmin }) => (
      <>
        <Bloque titulo="Solicitar alta, cambio o baja" metodo="POST" ruta={() => '/movimientos-academicos'} boton="Solicitar"
          fijos={fijosAlumno(usuario, esAdmin)}
          campos={[BOLETA, { nombre: 'tipo', tipo: 'select', opciones: TIPOS, requerido: true },
            { nombre: 'idGrupo', etiqueta: 'Id grupo (alta o cambio)', tipo: 'number' },
            { nombre: 'idGrupoAnterior', etiqueta: 'Id grupo anterior (cambio o baja)', tipo: 'number' },
            { nombre: 'tipoBaja', etiqueta: 'Tipo de baja', tipo: 'select', opciones: ['PARCIAL', 'TEMPORAL', 'DEFINITIVA'] },
            { nombre: 'motivo' }]}
          cuerpo={({ boleta, tipo, ...datos }) => ({ boleta, tipo, datos })} />
        <Bloque titulo="Consultar un movimiento" ruta={(v) => `/movimientos-academicos/${v.id}`} query={() => null} campos={[ID]} />
      </>
    ),
  },
  {
    id: 'bitacora', titulo: 'Bitácora de movimientos', roles: [ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Movimientos" ruta={() => '/movimientos-academicos'}
          campos={[{ ...BOLETA, requerido: false }, { nombre: 'tipo', tipo: 'select', opciones: TIPOS },
            { nombre: 'estado', tipo: 'select', opciones: ['PENDIENTE', 'APLICADA', 'RECHAZADA'] }]} />
        <Bloque titulo="Autorizar o rechazar una baja" metodo="PATCH" ruta={(v) => `/movimientos-academicos/${v.id}/estado`}
          campos={[ID, { nombre: 'decision', etiqueta: 'Decisión', tipo: 'select', opciones: ['AUTORIZADA', 'RECHAZADA'], requerido: true },
            { nombre: 'observaciones' }]}
          cuerpo={({ id, ...resto }) => resto} />
      </>
    ),
  },
  {
    id: 'alumnos-grupo', titulo: 'Alumnos por grupo', roles: [DOCENTE, ADMIN],
    Pantalla: () => (
      <Bloque titulo="Alumnos inscritos en un grupo" ruta={() => '/inscripciones'}
        campos={[{ nombre: 'idGrupo', etiqueta: 'Id grupo', tipo: 'number', requerido: true }, { nombre: 'periodo', inicial: PERIODO }]}
        columnas={[['boleta'], ['nombreAlumno', 'Alumno'], ['claveMateria', 'Materia'], ['claveGrupo', 'Grupo'], ['estado']]} />
    ),
  },
];
