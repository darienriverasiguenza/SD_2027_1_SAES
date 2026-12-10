// Tarea "Consulta de inscripciones": materias y grupos inscritos, su estado y el horario de la semana.
// Contrato GC-5: GET /inscripciones?boleta&periodo. El horario se toma de la oferta de GC-4.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { aplanarOferta } from '../logica.js';
import { Cargando, Chip, Errores, Horario, PERIODO, SelectorBoleta } from '../comunes.jsx';

export default function MisInscripciones({ usuario, esAdmin }) {
  const [boleta, setBoleta] = useState(esAdmin ? '' : usuario.boleta);
  const [lista, setLista] = useState(null);
  const [oferta, setOferta] = useState([]);
  const [errores, setErrores] = useState([]);

  useEffect(() => {
    if (!boleta) return;
    setLista(null);
    setErrores([]);
    api('GET', '/inscripciones', { query: { boleta, periodo: PERIODO } }).then(setLista, (e) => setErrores(e.lineas));
    api('GET', '/oferta-academica', { query: { periodo: PERIODO } }).then((o) => setOferta(aplanarOferta(o)), () => setOferta([]));
  }, [boleta]);

  const activas = (lista ?? []).filter((i) => i.estado === 'ACTIVA');
  const horario = activas.map((i) => ({
    id: i.idGrupo, titulo: `${i.claveMateria} ${i.claveGrupo}`,
    sesiones: oferta.find((g) => g.id === i.idGrupo)?.sesiones ?? [],
  }));

  return (
    <section>
      {esAdmin && <SelectorBoleta onElegir={setBoleta} />}
      <Errores lineas={errores} />
      {boleta && !lista && !errores.length && <Cargando />}
      {lista?.length === 0 && (
        <div className="vacio-grande">
          <p>Aún no tienes materias inscritas en {PERIODO}.</p>
          {!esAdmin && <a className="boton" href="#inscripcion">Ir a inscripción</a>}
        </div>
      )}
      {lista?.length > 0 && (
        <>
          <div className="tarjetas">
            {lista.map((i) => (
              <div key={i.idInscripcion} className={`tarjeta ${i.estado === 'BAJA' ? 'apagada' : ''}`}>
                <div className="tarjeta-cabeza"><strong>{i.nombreMateria}</strong><Chip valor={i.estado} /></div>
                <small>{i.claveMateria} · Grupo {i.claveGrupo}</small>
                <small>Inscrita el {new Date(i.fecha).toLocaleDateString('es-MX', { dateStyle: 'long' })}</small>
              </div>
            ))}
          </div>
          <h2>Horario de la semana</h2>
          <Horario grupos={horario} />
        </>
      )}
    </section>
  );
}
