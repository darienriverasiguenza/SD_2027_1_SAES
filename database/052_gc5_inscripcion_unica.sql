-- GC-5: un alumno no puede tener dos inscripciones ACTIVAS de la misma materia en el mismo periodo.
-- Aplicar una sola vez, después de 050:  mariadb -h <endpoint> -u saes_app -p --ssl gc5 < database/052_gc5_inscripcion_unica.sql
-- La validación de servicios.py lee la BD antes de escribir; dos peticiones simultáneas (doble clic)
-- pueden pasarla las dos. Este índice hace que la segunda falle (error 1062 -> 409 VALIDACION_FALLIDA).
-- materia_activa es NULL cuando la inscripción está en BAJA, y los NULL no chocan en un UNIQUE:
-- así el alumno puede volver a inscribir una materia que dio de baja.
USE gc5;

ALTER TABLE inscripcion
  ADD COLUMN materia_activa VARCHAR(20) AS (IF(estado = 'ACTIVA', clave_materia, NULL)) STORED,
  ADD UNIQUE KEY uq_insc_materia_activa (boleta, periodo, materia_activa);
