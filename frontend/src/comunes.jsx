import { useState } from 'react';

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
