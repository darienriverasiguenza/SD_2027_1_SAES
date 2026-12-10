import { useEffect, useState } from 'react';
import { Authenticator, View } from '@aws-amplify/ui-react';
import { api, sesion } from './api.js';
import { PERIODO, Toasts, limitarGruposA } from './comunes.jsx';
import { ADMIN, ALUMNO, DOCENTE } from './modulos/roles.js';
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
  useEffect(() => {
    sesion().then((u) => {
      // Un docente solo trabaja con los grupos que tiene asignados en GC-3.
      promesaMisGrupos = null;
      limitarGruposA(u.roles.includes(DOCENTE) && !u.roles.includes(ADMIN) ? misGrupos() : null);
      setUsuario(u);
    });
  }, []);
  useEffect(() => setMenuAbierto(false), [hash]);
  if (!usuario) return <div className="pantalla-carga"><span className="giro" aria-hidden="true" /> Preparando tu portal…</div>;

  const menu = MODULOS
    .map(([nombre, pantallas]) => [nombre, pantallas.filter((p) => p.roles.some((r) => usuario.roles.includes(r)))])
    .filter(([, pantallas]) => pantallas.length);
  const todas = menu.flatMap(([nombre, p]) => p.map((x) => ({ ...x, modulo: nombre })));
  const actual = todas.find((p) => p.id === hash);
  const esAdmin = usuario.roles.includes(ADMIN);

  return (
    <>
      <header className="barra">
        <button className="hamburguesa" aria-label="Abrir menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(!menuAbierto)}>Menú</button>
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
            <a href="#" className="inicio" aria-current={!actual ? 'page' : undefined}>Inicio</a>
            {menu.map(([nombre, pantallas]) => (
              <div key={nombre}>
                <h3>{nombre}</h3>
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

// Ids de los grupos asignados al docente que inició sesión (vacío si GC-3 no lo tiene ligado).
let promesaMisGrupos = null;
function misGrupos() {
  promesaMisGrupos ??= api('GET', '/docentes/yo/carga-academica', { query: { periodo: PERIODO } })
    .then((c) => new Set(c.materias.flatMap((m) => m.grupos.map((g) => g.idGrupo))), () => new Set());
  return promesaMisGrupos;
}

// Cifras rápidas por rol; si una consulta falla se muestra "—" sin romper la página.
const CIFRAS = {
  [ALUMNO]: (u) => [
    ['Materias inscritas', () => api('GET', '/inscripciones', { query: { boleta: u.boleta, periodo: PERIODO } }).then((l) => l.filter((i) => i.estado === 'ACTIVA').length), '#mis-inscripciones'],
    ['Grupos con lugares', () => api('GET', '/grupos', { query: { periodo: PERIODO } }).then((l) => l.filter((g) => g.disponibles > 0).length), '#oferta'],
  ],
  [DOCENTE]: () => [
    ['Solicitudes de corrección', () => api('GET', '/solicitudes-correccion').then((l) => l.length), '#correcciones'],
    ['Mis grupos', () => misGrupos().then((s) => s.size), '#mi-carga'],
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
  const rol = [ADMIN, DOCENTE, ALUMNO].find((r) => usuario.roles.includes(r));
  const cifras = rol ? CIFRAS[rol](usuario) : [];
  return (
    <div className="aparece">
      <header className="encabezado-inicio">
        <h1>Inicio</h1>
        <p className="subtitulo">Periodo escolar {PERIODO} · {usuario.roles.join(', ')} · {usuario.boleta}</p>
      </header>
      {cifras.length > 0 && <div className="cifras">{cifras.map(([t, p, e]) => <Cifra key={t} titulo={t} pedir={p} enlace={e} />)}</div>}
      <h2>Accesos</h2>
      {menu.map(([nombre, pantallas]) => (
        <section key={nombre} className="grupo-accesos">
          <h3>{nombre}</h3>
          <div className="accesos">
            {pantallas.map((p) => (
              <a key={p.id} href={`#${p.id}`} className="acceso">
                <strong>{p.titulo}</strong>
                {p.descripcion && <small>{p.descripcion}</small>}
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
