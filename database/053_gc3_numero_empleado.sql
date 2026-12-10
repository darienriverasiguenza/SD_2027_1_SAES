-- GC-3: liga cada docente con su usuario de Cognito (número de empleado) para que consulte su propia carga.
USE gc3;
ALTER TABLE docente ADD COLUMN IF NOT EXISTS numero_empleado VARCHAR(20) NULL;
ALTER TABLE docente ADD UNIQUE INDEX IF NOT EXISTS uq_docente_numero_empleado (numero_empleado);
