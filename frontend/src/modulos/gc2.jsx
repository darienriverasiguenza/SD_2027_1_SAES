// GC-2 Gestión de alumnos.
import { Bloque } from '../comunes.jsx';
import { ADMIN, ALUMNO, BOLETA } from './roles.js';

const SITUACIONES = ['REGULAR', 'IRREGULAR', 'BAJA_TEMPORAL', 'BAJA_DEFINITIVA', 'EGRESADO'];
const CONTACTO = [
  { nombre: 'correo' }, { nombre: 'telefono', etiqueta: 'Teléfono', ayuda: '10 dígitos' },
  { nombre: 'calle' }, { nombre: 'numeroExterior', etiqueta: 'Número exterior' }, { nombre: 'numeroInterior', etiqueta: 'Número interior' },
  { nombre: 'colonia' }, { nombre: 'codigoPostal', etiqueta: 'Código postal' },
  { nombre: 'municipioAlcaldia', etiqueta: 'Municipio o alcaldía' }, { nombre: 'entidad' },
];
const PERSONALES = [
  { nombre: 'nombre' }, { nombre: 'primerApellido' }, { nombre: 'segundoApellido' },
  { nombre: 'curp', etiqueta: 'CURP' }, { nombre: 'fechaNacimiento', etiqueta: 'Fecha de nacimiento', tipo: 'date' },
];
const DOMICILIO = ['calle', 'numeroExterior', 'numeroInterior', 'colonia', 'codigoPostal', 'municipioAlcaldia', 'entidad'];

// Campos planos -> cuerpo del contrato; el domicilio solo se manda si se escribió algo de él.
function edicion({ boleta, ...v }) {
  const domicilio = Object.fromEntries(DOMICILIO.filter((k) => k in v).map((k) => [k, v[k]]));
  const resto = Object.fromEntries(Object.entries(v).filter(([k]) => !DOMICILIO.includes(k)));
  return Object.keys(domicilio).length ? { ...resto, domicilio } : resto;
}

export default [
  {
    id: 'mis-datos', titulo: 'Mis datos', roles: [ALUMNO], descripcion: 'Tu información personal, situación y domicilio.',
    Pantalla: ({ usuario }) => (
      <>
        <Bloque titulo="Mis datos y situación" ruta={(v) => `/alumnos/${v.boleta}`} fijos={{ boleta: usuario.boleta }} auto />
        <Bloque titulo="Actualizar contacto y domicilio" metodo="PUT" campos={CONTACTO} fijos={{ boleta: usuario.boleta }}
          ruta={(v) => `/alumnos/${v.boleta}`} cuerpo={edicion} />
      </>
    ),
  },
  {
    id: 'alumnos', titulo: 'Alumnos', roles: [ADMIN], descripcion: 'Busca, consulta y registra alumnos.',
    Pantalla: () => (
      <>
        <Bloque titulo="Buscar alumnos" campos={[{ nombre: 'criterio', requerido: true, ayuda: 'Boleta, CURP o nombre' }]}
          ruta={() => '/alumnos'} />
        <Bloque titulo="Registrar alumno" metodo="POST" ruta={() => '/alumnos'} boton="Registrar" exito="Alumno registrado; recibirá su contraseña temporal por correo."
          campos={PERSONALES.map((c) => ({ ...c, requerido: c.nombre !== 'segundoApellido' })).concat({ nombre: 'correo', requerido: true })} />
        <Bloque titulo="Consultar alumno" campos={[BOLETA]} ruta={(v) => `/alumnos/${v.boleta}`} query={() => null} />
      </>
    ),
  },
  {
    id: 'expediente', titulo: 'Expediente y situación', roles: [ADMIN], descripcion: 'Documentos entregados y cambios de situación administrativa.',
    Pantalla: () => (
      <>
        <Bloque titulo="Expediente" campos={[BOLETA]} ruta={(v) => `/alumnos/${v.boleta}/expediente`} query={() => null} />
        <Bloque titulo="Actualizar datos del alumno" metodo="PUT" campos={[BOLETA, ...PERSONALES, ...CONTACTO]}
          ruta={(v) => `/alumnos/${v.boleta}`} cuerpo={edicion} />
        <Bloque titulo="Cambiar situación administrativa" metodo="PATCH" ruta={(v) => `/alumnos/${v.boleta}/situacion`}
          campos={[BOLETA, { nombre: 'situacionNueva', etiqueta: 'Situación nueva', tipo: 'select', opciones: SITUACIONES, requerido: true },
            { nombre: 'motivo', requerido: true }]}
          cuerpo={({ situacionNueva, motivo }) => ({ situacionNueva, motivo })} />
      </>
    ),
  },
];
