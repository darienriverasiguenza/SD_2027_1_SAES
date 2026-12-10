// GC-6 Evaluación y calificaciones.
import { useState } from 'react';
import { api } from '../api.js';
import { Bloque, Cargando, Chip, Detalle, Errores, Formulario, PERIODO, Tabla, avisarCambio, toast, useAccion, useCatalogo } from '../comunes.jsx';
import { convertir } from '../logica.js';
import { ADMIN, ALUMNO, DOCENTE, fijosAlumno, BOLETA } from './roles.js';

const ESTADOS = ['PENDIENTE', 'AUTORIZADA', 'RECHAZADA'];

// Captura guiada: grupo -> evaluación -> lista editable (solo el docente guarda; docente y administrador cierran el acta).
function Captura({ usuario }) {
  const puedeGuardar = usuario.roles.includes(DOCENTE);
  const puedeCerrar = puedeGuardar || usuario.roles.includes(ADMIN);
  const grupos = useCatalogo('grupo');
  const [idGrupo, setIdGrupo] = useState('');
  const [evaluaciones, setEvaluaciones] = useState(null);
  const [evaluacion, setEvaluacion] = useState(null);
  const [filas, setFilas] = useState(null);
  const [notas, setNotas] = useState({});
  const [guardadas, setGuardadas] = useState({});
  const [motivo, setMotivo] = useState('');
  const { ocupado, errores, ejecutar } = useAccion();

  const elegirGrupo = (id) => {
    setIdGrupo(id); setEvaluacion(null); setFilas(null); setEvaluaciones(null);
    if (id) ejecutar(async () => setEvaluaciones(await api('GET', '/evaluaciones', { query: { idGrupo: id, periodo: PERIODO } })));
  };
  const elegirEvaluacion = (e) => ejecutar(async () => {
    const lista = await api('GET', `/evaluaciones/${e.idEvaluacion}/calificaciones`);
    setEvaluacion(e); setFilas(lista); setGuardadas({}); setMotivo('');
    setNotas(Object.fromEntries(lista.map((f) => [f.boleta, f.calificacion ?? ''])));
  });
  const valida = (n) => n !== '' && Number(n) >= 0 && Number(n) <= 10;
  // Calificación que ya está guardada (de la lista o de esta sesión): cambiarla es una corrección y GC-6 pide motivo.
  const previa = (f) => guardadas[f.boleta] ?? f.calificacion;
  const guardarUna = async (f) => {
    const cuerpo = { calificacion: Number(notas[f.boleta]), ...(previa(f) != null ? { motivo: motivo.trim() } : {}) };
    const r = await api('PUT', `/evaluaciones/${evaluacion.idEvaluacion}/calificaciones/${f.boleta}`, { cuerpo });
    setGuardadas((g) => ({ ...g, [f.boleta]: r.calificacion }));
  };
  const pendientes = (filas ?? []).filter((f) => valida(notas[f.boleta]) && String(notas[f.boleta]) !== String(previa(f) ?? ''));
  const correcciones = pendientes.filter((f) => previa(f) != null).length;
  const faltaMotivo = correcciones > 0 && !motivo.trim();
  const guardarTodas = () => ejecutar(async () => {
    for (const f of pendientes) await guardarUna(f);
    if (correcciones) setMotivo('');
    toast(`${pendientes.length} calificación(es) guardada(s).`);
  });
  const cerrarActa = () => ejecutar(async () => {
    await api('PATCH', `/evaluaciones/${evaluacion.idEvaluacion}/acta`, { cuerpo: { estado: 'CERRADA' } });
    setEvaluacion({ ...evaluacion, estadoActa: 'CERRADA' });
    toast('Acta cerrada. Los cambios ahora requieren solicitud de corrección.');
  });
  const capturadas = (filas ?? []).filter((f) => valida(notas[f.boleta])).length;
  const cerrada = evaluacion?.estadoActa === 'CERRADA';

  return (
    <section className="bloque">
      <ol className="pasos">
        <li className={idGrupo ? 'hecho' : 'actual'}>Grupo</li>
        <li className={evaluacion ? 'hecho' : idGrupo ? 'actual' : ''}>Evaluación</li>
        <li className={evaluacion ? 'actual' : ''}>Calificaciones</li>
      </ol>
      <label className="selector"><span>Grupo</span>
        <select value={idGrupo} onChange={(e) => elegirGrupo(e.target.value)} disabled={!grupos}>
          <option value="">{grupos ? 'Elige un grupo…' : 'Cargando grupos…'}</option>
          {(grupos || []).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      {evaluaciones?.length === 0 && <p className="vacio">Este grupo no tiene evaluaciones. Regístralas en “Evaluaciones”.</p>}
      {evaluaciones?.length > 0 && (
        <div className="opciones" role="group" aria-label="Evaluaciones">
          {evaluaciones.map((e) => (
            <button key={e.idEvaluacion} className={`opcion ${evaluacion?.idEvaluacion === e.idEvaluacion ? 'elegida' : ''}`}
              onClick={() => elegirEvaluacion(e)} disabled={ocupado}>
              <strong>{e.nombre}</strong><small>{e.ponderacion}% · <Chip valor={e.estadoActa} /></small>
            </button>
          ))}
        </div>
      )}
      {ocupado && <Cargando />}
      <Errores lineas={errores} />
      {filas && (
        <>
          <div className="progreso">
            <div className="cupo-barra bien"><i style={{ width: `${filas.length ? (capturadas / filas.length) * 100 : 0}%` }} /></div>
            <small>{capturadas} de {filas.length} alumnos con calificación</small>
          </div>
          {!filas.length && <p className="vacio">No hay alumnos inscritos en este grupo.</p>}
          {filas.length > 0 && (
            <Tabla filas={filas} columnas={[
              ['boleta'], ['nombreCompleto', 'Alumno'],
              ['calificacion', 'Calificación (0–10)', (f) => (puedeGuardar && !cerrada
                ? <input className={`nota ${notas[f.boleta] !== '' && !valida(notas[f.boleta]) ? 'invalida' : ''}`}
                    aria-label={`Calificación de ${f.boleta}`} inputMode="decimal" size={4} value={notas[f.boleta]}
                    onChange={(e) => setNotas({ ...notas, [f.boleta]: e.target.value })} />
                : f.calificacion ?? '—')],
              ['estado', '', (f) => (f.boleta in guardadas ? <span className="ok">Guardada</span> : null)],
            ]} />
          )}
          {puedeGuardar && !cerrada && correcciones > 0 && (
            <label className="ancho"><span>Motivo de la corrección<b className="req" aria-hidden="true"> *</b></span>
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} required
                placeholder={`Cambias ${correcciones} calificación(es) ya guardada(s)`} />
            </label>
          )}
          {puedeCerrar && !cerrada && filas.length > 0 && (
            <div className="acciones">
              {puedeGuardar && (
                <button onClick={guardarTodas} disabled={ocupado || !pendientes.length || faltaMotivo}
                  title={faltaMotivo ? 'Escribe el motivo de la corrección' : ''}>Guardar {pendientes.length || ''} cambio(s)</button>
              )}
              <button className="secundario" onClick={cerrarActa} disabled={ocupado || capturadas < filas.length || pendientes.length > 0}
                title={capturadas < filas.length ? 'Todas las calificaciones deben estar capturadas antes de cerrar'
                  : pendientes.length ? 'Guarda los cambios antes de cerrar' : ''}>Cerrar acta</button>
            </div>
          )}
          {cerrada && <div className="aviso">El acta está cerrada. Para cambiar una calificación usa “Solicitudes de corrección”.</div>}
        </>
      )}
    </section>
  );
}

// Consolidar y, con el resultado a la vista, publicar esa misma consolidación (sin escribir su id).
const CAMPOS_CONSOLIDAR = [{ nombre: 'periodo', inicial: PERIODO, requerido: true }, { nombre: 'claveMateria', etiqueta: 'Materia (opcional)', tipo: 'materia' }];
function Consolidacion() {
  const [consolidacion, setConsolidacion] = useState(null);
  const { ocupado, errores, ejecutar } = useAccion();
  const consolidar = (v) => ejecutar(async () => {
    setConsolidacion(null);
    setConsolidacion(await api('POST', '/consolidaciones', { cuerpo: convertir(CAMPOS_CONSOLIDAR, v) }));
    toast('Resultados consolidados. Revísalos y publícalos.');
  });
  const publicar = () => ejecutar(async () => {
    setConsolidacion(await api('PATCH', `/consolidaciones/${consolidacion.id}/publicacion`, { cuerpo: {} }));
    toast('Resultados publicados. Los alumnos ya pueden verlos.');
    avisarCambio();
  });
  const publicada = consolidacion?.estado === 'PUBLICADA';
  return (
    <section className="bloque">
      <h2>Consolidar y publicar resultados del periodo</h2>
      <Formulario campos={CAMPOS_CONSOLIDAR} boton="Consolidar" alEnviar={consolidar} ocupado={ocupado} />
      {ocupado && <Cargando />}
      <Errores lineas={errores} />
      {consolidacion && (
        <>
          <Detalle datos={consolidacion} />
          {!publicada && (
            <div className="acciones">
              <button onClick={publicar} disabled={ocupado}>Publicar estos resultados</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default [
  {
    id: 'evaluaciones', titulo: 'Evaluaciones', roles: [DOCENTE, ADMIN], descripcion: 'Parciales y ponderaciones de cada grupo. El acta se cierra desde Captura de calificaciones.',
    Pantalla: () => (
      <>
        <Bloque titulo="Evaluaciones de un grupo" ruta={() => '/evaluaciones'} boton="Ver evaluaciones"
          campos={[{ nombre: 'idGrupo', etiqueta: 'Grupo', tipo: 'grupo', requerido: true }, { nombre: 'periodo', inicial: PERIODO }]}
          columnas={[['idEvaluacion', 'Id'], ['nombre'], ['ponderacion', 'Ponderación', (e) => `${e.ponderacion}%`], ['estadoActa', 'Acta']]} />
        <Bloque titulo="Registrar evaluación" metodo="POST" ruta={() => '/evaluaciones'} boton="Registrar"
          campos={[{ nombre: 'idGrupo', etiqueta: 'Grupo', tipo: 'grupo', requerido: true },
            { nombre: 'claveMateria', etiqueta: 'Materia', tipo: 'materia', requerido: true }, { nombre: 'periodo', inicial: PERIODO, requerido: true },
            { nombre: 'nombre', requerido: true, ayuda: 'Primer parcial' },
            { nombre: 'ponderacion', etiqueta: 'Ponderación (%)', tipo: 'number', requerido: true }]} />
      </>
    ),
  },
  { id: 'captura', titulo: 'Captura de calificaciones', roles: [DOCENTE, ADMIN], descripcion: 'Elige grupo y evaluación, captura y guarda.', Pantalla: Captura },
  {
    id: 'correcciones', titulo: 'Solicitudes de corrección', roles: [DOCENTE, ADMIN], descripcion: 'Cambios de calificación después de cerrar el acta.',
    Pantalla: ({ esAdmin }) => (
      <>
        <Bloque titulo="Solicitudes" ruta={() => '/solicitudes-correccion'} auto campos={[{ nombre: 'estado', tipo: 'select', opciones: ESTADOS }]} />
        {esAdmin ? (
          <Bloque titulo="Autorizar o rechazar" metodo="PATCH" ruta={(v) => `/solicitudes-correccion/${v.id}`}
            campos={[{ nombre: 'id', etiqueta: 'Solicitud pendiente', tipo: 'solicitud', requerido: true },
              { nombre: 'decision', etiqueta: 'Decisión', tipo: 'select', opciones: ['AUTORIZADA', 'RECHAZADA'], requerido: true },
              { nombre: 'observaciones' }]}
            cuerpo={({ id, ...resto }) => resto} />
        ) : (
          <Bloque titulo="Solicitar corrección (acta cerrada)" metodo="POST" ruta={() => '/solicitudes-correccion'} boton="Solicitar"
            campos={[{ nombre: 'idGrupo', etiqueta: 'Grupo', tipo: 'grupo', requerido: true },
              { nombre: 'idEvaluacion', etiqueta: 'Evaluación (acta cerrada)', tipo: 'evaluacion', requerido: true },
              { nombre: 'boleta', etiqueta: 'Alumno', tipo: 'alumnoEvaluacion', requerido: true },
              { nombre: 'calificacionNueva', etiqueta: 'Calificación nueva', tipo: 'number', requerido: true },
              { nombre: 'motivo', requerido: true }]}
            cuerpo={({ idGrupo, ...resto }) => resto} />
        )}
      </>
    ),
  },
  {
    id: 'consolidacion', titulo: 'Consolidación y publicación', roles: [ADMIN], descripcion: 'Calcula promedios del periodo y publícalos a los alumnos.',
    Pantalla: Consolidacion,
  },
  {
    id: 'calificaciones', titulo: 'Calificaciones', roles: [ALUMNO, ADMIN], descripcion: 'Calificaciones publicadas por periodo.',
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
