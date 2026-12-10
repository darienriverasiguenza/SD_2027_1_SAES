// GC-2 Gestión de alumnos.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Bloque, Cargando, Detalle, Errores, useAccion, useAlCambiar } from '../comunes.jsx';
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

// El alumno ve sus datos (sin el id interno) y edita su contacto con los valores actuales ya escritos.
function MisDatos({ usuario }) {
  const [alumno, setAlumno] = useState(null);
  const { errores, ejecutar } = useAccion();
  const cargar = () => ejecutar(async () => setAlumno(await api('GET', `/alumnos/${usuario.boleta}`)));
  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useAlCambiar(cargar);
  if (!alumno) return errores.length ? <Errores lineas={errores} /> : <Cargando />;
  const { id, ...datos } = alumno; // eslint-disable-line no-unused-vars
  const actuales = { correo: alumno.correo, telefono: alumno.telefono, ...alumno.domicilio };
  return (
    <>
      <section className="bloque"><h2>Mis datos y situación</h2><Detalle datos={datos} /></section>
      <Bloque key={JSON.stringify(actuales)} titulo="Actualizar contacto y domicilio" metodo="PUT" fijos={{ boleta: usuario.boleta }}
        campos={CONTACTO.map((c) => ({ ...c, inicial: actuales[c.nombre] ?? '' }))} ruta={(v) => `/alumnos/${v.boleta}`} cuerpo={edicion} />
    </>
  );
}

export default [
  {
    id: 'mis-datos', titulo: 'Mis datos', roles: [ALUMNO], descripcion: 'Tu información personal, situación y domicilio.',
    Pantalla: MisDatos,
  },
  {
    id: 'mis-avisos', titulo: 'Mis avisos', roles: [ALUMNO], descripcion: 'Inscripciones, movimientos y calificaciones publicadas (llegan por la cola SQS de GC-2).',
    Pantalla: ({ usuario }) => (
      <Bloque titulo="Avisos recientes" ruta={() => `/alumnos/${usuario.boleta}/avisos`} auto
        columnas={[['fecha'], ['origen'], ['mensaje', 'Aviso']]} />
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
