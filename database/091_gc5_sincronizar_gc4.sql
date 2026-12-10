-- saes-dev: corrige lo que GC-5 guardó mientras usaba grupos simulados (GC5_DEPENDENCIAS=simulado).
-- 1) Las inscripciones copian la clave de grupo y la materia reales de GC-4 (el grupo 2 es 1CM5, no 1CM1).
-- 2) Los lugares ocupados de GC-4 cuentan las inscripciones activas; el grupo lleno a propósito se queda lleno.
-- Excepción de una sola vez a "un GC no lee la BD de otro": es una corrección de datos, no código.
-- Se puede correr varias veces.
UPDATE gc5.inscripcion i
JOIN gc4.grupos g ON g.id = i.id_grupo AND g.periodo = i.periodo
JOIN gc4.materias m ON m.clave = g.clave_materia
SET i.clave_grupo = g.clave_grupo, i.clave_materia = g.clave_materia, i.nombre_materia = m.nombre;

UPDATE gc4.grupos g
SET g.inscritos = (SELECT COUNT(*) FROM gc5.inscripcion i
                   WHERE i.id_grupo = g.id AND i.periodo = g.periodo AND i.estado = 'ACTIVA')
WHERE g.periodo = '2027-1' AND g.inscritos < g.cupo_total;
