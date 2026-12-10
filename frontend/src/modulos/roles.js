export const ALUMNO = 'Alumno';
export const DOCENTE = 'Docente';
export const ADMIN = 'Administrador';
export const TODOS = [ALUMNO, DOCENTE, ADMIN];

// El alumno trabaja con su propia boleta; el administrador la escribe.
export const BOLETA = { nombre: 'boleta', requerido: true, ayuda: '10 dígitos' };
export const fijosAlumno = (usuario, esAdmin) => (esAdmin ? {} : { boleta: usuario.boleta });
