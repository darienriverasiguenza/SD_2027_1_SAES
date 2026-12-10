-- Script para el esquema del GC-4 (Diego y Braulio) en MariaDB
CREATE TABLE IF NOT EXISTS materias (
    clave VARCHAR(20) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL
);

-- Tabla de grupos (con AUTO_INCREMENT para MariaDB)
CREATE TABLE IF NOT EXISTS grupos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    clave_materia VARCHAR(20),
    clave_grupo VARCHAR(20) NOT NULL,
    periodo VARCHAR(20) NOT NULL,
    cupo_total INT NOT NULL,
    inscritos INT DEFAULT 0,
    UNIQUE(clave_materia, clave_grupo, periodo),
    FOREIGN KEY (clave_materia) REFERENCES materias(clave)
);

-- Insertamos una materia de prueba
INSERT INTO materias (clave, nombre) VALUES ('MAT01', 'Matemáticas Básicas') ON DUPLICATE KEY UPDATE nombre=nombre;