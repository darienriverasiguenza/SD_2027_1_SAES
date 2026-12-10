// Piezas reutilizables: cada pantalla del portal se arma con Consulta (GET -> tabla) y Accion (POST/PUT/PATCH).
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { convertir, etiqueta, textoCelda } from './logica.js';

export const PERIODO = import.meta.env.VITE_PERIODO;

export function Errores({ lineas }) {
  if (!lineas?.length) return null;
  return (
    <div className="aviso error" role="alert">
      {lineas.map((l, i) => <p key={i}>{l}</p>)}
    </div>
  );
}

// Solo para Administrador: elige la boleta del alumno sobre el que trabaja.
export function SelectorBoleta({ onElegir }) {
  const [texto, setTexto] = useState('');
  const valida = /^\d{10}$/.test(texto);
  return (
    <form className="acciones" onSubmit={(e) => { e.preventDefault(); if (valida) onElegir(texto); }}>
      <label>Boleta del alumno <input value={texto} onChange={(e) => setTexto(e.target.value.trim())} inputMode="numeric" maxLength={10} /></label>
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

// campos: [{ nombre, etiqueta?, tipo? (text|number|date|select|textarea), opciones?, requerido?, inicial?, ayuda? }]
export function Formulario({ campos, boton, alEnviar, ocupado }) {
  const [valores, setValores] = useState(() => Object.fromEntries(campos.map((c) => [c.nombre, c.inicial ?? ''])));
  const poner = (n, v) => setValores((x) => ({ ...x, [n]: v }));
  return (
    <form className="formulario" onSubmit={(e) => { e.preventDefault(); alEnviar(valores); }}>
      {campos.map((c) => {
        const props = { value: valores[c.nombre], required: c.requerido, onChange: (e) => poner(c.nombre, e.target.value) };
        return (
          <label key={c.nombre} className={c.tipo === 'textarea' ? 'ancho' : ''}>
            {c.etiqueta ?? etiqueta(c.nombre)}{c.requerido && ' *'}
            {c.tipo === 'select' ? (
              <select {...props}>
                <option value="">{c.requerido ? 'Elige…' : 'Todos'}</option>
                {c.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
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
      <div className="acciones"><button type="submit" disabled={ocupado}>{boton}</button></div>
    </form>
  );
}

// columnas: [[clave, titulo?, formato?(fila) ]]; sin columnas usa las llaves de la primera fila.
export function Tabla({ filas, columnas }) {
  if (!filas.length) return <p>Sin resultados.</p>;
  const cols = columnas ?? Object.keys(filas[0]).map((k) => [k]);
  return (
    <div className="desliza">
      <table>
        <thead><tr>{cols.map(([k, t]) => <th key={k}>{t ?? etiqueta(k)}</th>)}</tr></thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i}>{cols.map(([k, , fmt]) => <td key={k}>{fmt ? fmt(f) : textoCelda(k, f[k])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Objeto -> lista de definiciones; listas de objetos anidadas se muestran como tabla.
export function Detalle({ datos }) {
  return (
    <dl className="detalle">
      {Object.entries(datos).map(([k, v]) => (
        <div key={k} className={Array.isArray(v) && v.some((x) => typeof x === 'object') ? 'ancho' : ''}>
          <dt>{etiqueta(k)}</dt>
          <dd>{Array.isArray(v) && v.some((x) => typeof x === 'object') ? <Tabla filas={v} /> : textoCelda(k, v)}</dd>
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

// Bloque con título: formulario -> llamada a la API -> resultado.
// fijos: valores que no se piden (p. ej. la boleta del alumno que inició sesión).
// ruta(v) -> '/ruta' ; query(v) y cuerpo(v) opcionales (por omisión: GET manda v como query, el resto como cuerpo).
// transformar(datos) -> filas para la tabla. auto: consulta al abrir.
export function Bloque({ titulo, campos = [], fijos = {}, metodo = 'GET', ruta, query, cuerpo, boton, columnas, transformar, auto, exito }) {
  const visibles = campos.filter((c) => !(c.nombre in fijos));
  const { ocupado, errores, ejecutar } = useAccion();
  const [datos, setDatos] = useState(null);
  const [hecho, setHecho] = useState(false);

  const enviar = (texto) => ejecutar(async () => {
    setHecho(false);
    const v = { ...convertir(visibles, texto), ...fijos };
    const r = await api(metodo, ruta(v), {
      query: query ? query(v) : metodo === 'GET' ? v : undefined,
      cuerpo: cuerpo ? cuerpo(v) : metodo === 'GET' ? undefined : v,
    });
    setDatos(transformar ? transformar(r) : r);
    setHecho(true);
  });

  // shortcut: auto solo se dispara al abrir; para refrescar se usa el botón.
  useEffect(() => { if (auto) enviar({}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="bloque">
      <h2>{titulo}</h2>
      {(visibles.length > 0 || !auto) && (
        <Formulario campos={visibles} boton={boton ?? (metodo === 'GET' ? 'Consultar' : 'Guardar')} alEnviar={enviar} ocupado={ocupado} />
      )}
      {auto && visibles.length === 0 && <button className="secundario" onClick={() => enviar({})} disabled={ocupado}>Actualizar</button>}
      {ocupado && <p>Cargando…</p>}
      <Errores lineas={errores} />
      {hecho && metodo !== 'GET' && <div className="aviso exito" role="status">{exito ?? 'Listo, se guardó.'}</div>}
      <Resultado datos={datos} columnas={columnas} />
    </section>
  );
}
