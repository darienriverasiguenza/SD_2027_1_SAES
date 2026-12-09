-- GC-2 · Gestión de alumnos · esquema gc2
-- Se aplica UNA vez, conectado como saes_app con SSL:  mariadb -h <endpoint> -u saes_app -p --ssl gc2 < database/001_gc2_alumnos.sql
-- Nunca se edita después de aplicarlo: los cambios van en un script nuevo (database/002_gc2_..., 003_gc2_...).

USE gc2;

CREATE TABLE IF NOT EXISTS alumno (
  id                BIGINT       NOT NULL AUTO_INCREMENT,
  boleta            CHAR(10)     NOT NULL,
  nombre            VARCHAR(100) NOT NULL,
  primer_apellido   VARCHAR(100) NOT NULL,
  segundo_apellido  VARCHAR(100) NULL,
  curp              CHAR(18)     NOT NULL,
  fecha_nacimiento  DATE         NOT NULL,
  correo            VARCHAR(254) NOT NULL,
  telefono          CHAR(10)     NULL,
  situacion_actual  ENUM('REGULAR','IRREGULAR','BAJA_TEMPORAL','BAJA_DEFINITIVA','EGRESADO') NOT NULL DEFAULT 'REGULAR',
  fecha_registro    DATETIME     NOT NULL COMMENT 'UTC',
  PRIMARY KEY (id),
  UNIQUE KEY uq_alumno_boleta (boleta),
  UNIQUE KEY uq_alumno_curp (curp),
  UNIQUE KEY uq_alumno_correo (correo),
  KEY ix_alumno_nombre (primer_apellido, segundo_apellido, nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS domicilio (
  alumno_id          BIGINT       NOT NULL,
  calle              VARCHAR(150) NOT NULL,
  numero_exterior    VARCHAR(20)  NOT NULL,
  numero_interior    VARCHAR(20)  NULL,
  colonia            VARCHAR(100) NOT NULL,
  codigo_postal      CHAR(5)      NOT NULL,
  municipio_alcaldia VARCHAR(100) NOT NULL,
  entidad            VARCHAR(100) NOT NULL,
  PRIMARY KEY (alumno_id),
  CONSTRAINT fk_domicilio_alumno FOREIGN KEY (alumno_id) REFERENCES alumno (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documento (
  id             BIGINT NOT NULL AUTO_INCREMENT,
  alumno_id      BIGINT NOT NULL,
  tipo_documento ENUM('ACTA_NACIMIENTO','CURP','CERTIFICADO_BACHILLERATO','COMPROBANTE_DOMICILIO','FOTOGRAFIA') NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_documento_tipo (alumno_id, tipo_documento),
  CONSTRAINT fk_documento_alumno FOREIGN KEY (alumno_id) REFERENCES alumno (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS historial_situacion (
  id                 BIGINT       NOT NULL AUTO_INCREMENT,
  alumno_id          BIGINT       NOT NULL,
  situacion_anterior ENUM('REGULAR','IRREGULAR','BAJA_TEMPORAL','BAJA_DEFINITIVA','EGRESADO') NULL COMMENT 'NULL en el registro inicial',
  situacion_nueva    ENUM('REGULAR','IRREGULAR','BAJA_TEMPORAL','BAJA_DEFINITIVA','EGRESADO') NOT NULL,
  motivo             VARCHAR(500) NOT NULL,
  fecha_cambio       DATETIME     NOT NULL COMMENT 'UTC',
  cambiado_por       VARCHAR(128) NOT NULL COMMENT 'username de Cognito',
  PRIMARY KEY (id),
  KEY ix_historial_alumno (alumno_id, fecha_cambio),
  CONSTRAINT fk_historial_alumno FOREIGN KEY (alumno_id) REFERENCES alumno (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Consecutivo de boletas por año (boleta = año + '35' + consecutivo de 4 dígitos).
CREATE TABLE IF NOT EXISTS consecutivo_boleta (
  anio   SMALLINT NOT NULL,
  ultimo INT      NOT NULL,
  PRIMARY KEY (anio)
) ENGINE=InnoDB;
