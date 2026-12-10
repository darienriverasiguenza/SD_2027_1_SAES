// GC-4 Oferta académica.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Bloque, Cargando, Errores, PERIODO, useCatalogo } from '../comunes.jsx';
import { leerSesiones } from '../logica.js';
import { ADMIN, TODOS } from './roles.js';

const GRUPO = { nombre: 'id', etiqueta: 'Grupo', tipo: 'grupo', requerido: true };
const MATERIA = { nombre: 'claveMateria', etiqueta: 'Materia', tipo: 'materia' };

// Barra de ocupación de un grupo: verde con lugares, ámbar casi lleno, rojo lleno.
export function Cupo({ disponibles, cupoTotal }) {
  if (cupoTotal == null) return null;
  const ocupados = cupoTotal - (disponibles ?? 0);
  const pct = cupoTotal ? Math.round((ocupados / cupoTotal) * 100) : 100;
  const tono = disponibles < 1 ? 'mal' : pct >= 80 ? 'atento' : 'bien';
  return (
    <div className="cupo" title={`${ocupados} de ${cupoTotal} lugares ocupados`}>
      <div className={`cupo-barra ${tono}`}><i style={{ width: `${pct}%` }} /></div>
      <small>{disponibles < 1 ? 'Sin lugares' : `${disponibles} lugares`}</small>
    </div>
  );
}

// Oferta por materia: una tarjeta por materia con sus grupos, horario y cupo.
function VistaOferta(oferta) {
  if (!oferta.length) return <p className="vacio">No hay oferta registrada para este periodo.</p>;
  return (
    <div className="materias">
      {oferta.map((m) => (
        <article key={m.clave} className="materia">
          <header><strong>{m.nombre}</strong><span className="chip neutro">{m.clave} · {Number(m.creditos)} créditos</span></header>
          {(m.grupos ?? []).map((g) => (
            <div key={g.id} className="grupo-fila">
              <b>{g.claveGrupo}</b>
              <span className="sesiones">{(g.sesiones ?? []).map((s) => `${s.dia.slice(0, 3)} ${s.horaInicio}–${s.horaFin} · ${s.aula}`).join('  |  ') || 'Sin horario'}</span>
              <Cupo disponibles={g.disponibles} cupoTotal={g.cupoTotal} />
            </div>
          ))}
          {!m.grupos?.length && <p className="vacio">Sin grupos abiertos.</p>}
        </article>
      ))}
    </div>
  );
}

// El PUT reemplaza todas las sesiones: primero se muestran las actuales (GET /horarios) ya escritas para editarlas.
const SESIONES = { nombre: 'sesiones', etiqueta: 'Sesiones (una por línea)', tipo: 'textarea', requerido: true,
  ayuda: 'LUNES 07:00 08:30 A-101\nMIERCOLES 07:00 08:30 A-101' };
function AsignarHorario() {
  const grupos = useCatalogo('grupo');
  const [idGrupo, setIdGrupo] = useState('');
  const [actuales, setActuales] = useState(null);
  const [errores, setErrores] = useState([]);
  useEffect(() => {
    setActuales(null); setErrores([]);
    if (!idGrupo) return;
    api('GET', '/horarios', { query: { grupoId: idGrupo } })
      .then((l) => setActuales(l.map((s) => `${s.dia} ${s.horaInicio} ${s.horaFin} ${s.aula}`).join('\n')), (e) => setErrores(e.lineas));
  }, [idGrupo]);
  return (
    <details className="bloque accion">
      <summary>Asignar horario a un grupo</summary>
      <label className="selector"><span>Grupo</span>
        <select value={idGrupo} onChange={(e) => setIdGrupo(e.target.value)} disabled={!grupos?.length}>
          <option value="">{grupos ? 'Elige un grupo…' : 'Cargando grupos…'}</option>
          {(grupos || []).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <Errores lineas={errores} />
      {idGrupo && actuales === null && !errores.length && <Cargando texto="Cargando el horario actual…" />}
      {actuales !== null && (
        <Bloque key={`${idGrupo}|${actuales}`} abierto titulo={actuales ? 'Horario actual (edítalo y guarda)' : 'El grupo aún no tiene horario'}
          metodo="PUT" fijos={{ id: Number(idGrupo) }} ruta={(v) => `/grupos/${v.id}/horario`}
          cuerpo={(v) => ({ sesiones: leerSesiones(v.sesiones) })} exito="Horario guardado." campos={[{ ...SESIONES, inicial: actuales }]} />
      )}
    </details>
  );
}

export default [
  {
    id: 'oferta', titulo: 'Oferta académica', roles: TODOS, descripcion: 'Materias, grupos, horarios y lugares disponibles.',
    Pantalla: () => (
      <Bloque titulo={`Periodo ${PERIODO}`} ruta={() => '/oferta-academica'} auto vista={VistaOferta}
        campos={[{ nombre: 'periodo', inicial: PERIODO, requerido: true }]} boton="Cambiar periodo"
        query={(v) => ({ periodo: v.periodo ?? PERIODO })} />
    ),
  },
  {
    id: 'materias', titulo: 'Materias', roles: [ADMIN], descripcion: 'Catálogo de materias del plan de estudios.',
    Pantalla: () => (
      <>
        <Bloque titulo="Catálogo de materias" ruta={() => '/materias'} auto
          columnas={[['clave'], ['nombre'], ['creditos', 'Créditos', (m) => Number(m.creditos)]]} />
        <Bloque titulo="Registrar materia" metodo="POST" ruta={() => '/materias'} boton="Registrar" exito="Materia registrada."
          campos={[{ nombre: 'clave', requerido: true }, { nombre: 'nombre', requerido: true },
            { nombre: 'creditos', etiqueta: 'Créditos', tipo: 'number', requerido: true }, { nombre: 'descripcion', etiqueta: 'Descripción' }]} />
      </>
    ),
  },
  {
    id: 'grupos', titulo: 'Grupos y horarios', roles: [ADMIN], descripcion: 'Grupos del periodo, su cupo y sus sesiones.',
    Pantalla: () => (
      <>
        <Bloque titulo="Grupos del periodo" ruta={() => '/grupos'} auto boton="Filtrar"
          campos={[MATERIA, { nombre: 'periodo', inicial: PERIODO }]}
          query={(v) => ({ periodo: PERIODO, ...v })}
          columnas={[['id', 'Id'], ['claveGrupo', 'Grupo'], ['claveMateria', 'Materia'], ['periodo'],
            ['cupo', 'Ocupación', (g) => <Cupo disponibles={g.disponibles} cupoTotal={g.cupoTotal} />]]} />
        <Bloque titulo="Registrar grupo" metodo="POST" ruta={() => '/grupos'} boton="Registrar" exito="Grupo registrado."
          campos={[{ ...MATERIA, requerido: true }, { nombre: 'claveGrupo', etiqueta: 'Clave de grupo', requerido: true, ayuda: '1CM1' },
            { nombre: 'periodo', inicial: PERIODO, requerido: true }, { nombre: 'cupoTotal', etiqueta: 'Cupo total', tipo: 'number', requerido: true }]} />
        <Bloque titulo="Cambiar cupo total" metodo="PUT" ruta={(v) => `/grupos/${v.id}/cupo`} cuerpo={({ cupoTotal }) => ({ cupoTotal })}
          campos={[GRUPO, { nombre: 'cupoTotal', etiqueta: 'Cupo total', tipo: 'number', requerido: true }]} exito="Cupo actualizado." />
        <AsignarHorario />
      </>
    ),
  },
];
