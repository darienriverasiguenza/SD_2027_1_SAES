-- Avisos que llegan por SQS (eventos entre GC). Se puede correr varias veces.
-- gc2.aviso: avisos del alumno, de los eventos de GC-5 (inscripciones y movimientos) y GC-6 (calificaciones publicadas).
-- gc3.aviso_docente: avisos del docente, de los eventos de GC-4 (horario o cupo de un grupo suyo).
-- (id_evento, destinatario) es único: si SQS entrega un mensaje dos veces no se duplica el aviso.
USE gc2;
CREATE TABLE IF NOT EXISTS aviso (
  id        BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_evento VARCHAR(64)  NOT NULL,
  boleta    CHAR(10)     NOT NULL,
  origen    VARCHAR(10)  NOT NULL,
  tipo      VARCHAR(40)  NOT NULL,
  mensaje   VARCHAR(500) NOT NULL,
  fecha     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_aviso_evento (id_evento, boleta),
  KEY ix_aviso_boleta (boleta, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

USE gc3;
CREATE TABLE IF NOT EXISTS aviso_docente (
  id         BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_evento  VARCHAR(64)  NOT NULL,
  id_docente BIGINT       NOT NULL,
  id_grupo   BIGINT       NOT NULL,
  tipo       VARCHAR(40)  NOT NULL,
  mensaje    VARCHAR(500) NOT NULL,
  fecha      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_aviso_docente_evento (id_evento, id_docente),
  KEY ix_aviso_docente (id_docente, fecha),
  CONSTRAINT fk_aviso_docente FOREIGN KEY (id_docente) REFERENCES docente (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
