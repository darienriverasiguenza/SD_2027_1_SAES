-- GC-6 Evaluación y calificaciones · tablas del esquema gc6.
-- No hay llaves foráneas hacia otros esquemas: grupos, materias y alumnos
-- se consultan por API (contratos /api/v1); cada GC es dueño de sus datos.
-- MariaDB 11.8 · aplicar con: mariadb -h <host> -u saes_app -p --ssl gc6 < database/001_gc6_evaluacion.sql

USE gc6;

CREATE TABLE IF NOT EXISTS evaluacion (
  id_evaluacion   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_grupo        BIGINT UNSIGNED NOT NULL,                 -- grupo de GC-4
  clave_materia   VARCHAR(20)     NOT NULL,                 -- materia de GC-4
  periodo         CHAR(6)         NOT NULL,                 -- AAAA-N, p. ej. 2027-1
  nombre          VARCHAR(100)    NOT NULL,
  ponderacion     DECIMAL(5,2)    NOT NULL,
  estado_acta     ENUM('ABIERTA','CERRADA') NOT NULL DEFAULT 'ABIERTA',
  creada_por      VARCHAR(64)     NOT NULL,
  fecha_creacion  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_evaluacion),
  KEY ix_gc6_eval_grupo (id_grupo, periodo),
  KEY ix_gc6_eval_alcance (periodo, clave_materia),
  CONSTRAINT ck_gc6_eval_ponderacion CHECK (ponderacion > 0 AND ponderacion <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS calificacion (
  id_evaluacion   BIGINT UNSIGNED NOT NULL,
  boleta          CHAR(10)        NOT NULL,
  calificacion    DECIMAL(3,1)    NOT NULL,
  motivo          VARCHAR(500)    NULL,                     -- solo si fue corregida
  fecha_registro  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  modificada_por  VARCHAR(64)     NOT NULL,
  PRIMARY KEY (id_evaluacion, boleta),
  KEY ix_gc6_calif_boleta (boleta),
  CONSTRAINT fk_gc6_calif_eval FOREIGN KEY (id_evaluacion) REFERENCES evaluacion (id_evaluacion),
  CONSTRAINT ck_gc6_calif_rango CHECK (calificacion BETWEEN 0 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS solicitud_correccion (
  id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_evaluacion         BIGINT UNSIGNED NOT NULL,
  boleta                CHAR(10)        NOT NULL,
  calificacion_anterior DECIMAL(3,1)    NOT NULL,
  calificacion_nueva    DECIMAL(3,1)    NOT NULL,
  motivo                VARCHAR(500)    NOT NULL,
  estado                ENUM('PENDIENTE','AUTORIZADA','RECHAZADA') NOT NULL DEFAULT 'PENDIENTE',
  observaciones         VARCHAR(500)    NULL,
  solicitada_por        VARCHAR(64)     NOT NULL,
  resuelta_por          VARCHAR(64)     NULL,
  fecha_solicitud       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_resolucion      DATETIME        NULL,
  PRIMARY KEY (id),
  KEY ix_gc6_sol_estado (estado),
  KEY ix_gc6_sol_calif (id_evaluacion, boleta),
  CONSTRAINT fk_gc6_sol_calif FOREIGN KEY (id_evaluacion, boleta) REFERENCES calificacion (id_evaluacion, boleta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS consolidacion (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  periodo         CHAR(6)         NOT NULL,
  clave_materia   VARCHAR(20)     NULL,                     -- NULL = todo el periodo
  estado          ENUM('CONSOLIDADA','PUBLICADA') NOT NULL DEFAULT 'CONSOLIDADA',
  fecha           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  total_alumnos   INT UNSIGNED    NOT NULL,
  PRIMARY KEY (id),
  KEY ix_gc6_cons_periodo (periodo, estado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS resultado (
  id_consolidacion BIGINT UNSIGNED NOT NULL,
  boleta           CHAR(10)        NOT NULL,
  clave_materia    VARCHAR(20)     NOT NULL,
  id_grupo         BIGINT UNSIGNED NOT NULL,
  promedio         DECIMAL(4,2)    NOT NULL,
  resultado        ENUM('APROBADA','REPROBADA') NOT NULL,
  PRIMARY KEY (id_consolidacion, boleta, clave_materia),
  KEY ix_gc6_res_boleta (boleta),
  CONSTRAINT fk_gc6_res_cons FOREIGN KEY (id_consolidacion) REFERENCES consolidacion (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
