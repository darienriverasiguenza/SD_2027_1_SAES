CREATE DATABASE IF NOT EXISTS gc3 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE gc3;
CREATE TABLE IF NOT EXISTS docente (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    apellidos VARCHAR(200) NOT NULL,
    correo VARCHAR(150) NOT NULL,
    estatus ENUM('ACTIVO', 'INACTIVO', 'LICENCIA') NOT NULL DEFAULT 'ACTIVO',
    CONSTRAINT uq_docente_correo UNIQUE (correo)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS asignacion (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    id_docente BIGINT NOT NULL,
    clave_materia VARCHAR(20) NOT NULL,
    id_grupo BIGINT NOT NULL,
    CONSTRAINT fk_asignacion_docente FOREIGN KEY (id_docente) REFERENCES docente(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT uq_asignacion_grupo UNIQUE (id_grupo),
    INDEX idx_asignacion_docente (id_docente),
    INDEX idx_asignacion_materia (clave_materia)
) ENGINE=InnoDB;
-- Ejecutar los INSERT una vez, exclusivamente en una base de prueba nueva.
INSERT INTO docente (id, nombre, apellidos, correo, estatus) VALUES
    (1001, 'Carlos', 'Mendoza Ruiz', 'cmendoza@ipn.mx', 'ACTIVO'),
    (1002, 'Laura', 'Hernández Soto', 'lhernandez@ipn.mx', 'LICENCIA'),
    (1003, 'Jorge', 'Ramírez Vega', 'jramirez@ipn.mx', 'INACTIVO'),
    (1004, 'Sofía', 'Castro López', 'scastro@ipn.mx', 'ACTIVO');
INSERT INTO asignacion (id, id_docente, clave_materia, id_grupo) VALUES
    (1, 1001, 'C101', 501), (2, 1001, 'C102', 502);
