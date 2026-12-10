// GC-5 Inscripciones.
import { useState } from 'react';
import { Bloque, PERIODO } from '../comunes.jsx';
import Inscripcion from './Inscripcion.jsx';
import MisInscripciones from './MisInscripciones.jsx';
import { ADMIN, ALUMNO, BOLETA, DOCENTE, fijosAlumno } from './roles.js';

const TIPOS = ['ALTA', 'CAMBIO', 'BAJA'];

// Cada movimiento pide solo sus campos y arma datos como lo espera GC-5 (POST /movimientos-academicos):
// ALTA: idGrupo · CAMBIO: idGrupo (nuevo) + idGrupoAnterior · BAJA: tipoBaja + motivo (+ idGrupo si es PARCIAL).
const INSCRITO = (etiquetaCampo) => ({ nombre: 'idGrupoInscrito', etiqueta: etiquetaCampo, tipo: 'inscrito', requerido: true });
const MOTIVO = { nombre: 'motivo', requerido: true };
const MOVIMIENTOS = {
  ALTA: { texto: 'Alta de una materia', campos: [{ nombre: 'idGrupo', etiqueta: 'Grupo', tipo: 'grupo', requerido: true }],
    cuerpo: (v) => ({ tipo: 'ALTA', datos: { idGrupo: v.idGrupo } }) },
  CAMBIO: { texto: 'Cambio de grupo', campos: [INSCRITO('Grupo actual'), { nombre: 'idGrupo', etiqueta: 'Grupo nuevo', tipo: 'grupo', requerido: true }],
    cuerpo: (v) => ({ tipo: 'CAMBIO', datos: { idGrupoAnterior: v.idGrupoInscrito, idGrupo: v.idGrupo } }) },
  BAJA_PARCIAL: { texto: 'Baja parcial (una materia)', campos: [INSCRITO('Grupo a dar de baja'), MOTIVO],
    cuerpo: (v) => ({ tipo: 'BAJA', datos: { tipoBaja: 'PARCIAL', idGrupo: v.idGrupoInscrito, motivo: v.motivo } }) },
  BAJA_TEMPORAL: { texto: 'Baja temporal (todas las materias)', campos: [MOTIVO],
    cuerpo: (v) => ({ tipo: 'BAJA', datos: { tipoBaja: 'TEMPORAL', motivo: v.motivo } }) },
  BAJA_DEFINITIVA: { texto: 'Baja definitiva', campos: [MOTIVO],
    cuerpo: (v) => ({ tipo: 'BAJA', datos: { tipoBaja: 'DEFINITIVA', motivo: v.motivo } }) },
};

function SolicitarMovimiento({ usuario, esAdmin }) {
  const [tipo, setTipo] = useState('');
  const m = MOVIMIENTOS[tipo];
  return (
    <section className="bloque">
      <h2>Solicitar alta, cambio o baja</h2>
      <label className="selector"><span>Movimiento</span>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Elige el movimiento…</option>
          {Object.entries(MOVIMIENTOS).map(([k, x]) => <option key={k} value={k}>{x.texto}</option>)}
        </select>
      </label>
      {m && (
        <Bloque key={tipo} abierto titulo={m.texto} metodo="POST" ruta={() => '/movimientos-academicos'} boton="Solicitar"
          exito={tipo.startsWith('BAJA') ? 'Baja solicitada; queda pendiente de autorización.' : 'Movimiento aplicado.'}
          fijos={fijosAlumno(usuario, esAdmin)} campos={[BOLETA, ...m.campos]}
          cuerpo={(v) => ({ boleta: v.boleta, ...m.cuerpo(v) })} />
      )}
    </section>
  );
}

export default [
  { id: 'inscripcion', titulo: 'Inscripción', roles: [ALUMNO, ADMIN], descripcion: 'Elige tus grupos, revisa tu horario y confirma.', Pantalla: (p) => <Inscripcion {...p} tipo="INSCRIPCION" /> },
  { id: 'reinscripcion', titulo: 'Reinscripción', roles: [ALUMNO, ADMIN], descripcion: 'Disponible durante tu cita de reinscripción.', Pantalla: (p) => <Inscripcion {...p} tipo="REINSCRIPCION" /> },
  { id: 'mis-inscripciones', titulo: 'Mis inscripciones', roles: [ALUMNO, ADMIN], descripcion: 'Tus materias inscritas y tu horario de la semana.', Pantalla: MisInscripciones },
  {
    id: 'movimientos', titulo: 'Altas, cambios y bajas', roles: [ALUMNO, ADMIN], descripcion: 'Las bajas requieren autorización de la administración.',
    Pantalla: ({ usuario, esAdmin }) => (
      <>
        <SolicitarMovimiento usuario={usuario} esAdmin={esAdmin} />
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
