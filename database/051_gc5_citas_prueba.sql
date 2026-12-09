-- GC-5: citas de reinscripción de prueba (alumnos de DependenciasSimuladas). Solo para saes-dev.
USE gc5;
INSERT IGNORE INTO cita_reinscripcion (boleta, periodo, inicio, fin) VALUES
  ('2027630001', '2027-1', '2026-12-01 00:00:00', '2027-02-28 23:59:59'),
  ('2027630002', '2027-1', '2026-12-01 00:00:00', '2027-02-28 23:59:59');
