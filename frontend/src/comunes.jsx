// Piezas reutilizables: cada pantalla del portal se arma con Bloque (formulario -> API -> resultado).
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { DIAS_SEMANA, bloquesHorario, convertir, etiqueta, textoCelda } from './logica.js';

export const PERIODO = import.meta.env.VITE_PERIODO;

// Al guardar algo se avisa a las consultas abiertas para que se refresquen solas.
const CAMBIO = 'saes:cambio';
export const avisarCambio = () => dispatchEvent(new Event(CAMBIO));
export function useAlCambiar(fn) {
  useEffect(() => { addEventListener(CAMBIO, fn); return () => removeEventListener(CAMBIO, fn); });
}

// Avisos flotantes (toast) para confirmar acciones sin perder de vista la pantalla.
export function toast(texto, tipo = 'exito') {
  dispatchEvent(new CustomEvent('saes:toast', { detail: { texto, tipo, id: Date.now() + Math.random() } }));
}
export function Toasts() {
  const [lista, setLista] = useState([]);
  useEffect(() => {
    const nuevo = (e) => {
      setLista((l) => [...l, e.detail]);
      setTimeout(() => setLista((l) => l.filter((t) => t.id !== e.detail.id)), 4500);
    };
    addEventListener('saes:toast', nuevo);
    return () => removeEventListener('saes:toast', nuevo);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {lista.map((t) => <div key={t.id} className={`toast ${t.tipo}`}>{t.texto}</div>)}
    </div>
  );
}

export const Cargando = ({ texto = 'Cargando…' }) => <p className="cargando"><span className="giro" aria-hidden="true" />{texto}</p>;

export function Errores({ lineas }) {
  if (!lineas?.length) return null;
  return (
    <div className="aviso error" role="alert">
      {lineas.map((l, i) => <p key={i}>{l}</p>)}
    </div>
  );
}

// Chip de color para estados conocidos (ACTIVA, PENDIENTE, BAJA_TEMPORAL...).
const TONOS = {
  bien: ['ACTIVA', 'ACTIVO', 'AUTORIZADA', 'APLICADA', 'CONFIRMADA', 'REGULAR', 'APROBADO', 'PUBLICADA', 'ABIERTA', 'VIGENTE'],
  atento: ['PENDIENTE', 'IRREGULAR', 'LICENCIA', 'BAJA_TEMPORAL', 'BORRADOR'],
  mal: ['BAJA', 'RECHAZADA', 'INACTIVO', 'BAJA_DEFINITIVA', 'REPROBADO', 'CERRADA'],
};
export function Chip({ valor }) {
  const v = String(valor);
  const tono = Object.keys(TONOS).find((k) => TONOS[k].includes(v)) ?? 'neutro';
  return <span className={`chip ${tono}`}>{etiqueta(v.toLowerCase().replace(/_/g, ' '))}</span>;
}
const ES_ESTADO = /^(estado\w*|estatus|situacion\w*|resultado|decision)$/;
const celda = (k, v) => (ES_ESTADO.test(k) && v != null && typeof v === 'string' ? <Chip valor={v} /> : textoCelda(k, v));

// Catálogos para elegir en lugar de escribir ids. Se piden una vez y se comparten entre pantallas.
// depende: campo del formulario que hace falta antes (p. ej. los grupos inscritos dependen de la boleta).
const CATALOGOS = {
  grupo: {
    ruta: '/grupos', query: () => ({ periodo: PERIODO }),
    opcion: (g) => [g.id, `${g.claveGrupo} · ${g.claveMateria} (${g.disponibles ?? '?'} lugares)`, g],
  },
  docente: { ruta: '/docentes', opcion: (d) => [d.idDocente, `${d.nombre} ${d.apellidos} · ${d.estatus}`, d] },
  materia: { ruta: '/materias', opcion: (m) => [m.clave, `${m.clave} · ${m.nombre}`, m] },
  asignacion: {
    ruta: '/asignaciones',
    opcion: (a) => [a.idAsignacion, `Asignación ${a.idAsignacion} · docente ${a.idDocente} · grupo ${a.idGrupo} · ${a.claveMateria}`, a],
  },
  inscrito: {
    ruta: '/inscripciones', depende: 'boleta', query: (c) => ({ boleta: c.boleta, periodo: PERIODO }), filtro: (i) => i.estado === 'ACTIVA',
    opcion: (i) => [i.idGrupo, `${i.claveGrupo} · ${i.claveMateria} ${i.nombreMateria}`, i],
  },
  movimiento: { ruta: '/movimientos-academicos', opcion: (m) => [m.folio, `${m.folio} · ${etiqueta(m.tipo.toLowerCase())} · ${etiqueta(m.estado.toLowerCase())}`, m] },
  bajaPendiente: {
    ruta: '/movimientos-academicos', query: () => ({ tipo: 'BAJA', estado: 'PENDIENTE' }),
    opcion: (m) => [m.folio, `${m.folio} · boleta ${m.boleta}`, m],
  },
  solicitud: {
    ruta: '/solicitudes-correccion', query: () => ({ estado: 'PENDIENTE' }),
    opcion: (x) => [x.id, `Solicitud ${x.id} · boleta ${x.boleta} · ${x.calificacionAnterior ?? '—'} → ${x.calificacionNueva}`, x],
  },
  evaluacion: {
    ruta: '/evaluaciones', depende: 'idGrupo', query: (c) => ({ idGrupo: c.idGrupo, periodo: PERIODO }), filtro: (e) => e.estadoActa === 'CERRADA',
    opcion: (e) => [e.idEvaluacion, `${e.nombre} (${e.ponderacion}%)`, e], vacio: 'Este grupo no tiene actas cerradas',
  },
  alumnoEvaluacion: {
    ruta: (c) => `/evaluaciones/${c.idEvaluacion}/calificaciones`, depende: 'idEvaluacion',
    opcion: (f) => [f.boleta, `${f.boleta} · ${f.nombreCompleto ?? ''} (actual: ${f.calificacion ?? '—'})`, f],
  },
};
const NOMBRES_DEPENDE = { boleta: 'la boleta', idGrupo: 'el grupo', idEvaluacion: 'la evaluación' };
const cache = {};
// Para un docente, los grupos se limitan a los de su carga académica (promesa de Set de ids).
// Se llama al iniciar sesión: borra lo que quedó de otra cuenta en esta pestaña.
let gruposPermitidos = null;
export function limitarGruposA(promesa) { gruposPermitidos = promesa; for (const k of Object.keys(cache)) delete cache[k]; }
export function useCatalogo(tipo, contexto = {}) {
  const def = CATALOGOS[tipo];
  const dep = def?.depende ? contexto[def.depende] : undefined;
  const clave = def?.depende ? `${tipo}|${dep ?? ''}` : tipo;
  // La boleta se escribe dígito por dígito: no se consulta hasta que tiene los 10.
  const falta = Boolean(def?.depende && (!dep || (def.depende === 'boleta' && !/^\d{10}$/.test(dep))));
  const [estado, setEstado] = useState(() => (def ? cache[clave]?.valor : null));
  useEffect(() => {
    if (!def || falta) return undefined;
    let vivo = true;
    setEstado(cache[clave]?.valor);
    const ruta = typeof def.ruta === 'function' ? def.ruta(contexto) : def.ruta;
    cache[clave] ??= {
      promesa: Promise.all([api('GET', ruta, { query: def.query?.(contexto) }), tipo === 'grupo' ? gruposPermitidos : null])
        .then(([l, ids]) => (ids ? l.filter((g) => ids.has(g.id)) : l).filter(def.filtro ?? Boolean).map(def.opcion)),
    };
    cache[clave].promesa.then((v) => { cache[clave].valor = v; if (vivo) setEstado(v); },
      () => { delete cache[clave]; if (vivo) setEstado(false); });
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  // null: falta el campo del que depende · undefined: cargando · false: no se pudo (se escribe a mano) · [[valor, texto, dato]]
  return falta ? null : estado;
}
addEventListener(CAMBIO, () => { for (const k of Object.keys(cache)) delete cache[k]; });

function CampoCatalogo({ campo, props, alElegir, contexto, vacio }) {
  const opciones = useCatalogo(campo.tipo, contexto);
  const def = CATALOGOS[campo.tipo];
  if (opciones === false) return <input inputMode="numeric" placeholder={campo.ayuda ?? 'Escribe el id'} {...props} />;
  const texto = opciones === null ? `Elige primero ${NOMBRES_DEPENDE[def.depende]}`
    : !opciones ? 'Cargando…' : !opciones.length ? (def.vacio ?? 'No hay opciones') : vacio;
  return (
    <select {...props} disabled={!opciones?.length} onChange={(e) => { props.onChange(e); alElegir?.(opciones?.find(([v]) => String(v) === e.target.value)?.[2]); }}>
      <option value="">{texto}</option>
      {opciones?.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}

// Mensajes del navegador en español (si no, salen en el idioma del navegador: "Please select an item…").
function mensajeValidez(e) {
  const c = e.target;
  if (c.validity.valueMissing) c.setCustomValidity(c.tagName === 'SELECT' ? 'Elige una opción de la lista.' : 'Completa este campo.');
}

// campos: [{ nombre, etiqueta?, tipo? (text|number|date|select|textarea|<catálogo>), opciones?, requerido?, inicial?, ayuda? }]
// fijos: valores que no se piden pero sirven a los catálogos (p. ej. la boleta del alumno).
// esConsulta: en un filtro la opción vacía es "Todos"; en un formulario que guarda es "Elige…".
export function Formulario({ campos, boton, alEnviar, ocupado, secundario, fijos = {}, esConsulta = false }) {
  const [valores, setValores] = useState(() => Object.fromEntries(campos.map((c) => [c.nombre, c.inicial ?? ''])));
  // Cambiar un campo vacía los que dependen de él (otro grupo -> otra lista de evaluaciones).
  const poner = (n, v) => setValores((x) => ({
    ...x, [n]: v, ...Object.fromEntries(campos.filter((c) => CATALOGOS[c.tipo]?.depende === n).map((c) => [c.nombre, ''])),
  }));
  const contexto = { ...valores, ...fijos };
  const vacio = (c) => (c.requerido || !esConsulta ? 'Elige…' : 'Todos');
  // Elegir un grupo llena la materia del formulario (si la pide), para no escribirla dos veces.
  const alElegirGrupo = (g) => { if (g && campos.some((c) => c.nombre === 'claveMateria')) poner('claveMateria', g.claveMateria); };
  return (
    <form className="formulario" onSubmit={(e) => { e.preventDefault(); alEnviar(valores); }}
      onInvalidCapture={mensajeValidez} onInputCapture={(e) => e.target.setCustomValidity?.('')} onChangeCapture={(e) => e.target.setCustomValidity?.('')}>
      {campos.map((c) => {
        const props = { value: valores[c.nombre], required: c.requerido, onChange: (e) => poner(c.nombre, e.target.value) };
        return (
          <label key={c.nombre} className={c.tipo === 'textarea' ? 'ancho' : ''}>
            <span>{c.etiqueta ?? etiqueta(c.nombre)}{c.requerido && <b className="req" aria-hidden="true"> *</b>}</span>
            {c.tipo in CATALOGOS ? (
              <CampoCatalogo campo={c} props={props} contexto={contexto} vacio={vacio(c)} alElegir={c.tipo === 'grupo' ? alElegirGrupo : undefined} />
            ) : c.tipo === 'select' ? (
              <select {...props}>
                <option value="">{vacio(c)}</option>
                {c.opciones.map((o) => <option key={o} value={o}>{etiqueta(o.toLowerCase().replace(/_/g, ' '))}</option>)}
              </select>
            ) : c.tipo === 'textarea' ? (
              <textarea rows={4} placeholder={c.ayuda} {...props} />
            ) : (
              <input type={c.tipo === 'date' ? 'date' : 'text'} inputMode={c.tipo === 'number' ? 'decimal' : undefined}
                placeholder={c.ayuda} {...props} />
            )}
          </label>
        );
      })}
      <div className="acciones">
        <button type="submit" disabled={ocupado}>{ocupado ? 'Procesando…' : boton}</button>
        {secundario}
      </div>
    </form>
  );
}

// columnas: [[clave, titulo?, formato?(fila) ]]; sin columnas usa las llaves de la primera fila.
// Con más de 5 filas aparece un buscador que filtra en vivo.
export function Tabla({ filas, columnas }) {
  const [filtro, setFiltro] = useState('');
  if (!filas.length) return <p className="vacio">Sin resultados.</p>;
  const cols = columnas ?? Object.keys(filas[0]).filter((k) => typeof filas[0][k] !== 'object' || filas[0][k] === null).map((k) => [k]);
  const f = filtro.trim().toLowerCase();
  const visibles = f ? filas.filter((x) => JSON.stringify(x).toLowerCase().includes(f)) : filas;
  return (
    <>
      {filas.length > 5 && (
        <div className="filtro">
          <input type="search" placeholder="Buscar en la tabla…" aria-label="Buscar en la tabla" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          <span>{visibles.length} de {filas.length}</span>
        </div>
      )}
      <div className="desliza">
        <table>
          <thead><tr>{cols.map(([k, t]) => <th key={k}>{t ?? etiqueta(k)}</th>)}</tr></thead>
          <tbody>
            {visibles.map((fila, i) => (
              <tr key={i}>{cols.map(([k, , fmt]) => <td key={k}>{fmt ? fmt(fila) : celda(k, fila[k])}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Objeto -> tarjeta de datos; listas de objetos anidadas se muestran como tabla.
export function Detalle({ datos }) {
  const tabla = (v) => Array.isArray(v) && v.some((x) => typeof x === 'object');
  return (
    <dl className="detalle">
      {Object.entries(datos).map(([k, v]) => (
        <div key={k} className={tabla(v) ? 'ancho' : ''}>
          <dt>{etiqueta(k)}</dt>
          <dd>{tabla(v) ? <Tabla filas={v} /> : celda(k, v)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Resultado({ datos, columnas }) {
  if (datos == null) return null;
  if (Array.isArray(datos)) return <Tabla filas={datos} columnas={columnas} />;
  if (typeof datos === 'object') return <Detalle datos={datos} />;
  return <p>{String(datos)}</p>;
}

// Horario semanal: grupos [{ id, titulo, subtitulo, sesiones }] dibujados en una cuadrícula Lun–Sáb.
export function Horario({ grupos, resaltar = new Set() }) {
  const bloques = bloquesHorario(grupos);
  if (!bloques.length) return <p className="vacio">Aún no hay clases en el horario.</p>;
  const desde = Math.floor(Math.min(...bloques.map((b) => b.inicio)) / 60) * 60;
  const hasta = Math.ceil(Math.max(...bloques.map((b) => b.fin)) / 60) * 60;
  const dias = bloques.some((b) => b.dia === 5) ? 6 : 5;
  const px = 0.9; // pixeles por minuto
  const horas = Array.from({ length: (hasta - desde) / 60 }, (_, i) => desde + i * 60);
  const color = () => "#f6e9ee"; // un solo tono institucional
  return (
    <div className="horario" style={{ '--dias': dias }}>
      <div className="h-esquina" />
      {DIAS_SEMANA.slice(0, dias).map((d) => <div key={d} className="h-dia">{etiqueta(d.toLowerCase()).slice(0, 3)}</div>)}
      <div className="h-horas" style={{ height: (hasta - desde) * px }}>
        {horas.map((h) => <span key={h} style={{ top: (h - desde) * px }}>{String(h / 60).padStart(2, '0')}:00</span>)}
      </div>
      {DIAS_SEMANA.slice(0, dias).map((d, i) => (
        <div key={d} className="h-columna" style={{ height: (hasta - desde) * px }}>
          {horas.map((h) => <i key={h} style={{ top: (h - desde) * px }} />)}
          {bloques.filter((b) => b.dia === i).map((b, j) => (
            <div key={j} className={`h-clase ${resaltar.has(b.id) ? 'choque' : ''}`}
              style={{ top: (b.inicio - desde) * px, height: (b.fin - b.inicio) * px, background: resaltar.has(b.id) ? undefined : color(b.id) }}
              title={`${b.titulo} · ${b.texto} · Aula ${b.aula}`}>
              <strong>{b.titulo}</strong><small>{b.texto} · {b.aula}</small>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// Solo para Administrador: elige la boleta del alumno sobre el que trabaja.
export function SelectorBoleta({ onElegir }) {
  const [texto, setTexto] = useState('');
  const valida = /^\d{10}$/.test(texto);
  return (
    <form className="acciones selector" onSubmit={(e) => { e.preventDefault(); if (valida) onElegir(texto); }}>
      <label><span>Boleta del alumno</span><input value={texto} onChange={(e) => setTexto(e.target.value.trim())} inputMode="numeric" maxLength={10} placeholder="2027630001" /></label>
      <button type="submit" disabled={!valida}>Usar boleta</button>
    </form>
  );
}

// Corre una acción asíncrona mostrando "ocupado" y los errores del contrato.
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [errores, setErrores] = useState([]);
  async function ejecutar(accion) {
    setOcupado(true);
    setErrores([]);
    try { return await accion(); } catch (e) { setErrores(e.lineas ?? [e.message]); } finally { setOcupado(false); }
  }
  return { ocupado, errores, ejecutar };
}

// Bloque con título: formulario -> llamada a la API -> resultado.
// fijos: valores que no se piden (p. ej. la boleta del alumno que inició sesión).
// ruta(v) -> '/ruta' ; query(v) y cuerpo(v) opcionales (por omisión: GET manda v como query, el resto como cuerpo).
// transformar(datos) -> filas para la tabla; vista(datos) -> JSX propio en lugar de la tabla. auto: consulta al abrir y cada vez que otra acción guarda algo.
// Las acciones (POST/PUT/PATCH) se muestran plegadas para que la pantalla empiece por la información.
export function Bloque({ titulo, descripcion, campos = [], fijos = {}, metodo = 'GET', ruta, query, cuerpo, boton, columnas, transformar, auto, exito, abierto, vista }) {
  const visibles = campos.filter((c) => !(c.nombre in fijos));
  const { ocupado, errores, ejecutar } = useAccion();
  const [datos, setDatos] = useState(null);
  const [ultimo, setUltimo] = useState(null);
  const esConsulta = metodo === 'GET';

  const enviar = (texto) => ejecutar(async () => {
    const v = { ...convertir(visibles, texto), ...fijos };
    let r;
    try {
      r = await api(metodo, ruta(v), {
        query: query ? query(v) : esConsulta ? v : undefined,
        cuerpo: cuerpo ? cuerpo(v) : esConsulta ? undefined : v,
      });
    } catch (e) {
      if (esConsulta) setDatos(null); // si la consulta falla no se queda el resultado de la búsqueda anterior
      throw e;
    }
    setDatos(transformar ? transformar(r) : r);
    setUltimo(texto);
    if (!esConsulta) { toast(exito ?? `${titulo}: listo.`); avisarCambio(); }
  });

  useEffect(() => { if (auto) enviar({}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useAlCambiar(() => { if (esConsulta && ultimo && !ocupado) enviar(ultimo); });

  const contenido = (
    <>
      {descripcion && <p className="ayuda">{descripcion}</p>}
      {(visibles.length > 0 || !auto) && (
        <Formulario campos={visibles} fijos={fijos} esConsulta={esConsulta} boton={boton ?? (esConsulta ? 'Consultar' : 'Guardar')} alEnviar={enviar} ocupado={ocupado}
          secundario={esConsulta && datos != null && <button type="button" className="secundario" onClick={() => enviar(ultimo ?? {})}>Actualizar</button>} />
      )}
      {auto && visibles.length === 0 && <button className="secundario" onClick={() => enviar({})} disabled={ocupado}>Actualizar</button>}
      {ocupado && <Cargando />}
      <Errores lineas={errores} />
      {datos != null && (vista ? vista(datos) : <Resultado datos={datos} columnas={columnas} />)}
    </>
  );

  if (!esConsulta && !abierto) {
    return (
      <details className="bloque accion">
        <summary>{titulo}</summary>
        {contenido}
      </details>
    );
  }
  return (
    <section className="bloque">
      <h2>{titulo}</h2>
      {contenido}
    </section>
  );
}
