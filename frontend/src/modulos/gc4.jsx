// GC-4 Oferta académica.
import { Bloque, PERIODO } from '../comunes.jsx';
import { aplanarOferta, leerSesiones } from '../logica.js';
import { ADMIN, TODOS } from './roles.js';

const ID_GRUPO = { nombre: 'id', etiqueta: 'Id grupo', tipo: 'number', requerido: true };

export default [
  {
    id: 'oferta', titulo: 'Oferta académica', roles: TODOS,
    Pantalla: () => (
      <Bloque titulo="Materias, grupos y horarios del periodo" ruta={() => '/oferta-academica'} auto
        campos={[{ nombre: 'periodo', inicial: PERIODO, requerido: true }]} transformar={aplanarOferta}
        query={(v) => ({ periodo: v.periodo ?? PERIODO })} />
    ),
  },
  {
    id: 'materias', titulo: 'Materias', roles: [ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Catálogo de materias" ruta={() => '/materias'} auto campos={[{ nombre: 'periodo' }]} />
        <Bloque titulo="Registrar materia" metodo="POST" ruta={() => '/materias'} boton="Registrar"
          campos={[{ nombre: 'clave', requerido: true }, { nombre: 'nombre', requerido: true },
            { nombre: 'creditos', etiqueta: 'Créditos', tipo: 'number', requerido: true }, { nombre: 'descripcion', etiqueta: 'Descripción' }]} />
        <Bloque titulo="Detalle de materia" ruta={(v) => `/materias/${encodeURIComponent(v.clave)}`} query={() => null}
          campos={[{ nombre: 'clave', requerido: true }]} />
      </>
    ),
  },
  {
    id: 'grupos', titulo: 'Grupos y horarios', roles: [ADMIN],
    Pantalla: () => (
      <>
        <Bloque titulo="Grupos" ruta={() => '/grupos'}
          campos={[{ nombre: 'claveMateria', etiqueta: 'Clave de materia' }, { nombre: 'periodo', inicial: PERIODO }]} />
        <Bloque titulo="Registrar grupo" metodo="POST" ruta={() => '/grupos'} boton="Registrar"
          campos={[{ nombre: 'claveMateria', etiqueta: 'Clave de materia', requerido: true }, { nombre: 'claveGrupo', etiqueta: 'Clave de grupo', requerido: true },
            { nombre: 'periodo', inicial: PERIODO, requerido: true }, { nombre: 'cupoTotal', etiqueta: 'Cupo total', tipo: 'number', requerido: true }]} />
        <Bloque titulo="Cupo de un grupo" ruta={(v) => `/grupos/${v.id}/cupo`} query={() => null} campos={[ID_GRUPO]} />
        <Bloque titulo="Asignar cupo total" metodo="PUT" ruta={(v) => `/grupos/${v.id}/cupo`} cuerpo={({ cupoTotal }) => ({ cupoTotal })}
          campos={[ID_GRUPO, { nombre: 'cupoTotal', etiqueta: 'Cupo total', tipo: 'number', requerido: true }]} />
        <Bloque titulo="Horarios" ruta={() => '/horarios'}
          campos={[{ nombre: 'grupoId', etiqueta: 'Id grupo', tipo: 'number' }, { nombre: 'periodo', inicial: PERIODO }]} />
        <Bloque titulo="Asignar horario a un grupo" metodo="PUT" ruta={(v) => `/grupos/${v.id}/horario`}
          cuerpo={(v) => ({ sesiones: leerSesiones(v.sesiones) })}
          campos={[ID_GRUPO, { nombre: 'sesiones', etiqueta: 'Sesiones (una por línea)', tipo: 'textarea', requerido: true,
            ayuda: 'LUNES 07:00 08:30 A-101\nMIERCOLES 07:00 08:30 A-101' }]} />
      </>
    ),
  },
];
