-- GC-5 Inscripciones y reinscripciones: tablas del esquema gc5.
-- Aplicar una sola vez:  mariadb -h <endpoint> -u saes_app -p --ssl gc5 < database/050_gc5_esquema.sql
-- Regla del repo: nunca editar este archivo después de aplicarlo; los cambios van en un script nuevo.
-- Las fechas se guardan en UTC.
USE gc5;

-- Cita de reinscripción por alumno y periodo (la marca como UTILIZADA la reinscripción).
CREATE TABLE IF NOT EXISTS cita_reinscripcion (
  id_cita   BIGINT AUTO_INCREMENT PRIMARY KEY,
  boleta    CHAR(10)    NOT NULL,
  periodo   VARCHAR(6)  NOT NULL,
  inicio    DATETIME    NOT NULL,
  fin       DATETIME    NOT NULL,
  estado    ENUM('VIGENTE','UTILIZADA') NOT NULL DEFAULT 'VIGENTE',
  UNIQUE KEY uq_cita (boleta, periodo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Una inscripción o reinscripción confirmada (un folio, varios grupos).
CREATE TABLE IF NOT EXISTS carga (
  id_carga  BIGINT AUTO_INCREMENT PRIMARY KEY,
  folio     VARCHAR(20) NULL UNIQUE,          -- I-2027-1-000001 / R-2027-1-000001
  tipo      ENUM('INSCRIPCION','REINSCRIPCION') NOT NULL,
  boleta    CHAR(10)    NOT NULL,
  periodo   VARCHAR(6)  NOT NULL,
  fecha     DATETIME    NOT NULL,
  estado    VARCHAR(20) NOT NULL,
  id_cita   BIGINT      NULL,
  CONSTRAINT fk_carga_cita FOREIGN KEY (id_cita) REFERENCES cita_reinscripcion (id_cita),
  KEY ix_carga_boleta (boleta, periodo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Movimientos académicos (ALTA, CAMBIO, BAJA). accion, fecha_hora y *_responsable son los de la
-- SOLICITUD (quién la pidió y cuándo) y no cambian; cada acción posterior queda en bitacora_detalle.
CREATE TABLE IF NOT EXISTS movimiento (
  id_movimiento       BIGINT AUTO_INCREMENT PRIMARY KEY,
  folio               VARCHAR(20) NULL UNIQUE,  -- M-2027-1-000001
  boleta              CHAR(10)    NOT NULL,
  periodo             VARCHAR(6)  NOT NULL,
  tipo                ENUM('ALTA','CAMBIO','BAJA') NOT NULL,
  estado              ENUM('PENDIENTE','APLICADA','RECHAZADA') NOT NULL,
  datos               JSON        NULL,         -- idGrupo, idGrupoAnterior, tipoBaja, motivo
  accion              VARCHAR(30) NOT NULL,     -- SOLICITUD (BAJA), ALTA o CAMBIO
  fecha_hora          DATETIME    NOT NULL,     -- fecha de la solicitud
  id_responsable      VARCHAR(50) NULL,
  rol_responsable     VARCHAR(20) NULL,
  usuario_responsable VARCHAR(50) NULL,
  observaciones       VARCHAR(500) NULL,
  KEY ix_mov_filtros (boleta, tipo, estado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Un renglón por grupo inscrito. Viene de una carga o de un movimiento ALTA/CAMBIO.
-- Nombre del alumno y de la materia se copian al inscribir (vienen de GC-2 y GC-4).
CREATE TABLE IF NOT EXISTS inscripcion (
  id_inscripcion BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_carga       BIGINT       NULL,
  id_movimiento  BIGINT       NULL,
  boleta         CHAR(10)     NOT NULL,
  nombre_alumno  VARCHAR(300) NOT NULL,
  periodo        VARCHAR(6)   NOT NULL,
  id_grupo       BIGINT       NOT NULL,
  clave_grupo    VARCHAR(20)  NOT NULL,
  clave_materia  VARCHAR(20)  NOT NULL,
  nombre_materia VARCHAR(200) NOT NULL,
  fecha          DATETIME     NOT NULL,
  estado         ENUM('ACTIVA','BAJA') NOT NULL DEFAULT 'ACTIVA',
  CONSTRAINT fk_insc_carga FOREIGN KEY (id_carga) REFERENCES carga (id_carga),
  CONSTRAINT fk_insc_mov   FOREIGN KEY (id_movimiento) REFERENCES movimiento (id_movimiento),
  KEY ix_insc_alumno (boleta, periodo, estado),
  KEY ix_insc_grupo  (id_grupo, periodo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Bitácora: qué campo cambió, de qué valor a qué valor, cuándo, en qué acción y quién lo hizo.
CREATE TABLE IF NOT EXISTS bitacora_detalle (
  id_detalle          BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_movimiento       BIGINT       NOT NULL,
  fecha_hora          DATETIME     NOT NULL,
  accion              VARCHAR(30)  NOT NULL,     -- SOLICITUD, ALTA, CAMBIO, AUTORIZADA, RECHAZADA
  id_responsable      VARCHAR(50)  NULL,
  rol_responsable     VARCHAR(20)  NULL,
  usuario_responsable VARCHAR(50)  NULL,
  campo_modificado    VARCHAR(100) NOT NULL,
  valor_anterior      VARCHAR(200) NULL,
  valor_nuevo         VARCHAR(200) NULL,
  CONSTRAINT fk_det_mov FOREIGN KEY (id_movimiento) REFERENCES movimiento (id_movimiento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
