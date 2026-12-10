-- Colocar después de la migración que crea gc4.grupos (id INT firmado, periodo).
USE gc4;

CREATE TABLE IF NOT EXISTS horario_bloqueo (
    id TINYINT NOT NULL PRIMARY KEY
) ENGINE=InnoDB;

INSERT IGNORE INTO horario_bloqueo (id) VALUES (1);

CREATE TABLE IF NOT EXISTS sesiones_horario (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    grupo_id INT NOT NULL,
    dia ENUM('LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO') NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    aula VARCHAR(100) NOT NULL,
    CONSTRAINT fk_sesiones_grupo FOREIGN KEY (grupo_id) REFERENCES grupos(id),
    CONSTRAINT chk_sesiones_horas CHECK (hora_fin > hora_inicio),
    INDEX idx_sesiones_grupo (grupo_id),
    INDEX idx_sesiones_aula_dia (aula, dia, hora_inicio)
) ENGINE=InnoDB;

ALTER TABLE materias
    ADD COLUMN IF NOT EXISTS creditos DECIMAL(12,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS descripcion TEXT NULL;

-- Si ya hay claves repetidas entre materias en un periodo, reconciliarlas antes de aplicar.
CREATE UNIQUE INDEX IF NOT EXISTS uq_grupos_clave_periodo ON grupos (clave_grupo, periodo);
CREATE INDEX IF NOT EXISTS idx_grupos_periodo ON grupos (periodo);

CREATE TABLE IF NOT EXISTS gc4_eventos_pendientes (
    id CHAR(36) NOT NULL PRIMARY KEY,
    tipo VARCHAR(48) NOT NULL,
    clave VARCHAR(100) NOT NULL,
    creado TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    INDEX idx_gc4_eventos_creado (creado, id)
) ENGINE=InnoDB;
