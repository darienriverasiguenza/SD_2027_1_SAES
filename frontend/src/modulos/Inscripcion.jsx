// Inscripción y reinscripción: elegibilidad -> elegir grupos -> validar -> confirmar (-> comprobante).
// Contrato GC-5: GET /inscripciones/elegibilidad, POST /inscripciones/validacion, POST /inscripciones | /reinscripciones,
// GET /reinscripciones/{folio}/comprobante. La oferta sale de GC-4: GET /oferta-academica.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { MOTIVOS_ELEGIBILIDAD, aplanarOferta, leerIdsGrupo, mismaSeleccion } from '../logica.js';
import { Errores, PERIODO, SelectorBoleta, Tabla, useAccion } from '../comunes.jsx';

const TEXTOS = {
  INSCRIPCION: { titulo: 'Inscripción', ruta: '/inscripciones', verbo: 'inscripción' },
  REINSCRIPCION: { titulo: 'Reinscripción', ruta: '/reinscripciones', verbo: 'reinscripción' },
};

export default function Inscripcion({ usuario, esAdmin, tipo = 'INSCRIPCION' }) {
  const [boleta, setBoleta] = useState(esAdmin ? '' : usuario.boleta);
  return (
    <section>
      <p className="subtitulo">Periodo {PERIODO}</p>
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
  const { ocupado, errores, ejecutar } = useAccion();

  useEffect(() => {
    ejecutar(async () => setElegibilidad(await api('GET', '/inscripciones/elegibilidad', { query: { boleta, tipoProceso: tipo } })));
    // Si GC-4 falla, el alumno puede escribir los ids de grupo a mano para no quedar bloqueado.
    api('GET', '/oferta-academica', { query: { periodo: PERIODO } }).then((o) => setOferta(aplanarOferta(o)), () => setOferta(null));
  }, [boleta, tipo]); // eslint-disable-line react-hooks/exhaustive-deps

  const ids = oferta ? elegidos : leerIdsGrupo(textoIds);

  const validar = () => ejecutar(async () => {
    const r = await api('POST', '/inscripciones/validacion',
      { cuerpo: { boleta, periodo: PERIODO, tipoOperacion: tipo, grupos: ids } });
    setValidacion(r);
    setValidadoPara(r.valido ? ids : null);
  });

  const confirmar = () => ejecutar(async () => {
    setRegistro(await api('POST', t.ruta, { cuerpo: { boleta, periodo: PERIODO, grupos: ids } }));
  });

  if (registro) {
    return (
      <div className="aviso exito" role="status">
        <p>{t.titulo} {registro.estado.toLowerCase()}. Folio <strong>{registro.folio}</strong>. Revísala en “Mis inscripciones”.</p>
        {tipo === 'REINSCRIPCION' && <BotonComprobante boleta={boleta} folio={registro.folio} />}
      </div>
    );
  }
  if (!elegibilidad) return errores.length ? <Errores lineas={errores} /> : <p>Revisando elegibilidad…</p>;
  if (!elegibilidad.esElegible) {
    return <div className="aviso" role="alert">{MOTIVOS_ELEGIBILIDAD[elegibilidad.motivo] ?? `No puedes hacer tu ${t.verbo}.`}</div>;
  }

  const marcar = (id, si) => setElegidos(si ? [...elegidos, id] : elegidos.filter((x) => x !== id));
  return (
    <>
      <h2>1. Elige tus grupos</h2>
      {oferta === undefined && <p>Cargando oferta académica…</p>}
      {oferta && (
        <Tabla filas={oferta} columnas={[
          ['elegir', 'Elegir', (g) => (
            <input type="checkbox" aria-label={`Grupo ${g.grupo} de ${g.materia}`} checked={elegidos.includes(g.id)}
              disabled={g.disponibles != null && g.disponibles < 1} onChange={(e) => marcar(g.id, e.target.checked)} />
          )],
          ['materia'], ['grupo'], ['horario'], ['disponibles', 'Lugares'],
        ]} />
      )}
      {oferta === null && (
        <label>
          La oferta académica (GC-4) no respondió. Escribe los ids de grupo separados por comas:
          <input value={textoIds} onChange={(e) => setTextoIds(e.target.value)} placeholder="1, 2" />
        </label>
      )}

      <h2>2. Valida y confirma</h2>
      <div className="acciones">
        <button onClick={validar} disabled={ocupado || !ids?.length}>Validar selección</button>
        <button onClick={confirmar} disabled={ocupado || !mismaSeleccion(validadoPara, ids)}>Confirmar {t.verbo}</button>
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
      <div className="acciones"><button onClick={descargar} disabled={ocupado}>Descargar comprobante (PDF)</button></div>
      <Errores lineas={errores} />
    </>
  );
}

function DescargarComprobante({ boleta }) {
  const [folio, setFolio] = useState('');
  return (
    <section className="bloque">
      <h2>Comprobante de una reinscripción anterior</h2>
      <label>Folio <input value={folio} onChange={(e) => setFolio(e.target.value.trim())} placeholder="R-2027-1-000123" /></label>
      {folio && <BotonComprobante key={folio} boleta={boleta} folio={folio} />}
    </section>
  );
}
