// GC-5 Inscripciones.
import { Bloque, PERIODO } from '../comunes.jsx';
import Inscripcion from './Inscripcion.jsx';
import MisInscripciones from './MisInscripciones.jsx';
import { ADMIN, ALUMNO, BOLETA, DOCENTE, fijosAlumno } from './roles.js';

const TIPOS = ['ALTA', 'CAMBIO', 'BAJA'];

export default [
  { id: 'inscripcion', titulo: 'Inscripción', roles: [ALUMNO, ADMIN], descripcion: 'Elige tus grupos, revisa tu horario y confirma.', Pantalla: (p) => <Inscripcion {...p} tipo="INSCRIPCION" /> },
  { id: 'reinscripcion', titulo: 'Reinscripción', roles: [ALUMNO, ADMIN], descripcion: 'Disponible durante tu cita de reinscripción.', Pantalla: (p) => <Inscripcion {...p} tipo="REINSCRIPCION" /> },
  { id: 'mis-inscripciones', titulo: 'Mis inscripciones', roles: [ALUMNO, ADMIN], descripcion: 'Tus materias inscritas y tu horario de la semana.', Pantalla: MisInscripciones },
  {
    id: 'movimientos', titulo: 'Altas, cambios y bajas', roles: [ALUMNO, ADMIN], descripcion: 'Las bajas requieren autorización de la administración.',
    Pantalla: ({ usuario, esAdmin }) => (
      <>
        <Bloque titulo="Solicitar alta, cambio o baja" metodo="POST" ruta={() => '/movimientos-academicos'} boton="Solicitar"
          fijos={fijosAlumno(usuario, esAdmin)}
          campos={[BOLETA, { nombre: 'tipo', tipo: 'select', opciones: TIPOS, requerido: true },
            { nombre: 'idGrupo', etiqueta: 'Grupo nuevo (alta o cambio)', tipo: 'grupo' },
            { nombre: 'idGrupoAnterior', etiqueta: 'Grupo actual (cambio o baja)', tipo: 'inscrito' },
            { nombre: 'tipoBaja', etiqueta: 'Tipo de baja', tipo: 'select', opciones: ['PARCIAL', 'TEMPORAL', 'DEFINITIVA'] },
            { nombre: 'motivo' }]}
          cuerpo={({ boleta, tipo, ...datos }) => ({ boleta, tipo, datos })} />
        <Bloque titulo="Consultar un movimiento" ruta={(v) => `/movimientos-academicos/${v.id}`} query={() => null}
          campos={[{ nombre: 'id', etiqueta: 'Movimiento', tipo: 'movimiento', requerido: true }]} />
      </>
    ),
  },
  {
    id: 'bitacora', titulo: 'Bitácora de movimientos', roles: [ADMIN], descripcion: 'Historial de altas, cambios y bajas; autoriza las bajas pendientes.',
    Pantalla: () => (
      <>
        <Bloque titulo="Movimientos" ruta={() => '/movimientos-academicos'} auto
          campos={[{ ...BOLETA, requerido: false }, { nombre: 'tipo', tipo: 'select', opciones: TIPOS },
            { nombre: 'estado', tipo: 'select', opciones: ['PENDIENTE', 'APLICADA', 'RECHAZADA'] }]} />
        <Bloque titulo="Autorizar o rechazar una baja" metodo="PATCH" ruta={(v) => `/movimientos-academicos/${v.id}/estado`}
          campos={[{ nombre: 'id', etiqueta: 'Baja pendiente', tipo: 'bajaPendiente', requerido: true }, { nombre: 'decision', etiqueta: 'Decisión', tipo: 'select', opciones: ['AUTORIZADA', 'RECHAZADA'], requerido: true },
            { nombre: 'observaciones' }]}
          cuerpo={({ id, ...resto }) => resto} />
      </>
    ),
  },
  {
    id: 'alumnos-grupo', titulo: 'Alumnos por grupo', roles: [DOCENTE, ADMIN], descripcion: 'Lista de alumnos inscritos en un grupo.',
    Pantalla: () => (
      <Bloque titulo="Alumnos inscritos en un grupo" ruta={() => '/inscripciones'}
        campos={[{ nombre: 'idGrupo', etiqueta: 'Grupo', tipo: 'grupo', requerido: true }, { nombre: 'periodo', inicial: PERIODO }]}
        boton="Ver alumnos" columnas={[['boleta'], ['nombreAlumno', 'Alumno'], ['claveMateria', 'Materia'], ['claveGrupo', 'Grupo'], ['estado']]} />
    ),
  },
];
