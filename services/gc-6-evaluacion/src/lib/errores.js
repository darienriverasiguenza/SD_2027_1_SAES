// Error estándar del contrato: {codigo, mensaje, campos[{campo, mensaje}]}

export class ErrorApi extends Error {
  constructor(status, codigo, mensaje, campos = []) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
    this.campos = campos;
  }

  cuerpo() {
    return { codigo: this.codigo, mensaje: this.message, campos: this.campos };
  }
}

export const datosInvalidos = (mensaje, campos = [], codigo = 'DATOS_INVALIDOS') =>
  new ErrorApi(400, codigo, mensaje, campos);
export const noAutenticado = () =>
  new ErrorApi(401, 'NO_AUTENTICADO', 'Token ausente, vencido o inválido.');
export const sinPermiso = () =>
  new ErrorApi(403, 'SIN_PERMISO', 'Tu rol no tiene permiso para esta operación.');
export const noEncontrado = (codigo, mensaje) => new ErrorApi(404, codigo, mensaje);
export const conflicto = (codigo, mensaje, campos = []) => new ErrorApi(409, codigo, mensaje, campos);
export const dependenciaNoDisponible = (mensaje) =>
  new ErrorApi(503, 'DEPENDENCIA_NO_DISPONIBLE', mensaje);
