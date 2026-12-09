import { useEffect, useState } from 'react';
import { Authenticator } from '@aws-amplify/ui-react';
import { sesion } from './api.js';
import Inscripcion from './Inscripcion.jsx';
import MisInscripciones from './MisInscripciones.jsx';

// Las altas de cuentas son de GC-2, por eso no hay registro (hideSignUp).
const campos = { signIn: { username: { label: 'Boleta o número de empleado', placeholder: '10 dígitos' } } };

export default function App() {
  return (
    <Authenticator hideSignUp formFields={campos}>
      {({ signOut }) => <Portal salir={signOut} />}
    </Authenticator>
  );
}

function Portal({ salir }) {
  const [usuario, setUsuario] = useState(null);
  const [pantalla, setPantalla] = useState('inscripcion');
  useEffect(() => { sesion().then(setUsuario); }, []);
  if (!usuario) return <p className="contenido">Cargando…</p>;

  const esAdmin = usuario.roles.includes('Administrador');
  if (!esAdmin && !usuario.roles.includes('Alumno')) {
    return <Aviso salir={salir}>Estas pantallas son para alumnos y administradores.</Aviso>;
  }
  return (
    <>
      <header className="barra">
        <strong>SAES · Inscripciones</strong>
        <nav>
          <button aria-pressed={pantalla === 'inscripcion'} onClick={() => setPantalla('inscripcion')}>Inscribirme</button>
          <button aria-pressed={pantalla === 'consulta'} onClick={() => setPantalla('consulta')}>Mis inscripciones</button>
        </nav>
        <span>{usuario.boleta} <button onClick={salir}>Salir</button></span>
      </header>
      <main className="contenido">
        {pantalla === 'inscripcion'
          ? <Inscripcion usuario={usuario} esAdmin={esAdmin} />
          : <MisInscripciones usuario={usuario} esAdmin={esAdmin} />}
      </main>
    </>
  );
}

function Aviso({ children, salir }) {
  return <main className="contenido"><p>{children}</p><button onClick={salir}>Salir</button></main>;
}
