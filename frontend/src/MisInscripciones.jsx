// Tarea "Consulta de inscripciones": materias y grupos inscritos y su estado.
// Contrato GC-5: GET /inscripciones?boleta&periodo.
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Errores, SelectorBoleta } from './comunes.jsx';

const PERIODO = import.meta.env.VITE_PERIODO;

export default function MisInscripciones({ usuario, esAdmin }) {
  const [boleta, setBoleta] = useState(esAdmin ? '' : usuario.boleta);
  const [lista, setLista] = useState(null);
  const [errores, setErrores] = useState([]);

  useEffect(() => {
    if (!boleta) return;
    setLista(null);
    setErrores([]);
    api('GET', '/inscripciones', { query: { boleta, periodo: PERIODO } })
      .then(setLista, (e) => setErrores(e.lineas));
  }, [boleta]);

  return (
    <section>
      <h1>{esAdmin ? 'Inscripciones del alumno' : 'Mis inscripciones'} · periodo {PERIODO}</h1>
      {esAdmin && <SelectorBoleta onElegir={setBoleta} />}
      <Errores lineas={errores} />
      {boleta && !lista && !errores.length && <p>Cargando…</p>}
      {lista?.length === 0 && <p>No hay inscripciones en este periodo.</p>}
      {lista?.length > 0 && (
        <table>
          <thead>
            <tr><th>Materia</th><th>Grupo</th><th>Fecha</th><th>Estado</th></tr>
          </thead>
          <tbody>
            {lista.map((i) => (
              <tr key={i.idInscripcion}>
                <td>{i.claveMateria} · {i.nombreMateria}</td>
                <td>{i.claveGrupo}</td>
                <td>{new Date(i.fecha).toLocaleString('es-MX')}</td>
                <td><span className={`estado ${i.estado.toLowerCase()}`}>{i.estado === 'ACTIVA' ? 'Activa' : 'Baja'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
