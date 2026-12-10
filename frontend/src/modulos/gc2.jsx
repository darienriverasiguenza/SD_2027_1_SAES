// GC-2 Gestión de alumnos.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Bloque, Cargando, Detalle, Errores, SelectorBoleta, avisarCambio, toast, useAccion, useAlCambiar } from '../comunes.jsx';
import { etiqueta } from '../logica.js';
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

const DOCUMENTOS = ['ACTA_NACIMIENTO', 'CURP', 'CERTIFICADO_BACHILLERATO', 'COMPROBANTE_DOMICILIO', 'FOTOGRAFIA'];

// Documentos entregados: la lista marcada reemplaza la del expediente (los ya registrados conservan su id).
function Documentos({ boleta, expediente }) {
  const actuales = Object.fromEntries((expediente.documentos ?? []).map((d) => [d.tipoDocumento, d.documentoId]));
  const [marcados, setMarcados] = useState(() => new Set(Object.keys(actuales)));
  const { ocupado, errores, ejecutar } = useAccion();
  const alternar = (t) => setMarcados((m) => { const n = new Set(m); n.has(t) ? n.delete(t) : n.add(t); return n; });
  const guardar = () => ejecutar(async () => {
    const documentos = DOCUMENTOS.filter((t) => marcados.has(t))
      .map((t) => (actuales[t] ? { documentoId: actuales[t], tipoDocumento: t } : { tipoDocumento: t }));
    await api('PUT', `/alumnos/${boleta}`, { cuerpo: { expediente: { documentos } } });
    toast('Documentos del expediente guardados.');
    avisarCambio();
  });
  return (
    <details className="bloque accion">
      <summary>Documentos entregados</summary>
      <fieldset className="casillas">
        {DOCUMENTOS.map((t) => (
          <label key={t}><input type="checkbox" checked={marcados.has(t)} onChange={() => alternar(t)} /> {etiqueta(t.toLowerCase().replace(/_/g, ' '))}</label>
        ))}
      </fieldset>
      <Errores lineas={errores} />
      <div className="acciones"><button onClick={guardar} disabled={ocupado}>{ocupado ? 'Procesando…' : 'Guardar documentos'}</button></div>
    </details>
  );
}

// Administrador: elige la boleta y trabaja sobre ese alumno con sus datos ya escritos en cada formulario.
function ExpedienteAlumno() {
  const [boleta, setBoleta] = useState('');
  return (
    <>
      <SelectorBoleta onElegir={setBoleta} />
      {boleta && <AlumnoElegido key={boleta} boleta={boleta} />}
    </>
  );
}

function AlumnoElegido({ boleta }) {
  const [alumno, setAlumno] = useState(null);
  const [expediente, setExpediente] = useState(null);
  const { errores, ejecutar } = useAccion();
  const cargar = () => ejecutar(async () => {
    const [a, e] = await Promise.all([api('GET', `/alumnos/${boleta}`), api('GET', `/alumnos/${boleta}/expediente`)]);
    setAlumno(a); setExpediente(e);
  });
  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useAlCambiar(cargar);
  if (!alumno || !expediente) return errores.length ? <Errores lineas={errores} /> : <Cargando />;
  const { calificaciones, ...datosExpediente } = expediente; // eslint-disable-line no-unused-vars
  const actuales = {
    nombre: alumno.nombre, primerApellido: alumno.primerApellido, segundoApellido: alumno.segundoApellido,
    curp: alumno.curp, fechaNacimiento: alumno.fechaNacimiento, correo: alumno.correo, telefono: alumno.telefono, ...alumno.domicilio,
  };
  return (
    <>
      <section className="bloque"><h2>Expediente</h2><Detalle datos={datosExpediente} /></section>
      <Documentos key={JSON.stringify(expediente.documentos)} boleta={boleta} expediente={expediente} />
      <Bloque key={JSON.stringify(actuales)} titulo="Actualizar datos del alumno" metodo="PUT" fijos={{ boleta }}
        campos={[...PERSONALES, ...CONTACTO].map((c) => ({ ...c, inicial: actuales[c.nombre] ?? '' }))}
        ruta={(v) => `/alumnos/${v.boleta}`} cuerpo={edicion} />
      <Bloque titulo="Cambiar situación administrativa" metodo="PATCH" ruta={(v) => `/alumnos/${v.boleta}/situacion`} fijos={{ boleta }}
        campos={[{ nombre: 'situacionNueva', etiqueta: 'Situación nueva', tipo: 'select', opciones: SITUACIONES, requerido: true },
          { nombre: 'motivo', requerido: true }]}
        cuerpo={({ situacionNueva, motivo }) => ({ situacionNueva, motivo })} />
      <Bloque titulo="Avisos del alumno" ruta={() => `/alumnos/${boleta}/avisos`} auto columnas={[['fecha'], ['origen'], ['mensaje', 'Aviso']]} />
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
    id: 'expediente', titulo: 'Expediente y situación', roles: [ADMIN], descripcion: 'Datos, documentos entregados, situación administrativa y avisos de un alumno.',
    Pantalla: ExpedienteAlumno,
  },
];
