// Pruebas de GC-1 sin AWS: npm test  (o node --test test/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atender } from '../src/rutas.mjs';
import { generarContrasena, generarNumeroCuenta } from '../src/usuarios.mjs';

const evento = (nombre) =>
  JSON.parse(readFileSync(new URL(`../events/${nombre}.json`, import.meta.url), 'utf8'));

const conGrupos = (ev, grupos) => {
  ev.requestContext.authorizer.jwt.claims['cognito:groups'] = grupos;
  return ev;
};

/** Doble de Cognito + DynamoDB que guarda en memoria lo que se le pide. */
function serviciosFalsos({ fallaGrupo = false } = {}) {
  const s = {
    contador: 0,
    cuentas: [],
    grupos: [],
    borradas: [],
    crearCuenta: async (c) => { s.cuentas.push(c); },
    agregarAGrupo: async (n, g) => { if (fallaGrupo) throw new Error('falla'); s.grupos.push([n, g]); },
    borrarCuenta: async (n) => { s.borradas.push(n); },
    listarGrupo: async (grupo) => ({
      Users: [{
        Username: '2027200001',
        Attributes: [{ Name: 'given_name', Value: 'Luis' }, { Name: 'family_name', Value: 'Pérez' }],
        UserStatus: 'FORCE_CHANGE_PASSWORD',
        Enabled: true,
        UserCreateDate: '2027-01-10T00:00:00Z',
      }],
      NextToken: grupo === 'Docente' ? 'tok' : undefined,
    }),
    siguienteConsecutivo: async () => ++s.contador,
  };
  return s;
}

const cuerpo = (r) => JSON.parse(r.body);

test('GET /auth/me devuelve rol, ruta de inicio y permisos del alumno', async () => {
  const r = await atender(evento('auth_me_alumno'), serviciosFalsos());
  assert.equal(r.statusCode, 200);
  const b = cuerpo(r);
  assert.equal(b.rol, 'Alumno');
  assert.equal(b.rutaInicio, '/alumno');
  assert.equal(b.numeroCuenta, '2027100001');
  assert.ok(b.permisos.every((p) => /^[a-z-]+:(leer|escribir|administrar)$/.test(p)));
});

test('GET /auth/me: con varios grupos gana el de mayor privilegio', async () => {
  const r = await atender(conGrupos(evento('auth_me_alumno'), '[Alumno Docente]'), serviciosFalsos());
  assert.equal(cuerpo(r).rol, 'Docente');
  assert.equal(cuerpo(r).rutaInicio, '/docente');
});

test('GET /auth/me sin grupo responde 403 SIN_PERMISO', async () => {
  const ev = evento('auth_me_alumno');
  delete ev.requestContext.authorizer.jwt.claims['cognito:groups'];
  const r = await atender(ev, serviciosFalsos());
  assert.equal(r.statusCode, 403);
  assert.equal(cuerpo(r).codigo, 'SIN_PERMISO');
});

test('GET /roles: Administrador ve los 3 roles; Alumno recibe 403', async () => {
  const ok = await atender(evento('consultar_roles'), serviciosFalsos());
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(cuerpo(ok).map((r) => r.id), ['Alumno', 'Docente', 'Administrador']);

  const no = await atender(conGrupos(evento('consultar_roles'), '[Alumno]'), serviciosFalsos());
  assert.equal(no.statusCode, 403);
});

test('POST /usuarios crea la cuenta con número automático y la asigna a su grupo', async () => {
  const s = serviciosFalsos();
  const r = await atender(evento('crear_usuario'), s);
  assert.equal(r.statusCode, 201);
  const b = cuerpo(r);
  const anio = new Date().getFullYear();
  assert.equal(b.numeroCuenta, `${anio}100001`);
  assert.equal(b.rol, 'Alumno');
  assert.equal(s.cuentas[0].numeroCuenta, b.numeroCuenta);
  assert.equal(s.cuentas[0].contrasenaTemporal, b.contrasenaTemporal);
  assert.deepEqual(s.grupos, [[b.numeroCuenta, 'Alumno']]);

  const r2 = await atender(evento('crear_usuario'), s);
  assert.equal(cuerpo(r2).numeroCuenta, `${anio}100002`);
});

test('POST /usuarios: solo el Administrador puede dar de alta', async () => {
  const s = serviciosFalsos();
  const r = await atender(conGrupos(evento('crear_usuario'), '[Docente]'), s);
  assert.equal(r.statusCode, 403);
  assert.equal(s.cuentas.length, 0);
});

test('POST /usuarios valida los campos (400 DATOS_INVALIDOS)', async () => {
  const ev = evento('crear_usuario');
  ev.body = JSON.stringify({ nombre: '  ', rol: 'alumno' });
  const r = await atender(ev, serviciosFalsos());
  assert.equal(r.statusCode, 400);
  const b = cuerpo(r);
  assert.equal(b.codigo, 'DATOS_INVALIDOS');
  assert.deepEqual(b.campos.map((c) => c.campo).sort(), ['apellidos', 'nombre', 'rol']);
});

test('POST /usuarios con JSON roto responde 400', async () => {
  const ev = evento('crear_usuario');
  ev.body = '{no es json';
  const r = await atender(ev, serviciosFalsos());
  assert.equal(r.statusCode, 400);
});

test('POST /usuarios borra la cuenta si no se pudo asignar el grupo', async () => {
  const s = serviciosFalsos({ fallaGrupo: true });
  const r = await atender(evento('crear_usuario'), s);
  assert.equal(r.statusCode, 500);
  assert.equal(s.borradas.length, 1);
  assert.equal(s.borradas[0], s.cuentas[0].numeroCuenta);
});

test('GET /usuarios lista por rol con paginación', async () => {
  const r = await atender(evento('listar_usuarios'), serviciosFalsos());
  assert.equal(r.statusCode, 200);
  const b = cuerpo(r);
  assert.equal(b.rol, 'Docente');
  assert.equal(b.siguiente, 'tok');
  assert.equal(b.usuarios[0].numeroCuenta, '2027200001');
  assert.equal(b.usuarios[0].correo, null);
  assert.equal(b.usuarios[0].estado, 'FORCE_CHANGE_PASSWORD');
});

test('GET /usuarios con rol inválido responde 400', async () => {
  const ev = evento('listar_usuarios');
  ev.queryStringParameters = { rol: 'Director' };
  const r = await atender(ev, serviciosFalsos());
  assert.equal(r.statusCode, 400);
});

test('ruta desconocida responde 404', async () => {
  const ev = evento('consultar_roles');
  ev.routeKey = 'DELETE /api/v1/roles';
  const r = await atender(ev, serviciosFalsos());
  assert.equal(r.statusCode, 404);
});

test('número de cuenta: AAAA + dígito de rol + 5 dígitos', async () => {
  const s = { siguienteConsecutivo: async () => 42 };
  assert.equal(await generarNumeroCuenta('Docente', s, 2027), '2027200042');
  assert.equal(await generarNumeroCuenta('Administrador', s, 2027), '2027900042');
  await assert.rejects(generarNumeroCuenta('Alumno', { siguienteConsecutivo: async () => 100000 }, 2027));
});

test('contraseña temporal cumple la política del User Pool', () => {
  for (let i = 0; i < 200; i++) {
    const c = generarContrasena();
    assert.equal(c.length, 12);
    assert.match(c, /[A-Z]/);
    assert.match(c, /[a-z]/);
    assert.match(c, /[0-9]/);
  }
});
