import { useEffect, useState } from 'react';
import { Authenticator, View } from '@aws-amplify/ui-react';
import { api, sesion } from './api.js';
import { PERIODO, Toasts } from './comunes.jsx';
import { ADMIN, ALUMNO, DOCENTE } from './modulos/roles.js';
import gc1 from './modulos/gc1.jsx';
import gc2 from './modulos/gc2.jsx';
import gc3 from './modulos/gc3.jsx';
import gc4 from './modulos/gc4.jsx';
import gc5 from './modulos/gc5.jsx';
import gc6 from './modulos/gc6.jsx';

const MODULOS = [
  ['Inscripciones', '📝', gc5], ['Calificaciones', '🎓', gc6], ['Oferta académica', '📚', gc4],
  ['Alumnos', '👥', gc2], ['Docentes', '🧑‍🏫', gc3], ['Cuenta', '⚙️', gc1],
];

// Las altas de cuentas son de GC-2, por eso no hay registro (hideSignUp).
const campos = { signIn: { username: { label: 'Boleta o número de empleado', placeholder: '10 dígitos' } } };
const cabeceraLogin = {
  Header: () => (
    <View className="login-cabeza">
      <div className="logo">SAES</div>
      <p>Sistema de Administración Escolar</p>
    </View>
  ),
};

export default function App() {
  return (
    <Authenticator hideSignUp formFields={campos} components={cabeceraLogin}>
      {({ signOut }) => <Portal salir={signOut} />}
    </Authenticator>
  );
}

function usarHash() {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const cambio = () => { setHash(location.hash.slice(1)); scrollTo({ top: 0, behavior: 'smooth' }); };
    addEventListener('hashchange', cambio);
    return () => removeEventListener('hashchange', cambio);
  }, []);
  return hash;
}

const iniciales = (u) => (u.roles[0] ?? '?').slice(0, 1) + String(u.boleta ?? '').slice(-2);

function Portal({ salir }) {
  const [usuario, setUsuario] = useState(null);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const hash = usarHash();
  useEffect(() => { sesion().then(setUsuario); }, []);
  useEffect(() => setMenuAbierto(false), [hash]);
  if (!usuario) return <div className="pantalla-carga"><span className="giro" aria-hidden="true" /> Preparando tu portal…</div>;

  const menu = MODULOS
    .map(([nombre, icono, pantallas]) => [nombre, icono, pantallas.filter((p) => p.roles.some((r) => usuario.roles.includes(r)))])
    .filter(([, , pantallas]) => pantallas.length);
  const todas = menu.flatMap(([nombre, icono, p]) => p.map((x) => ({ ...x, modulo: nombre, icono })));
  const actual = todas.find((p) => p.id === hash);
  const esAdmin = usuario.roles.includes(ADMIN);

  return (
    <>
      <header className="barra">
        <button className="hamburguesa" aria-label="Abrir menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(!menuAbierto)}>☰</button>
        <a href="#" className="marca">SAES <small>Periodo {PERIODO}</small></a>
        <div className="perfil">
          <span className="avatar" aria-hidden="true">{iniciales(usuario)}</span>
          <span className="perfil-texto"><strong>{usuario.boleta}</strong><small>{usuario.roles.join(', ') || 'sin rol'}</small></span>
          <button onClick={salir}>Salir</button>
        </div>
      </header>
      {!todas.length ? (
        <main className="contenido"><div className="aviso">Tu cuenta no tiene un rol asignado (Alumno, Docente o Administrador). Pide a la administración que te lo asigne.</div></main>
      ) : (
        <div className="marco">
          <nav className={`menu ${menuAbierto ? 'abierto' : ''}`} aria-label="Pantallas">
            <a href="#" className="inicio" aria-current={!actual ? 'page' : undefined}>🏠 Inicio</a>
            {menu.map(([nombre, icono, pantallas]) => (
              <div key={nombre}>
                <h3><span aria-hidden="true">{icono}</span> {nombre}</h3>
                {pantallas.map((p) => (
                  <a key={p.id} href={`#${p.id}`} aria-current={p.id === actual?.id ? 'page' : undefined}>{p.titulo}</a>
                ))}
              </div>
            ))}
          </nav>
          {menuAbierto && <div className="velo" onClick={() => setMenuAbierto(false)} />}
          <main className="contenido">
            {actual ? (
              <div className="aparece" key={actual.id}>
                <p className="migas"><a href="#">Inicio</a> › {actual.modulo}</p>
                <h1>{actual.titulo}</h1>
                {actual.descripcion && <p className="subtitulo">{actual.descripcion}</p>}
                <actual.Pantalla usuario={usuario} esAdmin={esAdmin} />
              </div>
            ) : (
              <Inicio usuario={usuario} menu={menu} />
            )}
          </main>
        </div>
      )}
      <Toasts />
    </>
  );
}

// Cifras rápidas por rol; si una consulta falla se muestra "—" sin romper la página.
const CIFRAS = {
  [ALUMNO]: (u) => [
    ['Materias inscritas', () => api('GET', '/inscripciones', { query: { boleta: u.boleta, periodo: PERIODO } }).then((l) => l.filter((i) => i.estado === 'ACTIVA').length), '#mis-inscripciones'],
    ['Grupos con lugares', () => api('GET', '/grupos', { query: { periodo: PERIODO } }).then((l) => l.filter((g) => g.disponibles > 0).length), '#oferta'],
  ],
  [DOCENTE]: () => [
    ['Solicitudes de corrección', () => api('GET', '/solicitudes-correccion').then((l) => l.length), '#correcciones'],
    ['Grupos del periodo', () => api('GET', '/grupos', { query: { periodo: PERIODO } }).then((l) => l.length), '#captura'],
  ],
  [ADMIN]: () => [
    ['Docentes', () => api('GET', '/docentes').then((l) => l.length), '#docentes'],
    ['Grupos del periodo', () => api('GET', '/grupos', { query: { periodo: PERIODO } }).then((l) => l.length), '#grupos'],
    ['Movimientos pendientes', () => api('GET', '/movimientos-academicos', { query: { estado: 'PENDIENTE' } }).then((l) => l.length), '#bitacora'],
    ['Correcciones pendientes', () => api('GET', '/solicitudes-correccion', { query: { estado: 'PENDIENTE' } }).then((l) => l.length), '#correcciones'],
  ],
};

function Cifra({ titulo, pedir, enlace }) {
  const [valor, setValor] = useState(undefined);
  useEffect(() => { pedir().then(setValor, () => setValor(null)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <a className="cifra" href={enlace}>
      <strong>{valor === undefined ? <span className="esqueleto" /> : valor ?? '—'}</strong>
      <small>{titulo}</small>
    </a>
  );
}

function Inicio({ usuario, menu }) {
  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  const rol = [ADMIN, DOCENTE, ALUMNO].find((r) => usuario.roles.includes(r));
  const cifras = rol ? CIFRAS[rol](usuario) : [];
  return (
    <div className="aparece">
      <section className="bienvenida">
        <h1>{saludo} 👋</h1>
        <p>Sesión iniciada como <strong>{usuario.boleta}</strong> ({usuario.roles.join(', ')}). Periodo escolar <strong>{PERIODO}</strong>.</p>
      </section>
      {cifras.length > 0 && <div className="cifras">{cifras.map(([t, p, e]) => <Cifra key={t} titulo={t} pedir={p} enlace={e} />)}</div>}
      <h2>¿Qué quieres hacer?</h2>
      {menu.map(([nombre, icono, pantallas]) => (
        <section key={nombre} className="grupo-accesos">
          <h3>{icono} {nombre}</h3>
          <div className="accesos">
            {pantallas.map((p) => (
              <a key={p.id} href={`#${p.id}`} className="acceso">
                <strong>{p.titulo}</strong>
                {p.descripcion && <small>{p.descripcion}</small>}
                <span className="flecha" aria-hidden="true">→</span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
