// Alta y consulta de usuarios (x-roles: Administrador).
//
//   POST /api/v1/usuarios        { "nombre": "Ana", "apellidos": "López Ruiz", "rol": "Alumno" }
//        201 -> { numeroCuenta, contrasenaTemporal, rol, nombre, apellidos, mensaje }
//   GET  /api/v1/usuarios?rol=Alumno[&siguiente=TOKEN]
//        200 -> { rol, usuarios: [...], siguiente }
//
// "servicios" encapsula Cognito y DynamoDB (ver index.mjs). Asi las pruebas
// pueden usar dobles sin AWS.

import { randomInt } from 'node:crypto';
import { error, respuesta, ROLES, sinPermiso, tieneRol } from './comun.mjs';

// Digito del rol dentro del numero de cuenta.
// Formato: AAAA R NNNNN  ->  2027 1 00001 = primer alumno dado de alta en 2027.
export const CODIGO_ROL = { Alumno: '1', Docente: '2', Administrador: '9' };

const SOLO_ADMIN = ['Administrador'];

export async function crearUsuario(event, cuerpo, servicios) {
  if (!tieneRol(event, SOLO_ADMIN)) return sinPermiso();

  const nombre = typeof cuerpo.nombre === 'string' ? cuerpo.nombre.trim() : '';
  const apellidos = typeof cuerpo.apellidos === 'string' ? cuerpo.apellidos.trim() : '';
  const { rol } = cuerpo;

  const campos = [];
  if (!nombre || nombre.length > 80) campos.push({ campo: 'nombre', mensaje: 'Obligatorio, máximo 80 caracteres.' });
  if (!apellidos || apellidos.length > 120) campos.push({ campo: 'apellidos', mensaje: 'Obligatorio, máximo 120 caracteres.' });
  if (!ROLES.includes(rol)) campos.push({ campo: 'rol', mensaje: `Debe ser uno de: ${ROLES.join(', ')}.` });
  if (campos.length) return error(400, 'DATOS_INVALIDOS', 'Hay campos con errores.', campos);

  const numeroCuenta = await generarNumeroCuenta(rol, servicios);
  const contrasenaTemporal = generarContrasena();

  // La cuenta queda en FORCE_CHANGE_PASSWORD: en su primer ingreso el usuario
  // debe cambiar la contrasena (desafio NEW_PASSWORD_REQUIRED de Cognito).
  await servicios.crearCuenta({ numeroCuenta, contrasenaTemporal, nombre, apellidos });

  // Sin grupo no hay rol: si falla la asignacion, se borra la cuenta.
  try {
    await servicios.agregarAGrupo(numeroCuenta, rol);
  } catch (err) {
    await servicios.borrarCuenta(numeroCuenta);
    throw err;
  }

  return respuesta(201, {
    numeroCuenta,
    contrasenaTemporal,
    rol,
    nombre,
    apellidos,
    mensaje: 'Entrega estos datos al usuario. La contraseña temporal caduca en 7 días.',
  });
}

export async function listarUsuarios(event, servicios) {
  if (!tieneRol(event, SOLO_ADMIN)) return sinPermiso();

  const { rol = 'Alumno', siguiente } = event.queryStringParameters ?? {};
  if (!ROLES.includes(rol)) {
    return error(400, 'DATOS_INVALIDOS', 'Rol inválido.', [
      { campo: 'rol', mensaje: `Debe ser uno de: ${ROLES.join(', ')}.` },
    ]);
  }

  const r = await servicios.listarGrupo(rol, siguiente);
  const usuarios = (r.Users ?? []).map((u) => {
    const attr = Object.fromEntries((u.Attributes ?? []).map((a) => [a.Name, a.Value]));
    return {
      numeroCuenta: u.Username,
      nombre: attr.given_name ?? attr.name ?? '',
      apellidos: attr.family_name ?? '',
      correo: attr.email ?? null,
      correoVerificado: attr.email_verified === 'true',
      // FORCE_CHANGE_PASSWORD = todavia no hace su primer ingreso
      estado: u.UserStatus,
      habilitado: u.Enabled,
      creado: u.UserCreateDate,
    };
  });

  return respuesta(200, { rol, usuarios, siguiente: r.NextToken ?? null });
}

// ---------------------------------------------------------------------------

/** AAAA + digito de rol + consecutivo de 5 digitos (contador atomico por rol y año). */
export async function generarNumeroCuenta(rol, servicios, anio = new Date().getFullYear()) {
  const consecutivo = await servicios.siguienteConsecutivo(`${rol}#${anio}`);
  if (consecutivo > 99999) throw new Error(`Se agotaron los números de cuenta de ${rol} en ${anio}`);
  return `${anio}${CODIGO_ROL[rol]}${String(consecutivo).padStart(5, '0')}`;
}

/**
 * Contrasena temporal aleatoria (criptograficamente segura) que cumple la
 * politica del User Pool: mayuscula, minuscula y numero (+ un simbolo).
 * Sin caracteres que se confunden al dictarla (0/O, 1/l/I).
 */
export function generarContrasena(longitud = 12) {
  const MAYUS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const MINUS = 'abcdefghijkmnpqrstuvwxyz';
  const NUM = '23456789';
  const SIMB = '!@#$%&*?-+=';
  const todos = MAYUS + MINUS + NUM + SIMB;
  const elegir = (s) => s[randomInt(s.length)];

  const chars = [elegir(MAYUS), elegir(MINUS), elegir(NUM), elegir(SIMB)];
  while (chars.length < longitud) chars.push(elegir(todos));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
