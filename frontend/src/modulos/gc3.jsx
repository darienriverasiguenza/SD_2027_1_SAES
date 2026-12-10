// GC-3 Gestión de docentes.
import { Bloque, Horario, PERIODO } from '../comunes.jsx';
import { ADMIN, DOCENTE as ROL_DOCENTE } from './roles.js';

const ESTATUS = ['ACTIVO', 'INACTIVO', 'LICENCIA'];
const ID = { nombre: 'id', etiqueta: 'Id', tipo: 'number', requerido: true };
const DOCENTE = { nombre: 'idDocente', etiqueta: 'Docente', tipo: 'docente', requerido: true };
const ASIGNACION = [
  DOCENTE,
  { nombre: 'idGrupo', etiqueta: 'Grupo', tipo: 'grupo', requerido: true },
  { nombre: 'claveMateria', etiqueta: 'Materia', tipo: 'materia', requerido: true },
];
const sinId = ({ id, ...resto }) => resto;

// Carga académica -> horario semanal del docente y resumen por materia.
function VistaCarga(carga) {
  const grupos = (carga.materias ?? []).flatMap((m) => m.grupos.map((g) => ({
    id: g.idGrupo, titulo: `${m.claveMateria} ${g.claveGrupo ?? ''}`, sesiones: g.horarios ?? [],
  })));
  if (!grupos.length) return <p className="vacio">El docente no tiene grupos asignados en {carga.periodo ?? 'ningún periodo'}.</p>;
  return (
    <>
      <div className="tarjetas">
        {carga.materias.map((m) => (
          <div key={m.claveMateria} className="tarjeta">
            <strong>{m.nombre ?? m.claveMateria}</strong>
            <small>{m.claveMateria} · {m.grupos.length} grupo(s): {m.grupos.map((g) => g.claveGrupo ?? g.idGrupo).join(', ')}</small>
          </div>
        ))}
      </div>
      <Horario grupos={grupos} />
    </>
  );
}

export default [
  {
    id: 'mi-carga', titulo: 'Mi carga académica', roles: [ROL_DOCENTE], descripcion: 'Tus materias, grupos y horario del periodo.',
    Pantalla: () => (
      <Bloque titulo={`Periodo ${PERIODO}`} ruta={() => '/docentes/yo/carga-academica'} auto vista={VistaCarga}
        campos={[{ nombre: 'periodo', inicial: PERIODO }]} boton="Cambiar periodo" query={(v) => ({ periodo: v.periodo ?? PERIODO })} />
    ),
  },
  {
    id: 'mis-avisos-docente', titulo: 'Mis avisos', roles: [ROL_DOCENTE], descripcion: 'Cambios de horario o cupo en tus grupos (llegan de GC-4 por la cola SQS).',
    Pantalla: () => (
      <Bloque titulo="Avisos recientes" ruta={() => '/docentes/yo/avisos'} auto columnas={[['fecha'], ['mensaje', 'Aviso']]} />
    ),
  },
  {
    id: 'docentes', titulo: 'Docentes', roles: [ADMIN], descripcion: 'Plantilla docente, sus datos y su carga académica.',
    Pantalla: () => (
      <>
        <Bloque titulo="Lista de docentes" ruta={() => '/docentes'} auto
          campos={[{ nombre: 'estatus', tipo: 'select', opciones: ESTATUS }]}
          columnas={[['idDocente', 'Id'], ['nombre', 'Nombre', (d) => `${d.nombre} ${d.apellidos}`], ['correo'], ['estatus']]} />
        <Bloque titulo="Carga académica y horario" ruta={(v) => `/docentes/${v.id}/carga-academica`} query={({ periodo }) => ({ periodo })}
          campos={[{ ...DOCENTE, nombre: 'id' }, { nombre: 'periodo', inicial: PERIODO }]} boton="Ver carga" vista={VistaCarga} />
        <Bloque titulo="Actualizar datos de un docente" metodo="PUT" ruta={(v) => `/docentes/${v.id}`} cuerpo={sinId}
          campos={[{ ...DOCENTE, nombre: 'id' }, { nombre: 'nombre', requerido: true }, { nombre: 'apellidos', requerido: true },
            { nombre: 'correo', requerido: true }, { nombre: 'estatus', tipo: 'select', opciones: ESTATUS, requerido: true }]} />
      </>
    ),
  },
  {
    id: 'asignaciones', titulo: 'Asignaciones', roles: [ADMIN], descripcion: 'Qué docente imparte cada grupo. GC-3 valida que no haya choques de horario.',
    Pantalla: () => (
      <>
        <Bloque titulo="Asignaciones registradas" ruta={() => '/asignaciones'} auto
          campos={ASIGNACION.map((c) => ({ ...c, requerido: false }))} boton="Filtrar" />
        <Bloque titulo="Asignar docente a un grupo" metodo="POST" ruta={() => '/asignaciones'} campos={ASIGNACION} boton="Asignar"
          exito="Docente asignado al grupo." />
        <Bloque titulo="Modificar una asignación" metodo="PUT" ruta={(v) => `/asignaciones/${v.id}`} cuerpo={sinId}
          campos={[{ ...ID, etiqueta: 'Id de la asignación' }, ...ASIGNACION]} />
      </>
    ),
  },
];
