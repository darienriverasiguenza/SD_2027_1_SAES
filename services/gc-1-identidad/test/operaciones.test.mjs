// Pruebas de GC-1 sin AWS: npm test  (o node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atender, OPERACIONES } from '../src/operaciones.mjs';

const evento = (nombre) =>
  JSON.parse(readFileSync(new URL(`../events/${nombre}.json`, import.meta.url), 'utf8'));

const conGrupos = (ev, grupos) => {
  ev.requestContext.authorizer.jwt.claims['cognito:groups'] = grupos;
  return ev;
};

const conCuerpo = (ev, cuerpo) => {
  ev.body = JSON.stringify(cuerpo);
  return ev;
};

const cuerpo = (r) => JSON.parse(r.body);

/** JWT de prueba (sin firma valida: solo se leen sus claims). */
const jwt = (claims) =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.firma`;

const tokensDe = (grupos) => ({
  AuthenticationResult: {
    AccessToken: jwt({ username: '2027350001', 'cognito:groups': grupos, token_use: 'access' }),
    IdToken: jwt({ 'cognito:username': '2027350001', token_use: 'id' }),
    RefreshToken: 'refresh-que-no-se-devuelve',
    ExpiresIn: 1800,
    TokenType: 'Bearer',
  },
});

const errorCognito = (name, message = name) => Object.assign(new Error(message), { name });

/** Doble de Cognito que registra las llamadas. */
function cognitoFalso(respuestas = {}) {
  const llamadas = [];
  const responder = (nombre, ...args) => {
    llamadas.push([nombre, ...args]);
    const r = respuestas[nombre];
    if (r instanceof Error) return Promise.reject(r);
    return Promise.resolve(typeof r === 'function' ? r(...args) : r);
  };
  return {
    llamadas,
    iniciarSesion: (...a) => responder('iniciarSesion', ...a),
    nuevaContrasena: (...a) => responder('nuevaContrasena', ...a),
    olvideContrasena: (...a) => responder('olvideContrasena', ...a),
    confirmarRecuperacion: (...a) => responder('confirmarRecuperacion', ...a),
  };
}

// ----------------------------- Inicio de sesión -----------------------------

test('login: devuelve tokens, grupos, rol y permisos (sesión de 30 min, sin refresh token)', async () => {
  const s = cognitoFalso({ iniciarSesion: tokensDe(['Alumno']) });
  const r = await atender(evento('login'), s);
  assert.equal(r.statusCode, 200);
  const b = cuerpo(r);
  assert.deepEqual(s.llamadas[0], ['iniciarSesion', '2027350001', 'Contrasena123']);
  assert.ok(b.accessToken && b.idToken);
  assert.equal(b.tipoToken, 'Bearer');
  assert.equal(b.expiraEn, 1800);
  assert.equal(b.refreshToken, undefined);
  assert.equal(b.numeroCuenta, '2027350001');
  assert.deepEqual(b.grupos, ['Alumno']);
  assert.equal(b.rol, 'Alumno');
  assert.equal(b.rutaInicio, '/alumno');
  assert.ok(b.permisos.length > 0);
});

test('login: con varios grupos el rol es el de mayor privilegio', async () => {
  const s = cognitoFalso({ iniciarSesion: tokensDe(['Docente', 'Administrador']) });
  const b = cuerpo(await atender(evento('login'), s));
  assert.equal(b.rol, 'Administrador');
  assert.equal(b.rutaInicio, '/admin');
});

test('login: cuenta sin grupo responde 403 SIN_PERMISO', async () => {
  const s = cognitoFalso({ iniciarSesion: tokensDe([]) });
  const r = await atender(evento('login'), s);
  assert.equal(r.statusCode, 403);
  assert.equal(cuerpo(r).codigo, 'SIN_PERMISO');
});

test('login: contraseña incorrecta responde 401 CREDENCIALES_INVALIDAS', async () => {
  const s = cognitoFalso({ iniciarSesion: errorCognito('NotAuthorizedException', 'Incorrect username or password.') });
  const r = await atender(evento('login'), s);
  assert.equal(r.statusCode, 401);
  assert.equal(cuerpo(r).codigo, 'CREDENCIALES_INVALIDAS');
});

test('login: demasiados intentos fallidos responde 429', async () => {
  const s = cognitoFalso({ iniciarSesion: errorCognito('NotAuthorizedException', 'Password attempts exceeded') });
  const r = await atender(evento('login'), s);
  assert.equal(r.statusCode, 429);
});

test('login: contraseña temporal vencida tiene su propio código', async () => {
  const s = cognitoFalso({
    iniciarSesion: errorCognito('NotAuthorizedException', 'Temporary password has expired and must be reset by an administrator.'),
  });
  const r = await atender(evento('login'), s);
  assert.equal(cuerpo(r).codigo, 'CONTRASENA_TEMPORAL_VENCIDA');
});

test('login: valida el formato del número de cuenta y que haya contraseña', async () => {
  const s = cognitoFalso();
  const r = await atender(conCuerpo(evento('login'), { numeroCuenta: '2027-35', contrasena: '' }), s);
  assert.equal(r.statusCode, 400);
  assert.deepEqual(cuerpo(r).campos.map((c) => c.campo), ['numeroCuenta', 'contrasena']);
  assert.equal(s.llamadas.length, 0);
});

test('login: JSON roto responde 400', async () => {
  const ev = evento('login');
  ev.body = '{no es json';
  assert.equal((await atender(ev, cognitoFalso())).statusCode, 400);
});

test('login: error inesperado de Cognito responde 500', async () => {
  const s = cognitoFalso({ iniciarSesion: errorCognito('InternalErrorException') });
  assert.equal((await atender(evento('login'), s)).statusCode, 500);
});

// --------------------------- Primer ingreso ---------------------------

test('login con contraseña temporal pide contraseña nueva', async () => {
  const s = cognitoFalso({ iniciarSesion: { ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: 'ses-123' } });
  const r = await atender(evento('login'), s);
  assert.equal(r.statusCode, 200);
  assert.equal(cuerpo(r).desafio, 'NUEVA_CONTRASENA');
  assert.equal(cuerpo(r).sesion, 'ses-123');
  assert.equal(cuerpo(r).accessToken, undefined);
});

test('nueva-contrasena: responde el desafío y entrega la sesión', async () => {
  const s = cognitoFalso({ nuevaContrasena: tokensDe(['Alumno']) });
  const r = await atender(evento('nueva_contrasena'), s);
  assert.equal(r.statusCode, 200);
  assert.equal(cuerpo(r).rol, 'Alumno');
  assert.deepEqual(s.llamadas[0], ['nuevaContrasena', '2027350001', 'MiNuevaClave2027', '<Session de Cognito>']);
});

test('nueva-contrasena: contraseña que no cumple la política responde 400', async () => {
  const s = cognitoFalso({ nuevaContrasena: errorCognito('InvalidPasswordException') });
  const r = await atender(evento('nueva_contrasena'), s);
  assert.equal(r.statusCode, 400);
  assert.equal(cuerpo(r).codigo, 'CONTRASENA_NO_VALIDA');
});

// ------------------------ Recuperación de contraseña ------------------------

test('recuperacion: manda el código al correo y responde 202 con el destino enmascarado', async () => {
  const s = cognitoFalso({ olvideContrasena: { CodeDeliveryDetails: { Destination: 'a***@i***', DeliveryMedium: 'EMAIL' } } });
  const r = await atender(evento('recuperacion'), s);
  assert.equal(r.statusCode, 202);
  assert.equal(cuerpo(r).destino, 'a***@i***');
  assert.deepEqual(s.llamadas[0], ['olvideContrasena', '2027350001']);
});

test('recuperacion: cuenta sin correo verificado responde 400 RECUPERACION_NO_DISPONIBLE', async () => {
  const s = cognitoFalso({ olvideContrasena: errorCognito('InvalidParameterException') });
  const r = await atender(evento('recuperacion'), s);
  assert.equal(cuerpo(r).codigo, 'RECUPERACION_NO_DISPONIBLE');
});

test('recuperacion: demasiadas solicitudes responde 429', async () => {
  const s = cognitoFalso({ olvideContrasena: errorCognito('LimitExceededException') });
  assert.equal((await atender(evento('recuperacion'), s)).statusCode, 429);
});

test('recuperacion/confirmar: cambia la contraseña con el código', async () => {
  const s = cognitoFalso({ confirmarRecuperacion: {} });
  const r = await atender(evento('confirmar_recuperacion'), s);
  assert.equal(r.statusCode, 200);
  assert.deepEqual(s.llamadas[0], ['confirmarRecuperacion', '2027350001', '123456', 'MiNuevaClave2027']);
});

test('recuperacion/confirmar: código incorrecto o vencido', async () => {
  let r = await atender(evento('confirmar_recuperacion'), cognitoFalso({ confirmarRecuperacion: errorCognito('CodeMismatchException') }));
  assert.equal(cuerpo(r).codigo, 'CODIGO_INVALIDO');
  r = await atender(evento('confirmar_recuperacion'), cognitoFalso({ confirmarRecuperacion: errorCognito('ExpiredCodeException') }));
  assert.equal(cuerpo(r).codigo, 'CODIGO_VENCIDO');
});

// ------------------------- Rutas con token -------------------------

test('GET /auth/me devuelve rol, ruta de inicio y permisos', async () => {
  const r = await atender(evento('auth_me_alumno'), cognitoFalso());
  assert.equal(r.statusCode, 200);
  const b = cuerpo(r);
  assert.equal(b.rol, 'Alumno');
  assert.equal(b.rutaInicio, '/alumno');
  assert.equal(b.numeroCuenta, '2027350001');
  assert.ok(b.permisos.every((p) => /^[a-z-]+:(leer|escribir|administrar)$/.test(p)));
});

test('GET /auth/me sin grupo responde 403', async () => {
  const ev = evento('auth_me_alumno');
  delete ev.requestContext.authorizer.jwt.claims['cognito:groups'];
  assert.equal((await atender(ev, cognitoFalso())).statusCode, 403);
});

test('GET /roles: Administrador ve los 3 roles; Alumno recibe 403', async () => {
  const ok = await atender(evento('consultar_roles'), cognitoFalso());
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(cuerpo(ok).map((r) => r.id), ['Alumno', 'Docente', 'Administrador']);
  const no = await atender(conGrupos(evento('consultar_roles'), '[Alumno]'), cognitoFalso());
  assert.equal(no.statusCode, 403);
});

test('ruta desconocida responde 404', async () => {
  const ev = evento('consultar_roles');
  ev.routeKey = 'POST /api/v1/usuarios';
  assert.equal((await atender(ev, cognitoFalso())).statusCode, 404);
});
