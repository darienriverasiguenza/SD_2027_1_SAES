// Inscripción y reinscripción: elegibilidad -> elegir grupos (con horario en vivo) -> validación automática -> confirmar.
// Contrato GC-5: GET /inscripciones/elegibilidad, POST /inscripciones/validacion, POST /inscripciones | /reinscripciones,
// GET /reinscripciones/{folio}/comprobante. La oferta sale de GC-4: GET /oferta-academica.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { MOTIVOS_ELEGIBILIDAD, aplanarOferta, choques, leerIdsGrupo, mismaSeleccion } from '../logica.js';
import { Cargando, Errores, Horario, PERIODO, SelectorBoleta, avisarCambio, toast, useAccion } from '../comunes.jsx';
import { Cupo } from './gc4.jsx';

const TEXTOS = {
  INSCRIPCION: { titulo: 'Inscripción', ruta: '/inscripciones', verbo: 'inscripción' },
  REINSCRIPCION: { titulo: 'Reinscripción', ruta: '/reinscripciones', verbo: 'reinscripción' },
};

export default function Inscripcion({ usuario, esAdmin, tipo = 'INSCRIPCION' }) {
  const [boleta, setBoleta] = useState(esAdmin ? '' : usuario.boleta);
  return (
    <section>
      {esAdmin && <SelectorBoleta onElegir={setBoleta} />}
      {boleta && <Proceso key={boleta} boleta={boleta} tipo={tipo} />}
      {tipo === 'REINSCRIPCION' && boleta && <DescargarComprobante boleta={boleta} />}
    </section>
  );
}

function Proceso({ boleta, tipo }) {
  const t = TEXTOS[tipo];
  const [elegibilidad, setElegibilidad] = useState(null);
  const [oferta, setOferta] = useState(undefined); // undefined: cargando · null: GC-4 no respondió
  const [elegidos, setElegidos] = useState([]);
  const [textoIds, setTextoIds] = useState('');
  const [validacion, setValidacion] = useState(null);
  const [validadoPara, setValidadoPara] = useState(null);
  const [registro, setRegistro] = useState(null);
  const [yaInscritos, setYaInscritos] = useState([]);
  const { ocupado, errores, ejecutar } = useAccion();

  useEffect(() => {
    ejecutar(async () => setElegibilidad(await api('GET', '/inscripciones/elegibilidad', { query: { boleta, tipoProceso: tipo } })));
    // Si GC-4 falla, el alumno puede escribir los ids de grupo a mano para no quedar bloqueado.
    api('GET', '/oferta-academica', { query: { periodo: PERIODO } }).then((o) => setOferta(aplanarOferta(o)), () => setOferta(null));
    api('GET', '/inscripciones', { query: { boleta, periodo: PERIODO } })
      .then((l) => setYaInscritos(l.filter((i) => i.estado === 'ACTIVA').map((i) => i.idGrupo)), () => {});
  }, [boleta, tipo]); // eslint-disable-line react-hooks/exhaustive-deps

  const ids = oferta ? elegidos : leerIdsGrupo(textoIds);

  // Validación automática con GC-5 cada vez que cambia la selección (espera medio segundo a que el alumno termine).
  useEffect(() => {
    setValidacion(null);
    setValidadoPara(null);
    if (!ids?.length || !elegibilidad?.esElegible) return undefined;
    const temporizador = setTimeout(() => {
      api('POST', '/inscripciones/validacion', { cuerpo: { boleta, periodo: PERIODO, tipoOperacion: tipo, grupos: ids } })
        .then((r) => { setValidacion(r); setValidadoPara(r.valido ? ids : null); },
          (e) => setValidacion({ valido: false, mensaje: e.message, errores: [] }));
    }, 500);
    return () => clearTimeout(temporizador);
  }, [JSON.stringify(ids), elegibilidad]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmar = () => ejecutar(async () => {
    const r = await api('POST', t.ruta, { cuerpo: { boleta, periodo: PERIODO, grupos: ids } });
    setRegistro(r);
    toast(`${t.titulo} confirmada. Folio ${r.folio}.`);
    avisarCambio();
  });

  if (registro) {
    return (
      <div className="exito-grande" role="status">
        <h2>{t.titulo} {registro.estado.toLowerCase()}</h2>
        <p>Tu folio es <strong>{registro.folio}</strong>. Puedes revisar tus materias y tu horario en “Mis inscripciones”.</p>
        <div className="acciones centro">
          <a className="boton" href="#mis-inscripciones">Ver mis inscripciones</a>
          {tipo === 'REINSCRIPCION' && <BotonComprobante boleta={boleta} folio={registro.folio} />}
        </div>
      </div>
    );
  }
  if (!elegibilidad) return errores.length ? <Errores lineas={errores} /> : <Cargando texto="Revisando si puedes inscribirte…" />;
  if (!elegibilidad.esElegible) {
    return <div className="aviso" role="alert">{MOTIVOS_ELEGIBILIDAD[elegibilidad.motivo] ?? `No puedes hacer tu ${t.verbo}.`}</div>;
  }

  const seleccion = (oferta ?? []).filter((g) => elegidos.includes(g.id));
  // Lo ya inscrito también va en el horario, para ver el choque ahí y no solo en el mensaje.
  const inscritas = (oferta ?? []).filter((g) => yaInscritos.includes(g.id));
  const enChoque = choques([...inscritas, ...seleccion]);
  const creditos = seleccion.reduce((s, g) => s + Number(g.creditos ?? 0), 0);
  const alternar = (g) => setElegidos(elegidos.includes(g.id) ? elegidos.filter((x) => x !== g.id) : [...elegidos, g.id]);
  const porMateria = Object.entries(agrupar(oferta ?? []));
  const puedeConfirmar = !ocupado && mismaSeleccion(validadoPara, ids);

  return (
    <div className="inscripcion">
      <div className="columna-grupos">
        <h2>1. Elige tus grupos</h2>
        <p className="ayuda">Selecciona un grupo para agregarlo. Solo puedes elegir un grupo por materia; el horario se arma a la derecha.</p>
        {oferta === undefined && <Cargando texto="Cargando oferta académica…" />}
        {porMateria.map(([materia, grupos]) => {
          const otraElegida = grupos.find((g) => elegidos.includes(g.id));
          return (
            <fieldset key={materia} className="materia">
              <legend>{materia} <small>{Number(grupos[0].creditos)} créditos</small></legend>
              {grupos.map((g) => {
                const elegido = elegidos.includes(g.id);
                const lleno = g.disponibles != null && g.disponibles < 1;
                const inscrito = yaInscritos.includes(g.id);
                const bloqueado = lleno || inscrito || (otraElegida && !elegido);
                return (
                  <button key={g.id} type="button" aria-pressed={elegido} disabled={bloqueado && !elegido}
                    aria-label={`${g.nombreMateria}, grupo ${g.grupo}, ${g.horario || 'sin horario'}, ${inscrito ? 'ya inscrito' : lleno ? 'sin lugares' : `${g.disponibles} lugares`}`}
                    className={`grupo-tarjeta ${elegido ? 'elegido' : ''} ${elegido && enChoque.has(g.id) ? 'choque' : ''}`}
                    onClick={() => alternar(g)}>
                    <span className="marca" aria-hidden="true" />
                    <b>{g.grupo}</b>
                    <span className="sesiones">{g.horario || 'Sin horario'}</span>
                    {inscrito ? <span className="chip bien">Ya inscrito</span> : <Cupo disponibles={g.disponibles} cupoTotal={g.cupoTotal} />}
                  </button>
                );
              })}
            </fieldset>
          );
        })}
        {oferta === null && (
          <label>
            <span>La oferta académica (GC-4) no respondió. Escribe los ids de grupo separados por comas:</span>
            <input value={textoIds} onChange={(e) => setTextoIds(e.target.value)} placeholder="1, 2" />
          </label>
        )}
      </div>

      <aside className="columna-resumen">
        <h2>2. Revisa y confirma</h2>
        {inscritas.length > 0 && <p className="ayuda">Tu horario ya incluye {inscritas.length} materia(s) inscrita(s).</p>}
        <div className="resumen-cifras">
          <div><strong>{ids?.length ?? 0}</strong><small>materias</small></div>
          <div><strong>{creditos}</strong><small>créditos</small></div>
        </div>
        {oferta && <Horario resaltar={enChoque} grupos={[
          ...inscritas.map((g) => ({ id: g.id, titulo: `${g.claveMateria} ${g.grupo} (inscrita)`, sesiones: g.sesiones })),
          ...seleccion.map((g) => ({ id: g.id, titulo: `${g.claveMateria} ${g.grupo}`, sesiones: g.sesiones })),
        ]} />}
        {enChoque.size > 0 && <div className="aviso error">Hay grupos que se enciman en tu horario (marcados en rojo).</div>}
        {ids?.length > 0 && !validacion && <Cargando texto="Validando con Control Escolar…" />}
        {validacion && (
          <div className={`aviso ${validacion.valido ? 'exito' : 'error'}`} role="status">
            <p>{validacion.mensaje}</p>
            {validacion.errores?.length > 0 && <ul>{validacion.errores.map((e, i) => <li key={i}>{e.detalle}</li>)}</ul>}
          </div>
        )}
        <Errores lineas={errores} />
        <button className="principal" onClick={confirmar} disabled={!puedeConfirmar}>
          {ocupado ? 'Confirmando…' : `Confirmar ${t.verbo}`}
        </button>
      </aside>
    </div>
  );
}

// Filas de la oferta agrupadas por materia (respeta el orden de GC-4).
function agrupar(lista) {
  return lista.reduce((m, g) => ({ ...m, [g.materia]: [...(m[g.materia] ?? []), g] }), {});
}

function BotonComprobante({ boleta, folio }) {
  const { ocupado, errores, ejecutar } = useAccion();
  const descargar = () => ejecutar(async () => {
    const pdf = await api('GET', `/reinscripciones/${encodeURIComponent(folio)}/comprobante`, { query: { boleta }, binario: true });
    const url = URL.createObjectURL(pdf);
    const a = Object.assign(document.createElement('a'), { href: url, download: `comprobante-${folio}.pdf` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  return (
    <>
      <button className="secundario" onClick={descargar} disabled={ocupado}>Descargar comprobante (PDF)</button>
      <Errores lineas={errores} />
    </>
  );
}

function DescargarComprobante({ boleta }) {
  const [folio, setFolio] = useState('');
  return (
    <details className="bloque accion">
      <summary>Comprobante de una reinscripción anterior</summary>
      <label><span>Folio</span><input value={folio} onChange={(e) => setFolio(e.target.value.trim())} placeholder="R-2027-1-000123" /></label>
      {folio && <div className="acciones"><BotonComprobante key={folio} boleta={boleta} folio={folio} /></div>}
    </details>
  );
}
