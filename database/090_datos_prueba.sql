-- Datos de prueba de saes-dev (GC-2, GC-3 y GC-4). Solo para el ambiente de pruebas.
-- Coinciden con DependenciasSimuladas de GC-5 (services/gc-5-inscripciones/src/gc5/dependencias.py):
-- mismos alumnos (boletas 202763000x), materias C101..C201 y grupos con id 1..6 del periodo 2027-1.
-- Se puede correr varias veces (INSERT IGNORE / ON DUPLICATE KEY).

-- ===== GC-4 Oferta académica =====
USE gc4;
INSERT INTO materias (clave, nombre, creditos, descripcion) VALUES
  ('C101', 'Cálculo', 7.5, 'Límites, derivadas e integrales.'),
  ('C102', 'Fundamentos de Programación', 7.5, 'Algoritmos y programación estructurada.'),
  ('C103', 'Física', 6, 'Mecánica clásica.'),
  ('C104', 'Química', 6, 'Química básica para ingeniería.'),
  ('C201', 'Cálculo Avanzado', 7.5, 'Requiere Cálculo (C101).')
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), creditos = VALUES(creditos), descripcion = VALUES(descripcion);

-- GC-4 no permite repetir clave de grupo en un periodo: el grupo 2 es 1CM5.
-- inscritos siempre refleja inscripciones reales: todos empiezan en 0 (091 los recalcula con GC-5).
INSERT IGNORE INTO grupos (id, clave_materia, clave_grupo, periodo, cupo_total, inscritos) VALUES
  (1, 'C101', '1CM1', '2027-1', 30, 0),
  (2, 'C102', '1CM5', '2027-1', 30, 0),
  (3, 'C103', '1CM2', '2027-1', 30, 0),
  (4, 'C104', '1CM3', '2027-1', 30, 0),
  (5, 'C201', '2CM1', '2027-1', 30, 0),
  (6, 'C102', '1CM4', '2027-1', 30, 0);

-- Mismos horarios que la simulación: el grupo 3 se traslapa con el 1 (lunes 8:00).
INSERT INTO sesiones_horario (grupo_id, dia, hora_inicio, hora_fin, aula)
SELECT * FROM (
  SELECT 1, 'LUNES', '07:00', '08:30', '2105' UNION ALL
  SELECT 1, 'MIERCOLES', '07:00', '08:30', '2105' UNION ALL
  SELECT 2, 'MARTES', '07:00', '08:30', '2106' UNION ALL
  SELECT 3, 'LUNES', '08:00', '09:30', '2107' UNION ALL
  SELECT 4, 'VIERNES', '10:00', '11:30', '2108' UNION ALL
  SELECT 5, 'JUEVES', '07:00', '08:30', '2109' UNION ALL
  SELECT 6, 'JUEVES', '10:00', '11:30', '2110'
) s
WHERE NOT EXISTS (SELECT 1 FROM sesiones_horario);

-- ===== GC-2 Alumnos =====
USE gc2;
INSERT IGNORE INTO alumno (boleta, nombre, primer_apellido, segundo_apellido, curp, fecha_nacimiento, correo, telefono, situacion_actual, fecha_registro) VALUES
  ('2027630001', 'Ana', 'López', 'Díaz', 'LODA050101MDFPZNA1', '2005-01-01', 'ana.lopez@example.com', '5512345601', 'REGULAR', UTC_TIMESTAMP()),
  ('2027630002', 'Luis', 'Pérez', NULL, 'PELU040202HDFRSSA2', '2004-02-02', 'luis.perez@example.com', '5512345602', 'IRREGULAR', UTC_TIMESTAMP()),
  ('2027630003', 'Marta', 'Ruiz', NULL, 'RUMA030303MDFZRRA3', '2003-03-03', 'marta.ruiz@example.com', NULL, 'BAJA_TEMPORAL', UTC_TIMESTAMP());

INSERT IGNORE INTO domicilio (alumno_id, calle, numero_exterior, numero_interior, colonia, codigo_postal, municipio_alcaldia, entidad)
SELECT id, 'Av. Instituto Politécnico Nacional', '2508', NULL, 'Zacatenco', '07360', 'Gustavo A. Madero', 'Ciudad de México'
FROM alumno WHERE boleta IN ('2027630001', '2027630002');

-- Ana tiene expediente completo; Luis no (le faltan documentos).
INSERT IGNORE INTO documento (alumno_id, tipo_documento)
SELECT a.id, t.tipo FROM alumno a
JOIN (SELECT 'ACTA_NACIMIENTO' tipo UNION ALL SELECT 'CURP' UNION ALL SELECT 'CERTIFICADO_BACHILLERATO'
      UNION ALL SELECT 'COMPROBANTE_DOMICILIO' UNION ALL SELECT 'FOTOGRAFIA') t
WHERE a.boleta = '2027630001'
UNION ALL
SELECT a.id, 'CURP' FROM alumno a WHERE a.boleta = '2027630002';

INSERT INTO historial_situacion (alumno_id, situacion_anterior, situacion_nueva, motivo, fecha_cambio, cambiado_por)
SELECT id, NULL, situacion_actual, 'Datos de prueba', UTC_TIMESTAMP(), 'datos-prueba'
FROM alumno a WHERE boleta LIKE '20276300%'
  AND NOT EXISTS (SELECT 1 FROM historial_situacion h WHERE h.alumno_id = a.id);

-- ===== GC-3 Docentes =====
USE gc3;
INSERT IGNORE INTO docente (id, nombre, apellidos, correo, estatus) VALUES
  (1, 'Carlos', 'Mendoza Ruiz', 'carlos.mendoza@example.com', 'ACTIVO'),
  (2, 'Laura', 'Hernández Soto', 'laura.hernandez@example.com', 'LICENCIA'),
  (3, 'Sofía', 'Castro López', 'sofia.castro@example.com', 'ACTIVO');

-- Carlos da C101 (grupo 1) y C102 (grupo 2); Sofía da Física (grupo 3). Los grupos 4, 5 y 6 quedan libres para probar asignaciones.
INSERT IGNORE INTO asignacion (id, id_docente, clave_materia, id_grupo) VALUES
  (1, 1, 'C101', 1),
  (2, 1, 'C102', 2),
  (3, 3, 'C103', 3);

-- Carlos inicia sesión con el usuario 1000000001 (requiere 053_gc3_numero_empleado.sql).
UPDATE docente SET numero_empleado = '1000000001' WHERE id = 1;
