"""Avisos por SQS: eventos de GC-5 y GC-6 -> avisos del alumno (sin AWS ni BD)."""
import json
import os
import sys
import unittest
from contextlib import contextmanager

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import avisos  # noqa: E402
from errores import ErrorApi  # noqa: E402
from seguridad import Usuario  # noqa: E402


class RepoFalso:
    def __init__(self, falla=False):
        self.filas, self.falla = {}, falla

    @contextmanager
    def transaccion(self):
        yield

    def guardar_aviso(self, id_evento, boleta, origen, tipo, mensaje):
        if self.falla:
            raise RuntimeError("BD caída")
        self.filas.setdefault((id_evento, boleta), (origen, tipo, mensaje))  # igual que INSERT IGNORE

    def avisos(self, boleta):
        return [{"mensaje": m} for (_, b), (_, _, m) in self.filas.items() if b == boleta]


def mensaje(id_, **evento):
    return {"messageId": id_, "body": json.dumps({"version": 1, "idEvento": f"e-{id_}", **evento})}


INSCRIPCION = dict(origen="GC-5", tipo="INSCRIPCION_REALIZADA", boleta="2027630001", periodo="2027-1", folio="I-2027-1-000009",
                   materias=[{"claveMateria": "C103", "claveGrupo": "1CM2", "nombreMateria": "Física"}])


class Avisos(unittest.TestCase):
    def test_inscripcion_y_resultados_generan_avisos(self):
        repo = RepoFalso()
        fallidos = avisos.procesar([
            mensaje("1", **INSCRIPCION),
            mensaje("2", origen="GC-6", tipo="RESULTADOS_PUBLICADOS", periodo="2027-1", claveMateria="C101",
                    boletas=["2027630001", "2027630002"]),
            mensaje("3", origen="GC-4", tipo="DESCONOCIDO"),
        ], repo)
        self.assertEqual(fallidos, [])
        self.assertEqual(len(repo.filas), 3)
        self.assertIn("I-2027-1-000009: C103 (1CM2)", repo.filas[("e-1", "2027630001")][2])
        self.assertIn("calificaciones de C101", repo.filas[("e-2", "2027630002")][2])

    def test_mensaje_repetido_no_duplica(self):
        repo = RepoFalso()
        avisos.procesar([mensaje("1", **INSCRIPCION), mensaje("1", **INSCRIPCION)], repo)
        self.assertEqual(len(repo.filas), 1)

    def test_fallas_se_reportan_para_reintentar(self):
        fallidos = avisos.procesar([mensaje("1", **INSCRIPCION), {"messageId": "x", "body": "no es json"}], RepoFalso(falla=True))
        self.assertEqual(fallidos, [{"itemIdentifier": "1"}, {"itemIdentifier": "x"}])

    def test_movimiento_resuelto(self):
        [(boleta, texto)] = avisos.mensajes({"tipo": "MOVIMIENTO_RESUELTO", "boleta": "2027630002", "folio": "M-1",
                                             "tipoMovimiento": "BAJA", "estado": "RECHAZADA"})
        self.assertEqual((boleta, texto), ("2027630002", "Tu solicitud de baja M-1 fue rechazada."))

    def test_alumno_solo_ve_sus_avisos(self):
        repo = RepoFalso()
        avisos.procesar([mensaje("1", **INSCRIPCION)], repo)
        ana = Usuario("2027630001", frozenset({"Alumno"}))
        self.assertEqual(avisos.consultar_avisos("2027630001", ana, repo)[0], 200)
        with self.assertRaises(ErrorApi) as e:
            avisos.consultar_avisos("2027630002", ana, repo)
        self.assertEqual(e.exception.estado, 404)


if __name__ == "__main__":
    unittest.main()
