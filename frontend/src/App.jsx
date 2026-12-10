import { useEffect, useState } from 'react';
import { Authenticator } from '@aws-amplify/ui-react';
import { sesion } from './api.js';
import { ADMIN } from './modulos/roles.js';
import gc1 from './modulos/gc1.jsx';
import gc2 from './modulos/gc2.jsx';
import gc3 from './modulos/gc3.jsx';
import gc4 from './modulos/gc4.jsx';
import gc5 from './modulos/gc5.jsx';
import gc6 from './modulos/gc6.jsx';

const MODULOS = [
  ['Inscripciones', gc5], ['Calificaciones', gc6], ['Oferta académica', gc4],
  ['Alumnos', gc2], ['Docentes', gc3], ['Cuenta', gc1],
];

// Las altas de cuentas son de GC-2, por eso no hay registro (hideSignUp).
const campos = { signIn: { username: { label: 'Boleta o número de empleado', placeholder: '10 dígitos' } } };

export default function App() {
  return (
    <Authenticator hideSignUp formFields={campos}>
      {({ signOut }) => <Portal salir={signOut} />}
    </Authenticator>
  );
}

function usarHash() {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const cambio = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', cambio);
    return () => removeEventListener('hashchange', cambio);
  }, []);
  return hash;
}

function Portal({ salir }) {
  const [usuario, setUsuario] = useState(null);
  const hash = usarHash();
  useEffect(() => { sesion().then(setUsuario); }, []);
  if (!usuario) return <p className="contenido">Cargando…</p>;

  const menu = MODULOS
    .map(([nombre, pantallas]) => [nombre, pantallas.filter((p) => p.roles.some((r) => usuario.roles.includes(r)))])
    .filter(([, pantallas]) => pantallas.length);
  const todas = menu.flatMap(([, p]) => p);
  const actual = todas.find((p) => p.id === hash) ?? todas[0];
  const esAdmin = usuario.roles.includes(ADMIN);

  return (
    <>
      <header className="barra">
        <strong>SAES</strong>
        <span>{usuario.boleta} · {usuario.roles.join(', ') || 'sin rol'} <button onClick={salir}>Salir</button></span>
      </header>
      {!actual ? (
        <main className="contenido"><p>Tu cuenta no tiene un rol asignado (Alumno, Docente o Administrador). Pide a la administración que te lo asigne.</p></main>
      ) : (
        <div className="marco">
          <nav className="menu" aria-label="Pantallas">
            {menu.map(([nombre, pantallas]) => (
              <div key={nombre}>
                <h3>{nombre}</h3>
                {pantallas.map((p) => (
                  <a key={p.id} href={`#${p.id}`} aria-current={p === actual ? 'page' : undefined}>{p.titulo}</a>
                ))}
              </div>
            ))}
          </nav>
          <main className="contenido">
            <h1>{actual.titulo}</h1>
            <actual.Pantalla key={actual.id} usuario={usuario} esAdmin={esAdmin} />
          </main>
        </div>
      )}
    </>
  );
}
