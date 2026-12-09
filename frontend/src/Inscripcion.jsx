// Tarea "Inscripción de un alumno": elegibilidad -> elegir grupos -> validar -> confirmar.
// Contrato GC-5: GET /inscripciones/elegibilidad, POST /inscripciones/validacion, POST /inscripciones.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { MOTIVOS_ELEGIBILIDAD, leerIdsGrupo, mismaSeleccion } from './logica.js';
import { Errores, SelectorBoleta } from './comunes.jsx';

const PERIODO = import.meta.env.VITE_PERIODO;

export default function Inscripcion({ usuario, esAdmin }) {
  const [boleta, setBoleta] = useState(esAdmin ? '' : usuario.boleta);
  return (
    <section>
      <h1>Inscripción · periodo {PERIODO}</h1>
      {esAdmin && <SelectorBoleta onElegir={setBoleta} />}
      {boleta && <Proceso key={boleta} boleta={boleta} />}
    </section>
  );
}

function Proceso({ boleta }) {
  const [elegibilidad, setElegibilidad] = useState(null);
  const [oferta, setOferta] = useState(undefined); // undefined: cargando · null: GC-4 no disponible
  const [elegidos, setElegidos] = useState([]);
  const [textoIds, setTextoIds] = useState('');
  const [validacion, setValidacion] = useState(null);
  const [validadoPara, setValidadoPara] = useState(null);
  const [registro, setRegistro] = useState(null);
  const [errores, setErrores] = useState([]);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api('GET', '/inscripciones/elegibilidad', { query: { boleta, tipoProceso: 'INSCRIPCION' } })
      .then(setElegibilidad, (e) => setErrores(e.lineas));
    // shortcut: si GC-4 no está desplegado, el alumno escribe los ids de grupo a mano; quitar cuando GC-4 esté en main.
    api('GET', '/grupos', { query: { periodo: PERIODO } }).then(setOferta, () => setOferta(null));
  }, [boleta]);

  const ids = oferta ? elegidos : leerIdsGrupo(textoIds);

  async function ejecutar(accion) {
    setOcupado(true);
    setErrores([]);
    try { await accion(); } catch (e) { setErrores(e.lineas ?? [String(e)]); } finally { setOcupado(false); }
  }

  const validar = () => ejecutar(async () => {
    const r = await api('POST', '/inscripciones/validacion',
      { cuerpo: { boleta, periodo: PERIODO, tipoOperacion: 'INSCRIPCION', grupos: ids } });
    setValidacion(r);
    setValidadoPara(r.valido ? ids : null);
  });

  const confirmar = () => ejecutar(async () => {
    setRegistro(await api('POST', '/inscripciones', { cuerpo: { boleta, periodo: PERIODO, grupos: ids } }));
  });

  if (registro) {
    return (
      <div className="aviso exito" role="status">
        Inscripción {registro.estado.toLowerCase()}. Folio <strong>{registro.folio}</strong>.
        Revísala en “Mis inscripciones”.
      </div>
    );
  }
  if (!elegibilidad) return errores.length ? <Errores lineas={errores} /> : <p>Revisando elegibilidad…</p>;
  if (!elegibilidad.esElegible) {
    return <div className="aviso" role="alert">{MOTIVOS_ELEGIBILIDAD[elegibilidad.motivo] ?? 'No puedes inscribirte.'}</div>;
  }

  return (
    <>
      <h2>1. Elige tus grupos</h2>
      {oferta === undefined && <p>Cargando oferta académica…</p>}
      {oferta && (
        <table>
          <thead><tr><th></th><th>Materia</th><th>Grupo</th><th>Lugares</th></tr></thead>
          <tbody>
            {oferta.map((g) => (
              <tr key={g.id}>
                <td>
                  <input type="checkbox" aria-label={`Grupo ${g.claveGrupo} de ${g.claveMateria}`}
                    checked={elegidos.includes(g.id)} disabled={g.disponibles < 1}
                    onChange={(e) => setElegidos(e.target.checked ? [...elegidos, g.id] : elegidos.filter((x) => x !== g.id))} />
                </td>
                <td>{g.claveMateria}</td><td>{g.claveGrupo}</td><td>{g.disponibles}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {oferta === null && (
        <label>
          La oferta académica (GC-4) aún no está disponible. Escribe los ids de grupo separados por comas:
          <input value={textoIds} onChange={(e) => setTextoIds(e.target.value)} placeholder="1, 2" />
        </label>
      )}

      <h2>2. Valida y confirma</h2>
      <div className="acciones">
        <button onClick={validar} disabled={ocupado || !ids?.length}>Validar selección</button>
        <button onClick={confirmar} disabled={ocupado || !mismaSeleccion(validadoPara, ids)}>Confirmar inscripción</button>
      </div>
      {validacion && (
        <div className={`aviso ${validacion.valido ? 'exito' : ''}`} role="status">
          <p>{validacion.mensaje}</p>
          <ul>{(validacion.errores ?? []).map((e, i) => <li key={i}>{e.detalle}</li>)}</ul>
        </div>
      )}
      <Errores lineas={errores} />
    </>
  );
}
