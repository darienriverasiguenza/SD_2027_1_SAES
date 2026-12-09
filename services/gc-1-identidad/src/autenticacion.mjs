// Inicio de sesion y recuperacion de contrasena (rutas publicas, sin token).
//
//   POST /api/v1/auth/login                    { numeroCuenta, contrasena }
//   POST /api/v1/auth/nueva-contrasena         { numeroCuenta, sesion, contrasenaNueva }   (primer ingreso)
//   POST /api/v1/auth/recuperacion             { numeroCuenta }                            (manda codigo al correo)
//   POST /api/v1/auth/recuperacion/confirmar   { numeroCuenta, codigo, contrasenaNueva }
//
// "servicios" encapsula las llamadas a Cognito (ver cognito.mjs); asi se prueba sin AWS.

import { error, normalizarGrupos, respuesta, rolDeGrupos } from './comun.mjs';
import { ROLES_PERMISOS } from './permisos.mjs';

// Mismo formato que la boleta de GC-2: AAAA + 2 digitos + consecutivo de 4 (ej. 2027350001).
export const FORMATO_NUMERO_CUENTA = /^\d{10}$/;

export async function iniciarSesion(cuerpo, servicios) {
  const campos = [
    ...validarNumeroCuenta(cuerpo.numeroCuenta),
    ...validarTexto(cuerpo.contrasena, 'contrasena'),
  ];
  if (campos.length) return error(400, 'DATOS_INVALIDOS', 'Hay campos con errores.', campos);

  try {
    const r = await servicios.iniciarSesion(cuerpo.numeroCuenta, cuerpo.contrasena);
    return resultadoDeCognito(r, cuerpo.numeroCuenta);
  } catch (err) {
    return errorDeCognito(err);
  }
}

/** Primer ingreso: la cuenta tiene contrasena temporal y Cognito pide una nueva. */
export async function establecerNuevaContrasena(cuerpo, servicios) {
  const campos = [
    ...validarNumeroCuenta(cuerpo.numeroCuenta),
    ...validarTexto(cuerpo.sesion, 'sesion', 4096),
    ...validarTexto(cuerpo.contrasenaNueva, 'contrasenaNueva'),
  ];
  if (campos.length) return error(400, 'DATOS_INVALIDOS', 'Hay campos con errores.', campos);

  try {
    const r = await servicios.nuevaContrasena(cuerpo.numeroCuenta, cuerpo.contrasenaNueva, cuerpo.sesion);
    return resultadoDeCognito(r, cuerpo.numeroCuenta);
  } catch (err) {
    return errorDeCognito(err);
  }
}

/**
 * Manda un codigo al correo verificado de la cuenta. Siempre responde lo mismo
 * exista o no la cuenta, para no revelar que numeros de cuenta existen.
 */
export async function solicitarRecuperacion(cuerpo, servicios) {
  const campos = validarNumeroCuenta(cuerpo.numeroCuenta);
  if (campos.length) return error(400, 'DATOS_INVALIDOS', 'Hay campos con errores.', campos);

  try {
    const r = await servicios.olvideContrasena(cuerpo.numeroCuenta);
    return respuesta(202, {
      mensaje: 'Si el número de cuenta existe, enviamos un código de verificación a su correo registrado.',
      destino: r?.CodeDeliveryDetails?.Destination ?? null, // correo enmascarado, ej. a***@e***
    });
  } catch (err) {
    return errorDeCognito(err);
  }
}

export async function confirmarRecuperacion(cuerpo, servicios) {
  const campos = [
    ...validarNumeroCuenta(cuerpo.numeroCuenta),
    ...validarTexto(cuerpo.codigo, 'codigo', 10),
    ...validarTexto(cuerpo.contrasenaNueva, 'contrasenaNueva'),
  ];
  if (campos.length) return error(400, 'DATOS_INVALIDOS', 'Hay campos con errores.', campos);

  try {
    await servicios.confirmarRecuperacion(cuerpo.numeroCuenta, cuerpo.codigo, cuerpo.contrasenaNueva);
    return respuesta(200, { mensaje: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
  } catch (err) {
    return errorDeCognito(err);
  }
}

// ---------------------------------------------------------------------------

/** Convierte la respuesta de InitiateAuth / RespondToAuthChallenge en la del contrato. */
function resultadoDeCognito(r, numeroCuenta) {
  if (r.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    return respuesta(200, {
      desafio: 'NUEVA_CONTRASENA',
      sesion: r.Session,
      mensaje: 'Es tu primer ingreso: define una contraseña nueva.',
    });
  }
  if (!r.AuthenticationResult) {
    console.error('Desafio de Cognito no soportado:', r.ChallengeName);
    return error(500, 'ERROR_INTERNO', 'No se pudo completar el inicio de sesión.');
  }

  const { AccessToken, IdToken, ExpiresIn, TokenType } = r.AuthenticationResult;
  // El token viene directo de Cognito por HTTPS: basta con leer sus claims.
  const claims = leerClaims(AccessToken);
  const grupos = normalizarGrupos(claims['cognito:groups']);
  const rol = rolDeGrupos(grupos);
  if (!rol) {
    return error(403, 'SIN_PERMISO', 'Tu cuenta no tiene un rol asignado. Acude a gestión escolar.');
  }

  return respuesta(200, {
    // Sin refresh token: la sesion dura lo que el Access Token (30 min) y despues se vuelve a iniciar.
    accessToken: AccessToken,
    idToken: IdToken,
    tipoToken: TokenType ?? 'Bearer',
    expiraEn: ExpiresIn,
    numeroCuenta: claims.username ?? numeroCuenta,
    rol,
    grupos,
    rutaInicio: ROLES_PERMISOS[rol].rutaInicio,
    permisos: ROLES_PERMISOS[rol].permisos,
  });
}

/** Errores de Cognito -> errores del contrato. */
function errorDeCognito(err) {
  switch (err?.name) {
    case 'NotAuthorizedException':
    case 'UserNotFoundException':
      if (/attempts exceeded/i.test(err.message ?? '')) {
        return error(429, 'DEMASIADOS_INTENTOS', 'Demasiados intentos fallidos. Espera unos minutos y vuelve a intentar.');
      }
      if (/expired/i.test(err.message ?? '')) {
        return error(401, 'CONTRASENA_TEMPORAL_VENCIDA',
          'Tu contraseña temporal venció. Acude a gestión escolar para que te asignen una nueva.');
      }
      return error(401, 'CREDENCIALES_INVALIDAS', 'Número de cuenta o contraseña incorrectos.');
    case 'PasswordResetRequiredException':
      return error(401, 'RESTABLECER_CONTRASENA', 'Debes restablecer tu contraseña con la opción «Olvidé mi contraseña».');
    case 'InvalidPasswordException':
      return error(400, 'CONTRASENA_NO_VALIDA',
        'La contraseña debe tener al menos 8 caracteres, con mayúscula, minúscula y número.',
        [{ campo: 'contrasenaNueva', mensaje: 'No cumple la política de contraseñas.' }]);
    case 'CodeMismatchException':
      return error(400, 'CODIGO_INVALIDO', 'El código de verificación no es correcto.',
        [{ campo: 'codigo', mensaje: 'Código incorrecto.' }]);
    case 'ExpiredCodeException':
      return error(400, 'CODIGO_VENCIDO', 'El código de verificación venció. Solicita uno nuevo.',
        [{ campo: 'codigo', mensaje: 'Código vencido.' }]);
    case 'InvalidParameterException':
      // Ej. la cuenta no tiene correo verificado para recuperar la contrasena.
      return error(400, 'RECUPERACION_NO_DISPONIBLE',
        'No es posible recuperar la contraseña de esta cuenta. Acude a gestión escolar.');
    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
      return error(429, 'DEMASIADOS_INTENTOS', 'Demasiados intentos. Espera unos minutos y vuelve a intentar.');
    default:
      throw err; // 500 en el enrutador
  }
}

function leerClaims(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

function validarNumeroCuenta(valor) {
  if (typeof valor === 'string' && FORMATO_NUMERO_CUENTA.test(valor)) return [];
  return [{ campo: 'numeroCuenta', mensaje: 'Debe tener 10 dígitos (ej. 2027350001).' }];
}

function validarTexto(valor, campo, max = 256) {
  if (typeof valor === 'string' && valor.length > 0 && valor.length <= max) return [];
  return [{ campo, mensaje: 'Obligatorio.' }];
}
