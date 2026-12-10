// GC-6 Evaluación y calificaciones.
import { useState } from 'react';
import { api } from '../api.js';
import { Bloque, Errores, Formulario, PERIODO, Tabla, useAccion } from '../comunes.jsx';
import { ADMIN, ALUMNO, DOCENTE, fijosAlumno, BOLETA } from './roles.js';

const ID_EVALUACION = { nombre: 'idEvaluacion', etiqueta: 'Id evaluación', tipo: 'number', requerido: true };
const ESTADOS = ['PENDIENTE', 'AUTORIZADA', 'RECHAZADA'];

// Lista de captura: una fila por alumno inscrito con su calificación editable (solo el docente guarda).
function Captura({ usuario }) {
  const puedeGuardar = usuario.roles.includes(DOCENTE);
  const [idEvaluacion, setIdEvaluacion] = useState(null);
  const [filas, setFilas] = useState(null);
  const [notas, setNotas] = useState({});
  const [guardadas, setGuardadas] = useState({});
  const { ocupado, errores, ejecutar } = useAccion();

  const cargar = ({ idEvaluacion: id }) => ejecutar(async () => {
    const lista = await api('GET', `/evaluaciones/${id}/calificaciones`);
    setIdEvaluacion(id);
    setFilas(lista);
    setNotas(Object.fromEntries(lista.map((f) => [f.boleta, f.calificacion ?? ''])));
    setGuardadas({});
  });

  const guardar = (boleta) => ejecutar(async () => {
    const r = await api('PUT', `/evaluaciones/${idEvaluacion}/calificaciones/${boleta}`,
      { cuerpo: { calificacion: Number(notas[boleta]) } });
    setGuardadas((g) => ({ ...g, [boleta]: r.calificacion }));
  });

  return (
    <section className="bloque">
      <h2>Lista de captura</h2>
      <Formulario campos={[ID_EVALUACION]} boton="Cargar alumnos" alEnviar={cargar} ocupado={ocupado} />
      <Errores lineas={errores} />
      {filas && (
        <Tabla filas={filas} columnas={[
          ['boleta'], ['nombreCompleto', 'Alumno'],
          ['calificacion', 'Calificación', (f) => (puedeGuardar
            ? <input aria-label={`Calificación de ${f.boleta}`} inputMode="decimal" size={4} value={notas[f.boleta]}
                onChange={(e) => setNotas({ ...notas, [f.boleta]: e.target.value })} />
            : f.calificacion ?? '—')],
          ...(puedeGuardar ? [['guardar', '', (f) => (
            <>
              <button className="secundario" disabled={ocupado || notas[f.boleta] === ''} onClick={() => guardar(f.boleta)}>Guardar</button>
              {f.boleta in guardadas && <span className="ok"> ✓ guardada</span>}
            </>
          )]] : []),
        ]} />
      )}
    </section>
  );
}

export default [
  {
    id: 'evaluaciones', titulo: 'Evaluaciones', roles: [DOCENTE, ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Evaluaciones de un grupo" ruta={() => '/evaluaciones'}
          campos={[{ nombre: 'idGrupo', etiqueta: 'Id grupo', tipo: 'number', requerido: true }, { nombre: 'periodo', inicial: PERIODO }]} />
        <Bloque titulo="Registrar evaluación" metodo="POST" ruta={() => '/evaluaciones'} boton="Registrar"
          campos={[{ nombre: 'idGrupo', etiqueta: 'Id grupo', tipo: 'number', requerido: true },
            { nombre: 'claveMateria', etiqueta: 'Clave de materia', requerido: true }, { nombre: 'periodo', inicial: PERIODO, requerido: true },
            { nombre: 'nombre', requerido: true, ayuda: 'Primer parcial' },
            { nombre: 'ponderacion', etiqueta: 'Ponderación (%)', tipo: 'number', requerido: true }]} />
        <Bloque titulo="Cerrar acta" metodo="PATCH" ruta={(v) => `/evaluaciones/${v.idEvaluacion}/acta`} boton="Cerrar acta"
          campos={[ID_EVALUACION]} cuerpo={() => ({ estado: 'CERRADA' })} />
      </>
    ),
  },
  { id: 'captura', titulo: 'Captura de calificaciones', roles: [DOCENTE, ADMIN], Pantalla: Captura },
  {
    id: 'correcciones', titulo: 'Solicitudes de corrección', roles: [DOCENTE, ADMIN],
    Pantalla: ({ esAdmin }) => (
      <>
        <Bloque titulo="Solicitudes" ruta={() => '/solicitudes-correccion'} auto campos={[{ nombre: 'estado', tipo: 'select', opciones: ESTADOS }]} />
        {esAdmin ? (
          <Bloque titulo="Autorizar o rechazar" metodo="PATCH" ruta={(v) => `/solicitudes-correccion/${v.id}`}
            campos={[{ nombre: 'id', etiqueta: 'Id solicitud', tipo: 'number', requerido: true },
              { nombre: 'decision', etiqueta: 'Decisión', tipo: 'select', opciones: ['AUTORIZADA', 'RECHAZADA'], requerido: true },
              { nombre: 'observaciones' }]}
            cuerpo={({ id, ...resto }) => resto} />
        ) : (
          <Bloque titulo="Solicitar corrección (acta cerrada)" metodo="POST" ruta={() => '/solicitudes-correccion'} boton="Solicitar"
            campos={[ID_EVALUACION, BOLETA, { nombre: 'calificacionNueva', etiqueta: 'Calificación nueva', tipo: 'number', requerido: true },
              { nombre: 'motivo', requerido: true }]} />
        )}
      </>
    ),
  },
  {
    id: 'consolidacion', titulo: 'Consolidación y publicación', roles: [ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Consolidar resultados del periodo" metodo="POST" ruta={() => '/consolidaciones'} boton="Consolidar"
          campos={[{ nombre: 'periodo', inicial: PERIODO, requerido: true }, { nombre: 'claveMateria', etiqueta: 'Clave de materia (opcional)' }]} />
        <Bloque titulo="Publicar resultados" metodo="PATCH" ruta={(v) => `/consolidaciones/${v.id}/publicacion`} boton="Publicar"
          campos={[{ nombre: 'id', etiqueta: 'Id consolidación', tipo: 'number', requerido: true }]} cuerpo={() => ({})} />
      </>
    ),
  },
  {
    id: 'calificaciones', titulo: 'Calificaciones', roles: [ALUMNO, ADMIN],
    Pantalla: ({ usuario, esAdmin }) => (
      <Bloque titulo={esAdmin ? 'Calificaciones publicadas de un alumno' : 'Mis calificaciones'} auto={!esAdmin}
        fijos={fijosAlumno(usuario, esAdmin)} ruta={(v) => `/alumnos/${v.boleta}/calificaciones`} query={({ periodo }) => ({ periodo })}
        campos={[BOLETA, { nombre: 'periodo' }]}
        columnas={[['claveMateria', 'Clave'], ['nombreMateria', 'Materia'], ['periodo'],
          ['evaluaciones', 'Evaluaciones', (m) => (m.evaluaciones ?? []).map((e) => `${e.nombre} (${e.ponderacion}%): ${e.calificacion ?? '—'}`).join(' · ')],
          ['promedio'], ['resultado']]} />
    ),
  },
];
