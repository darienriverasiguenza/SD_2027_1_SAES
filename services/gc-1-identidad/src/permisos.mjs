// Permisos y pantalla de inicio de cada rol.
//
// MVP: fijos en el codigo. Siguiente paso: guardarlos en MariaDB (esquema gc1)
// y administrarlos con PUT /api/v1/roles/{id}/permisos, como dice el contrato.
// Formato de cada permiso: recurso:accion (accion = leer | escribir | administrar).

export const ROLES_PERMISOS = {
  Alumno: {
    descripcion: 'Estudiante inscrito',
    rutaInicio: '/alumno',
    permisos: ['perfil:escribir', 'oferta:leer', 'inscripciones:escribir', 'calificaciones:leer'],
  },
  Docente: {
    descripcion: 'Profesor',
    rutaInicio: '/docente',
    permisos: ['perfil:escribir', 'oferta:leer', 'grupos:leer', 'calificaciones:escribir'],
  },
  Administrador: {
    descripcion: 'Personal de gestión escolar',
    rutaInicio: '/admin',
    permisos: [
      'perfil:escribir',
      'usuarios:administrar',
      'roles:administrar',
      'alumnos:administrar',
      'docentes:administrar',
      'oferta:administrar',
      'inscripciones:administrar',
      'calificaciones:administrar',
    ],
  },
};
