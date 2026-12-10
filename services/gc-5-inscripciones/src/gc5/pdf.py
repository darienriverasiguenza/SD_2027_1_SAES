"""Comprobante de reinscripción en PDF con código QR.

Se arma el PDF a mano (texto + cuadritos negros para el QR) para no depender de librerías con
partes en C (Pillow, reportlab), que complican compilar la Lambda. `segno` es Python puro y solo
calcula la matriz del QR.
"""
import segno

ANCHO, ALTO = 612, 792  # tamaño carta en puntos (1/72 de pulgada)


def _texto_pdf(texto):
    # PDF usa WinAnsi (cp1252) para las fuentes estándar; se escapan \ ( )
    crudo = texto.encode("cp1252", errors="replace").decode("latin-1")
    return crudo.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _linea(x, y, texto, tamano=11, negrita=False):
    fuente = "F2" if negrita else "F1"
    return f"BT /{fuente} {tamano} Tf {x} {y} Td ({_texto_pdf(texto)}) Tj ET\n"


def _qr(contenido, x, y, tamano):
    qr = segno.make(contenido, error="m")
    filas = list(qr.matrix_iter(border=0))
    modulo = tamano / len(filas)
    trazos = ["0 0 0 rg\n"]
    for r, fila in enumerate(filas):
        for c, oscuro in enumerate(fila):
            if oscuro:
                trazos.append(f"{x + c * modulo:.2f} {y + tamano - (r + 1) * modulo:.2f} {modulo:.2f} {modulo:.2f} re\n")
    trazos.append("f\n")
    return "".join(trazos)


def comprobante(carga):
    """carga: resultado de repo.obtener_carga(folio) (folio, boleta, periodo, fecha, inscripciones)."""
    nombre = carga["inscripciones"][0]["nombreAlumno"] if carga["inscripciones"] else ""
    contenido = [
        _linea(50, 740, "SAES - Comprobante de reinscripción", 18, negrita=True),
        _linea(50, 710, f"Folio: {carga['folio']}", 12, negrita=True),
        _linea(50, 692, f"Alumno: {nombre}"),
        _linea(50, 676, f"Boleta: {carga['boleta']}"),
        _linea(50, 660, f"Periodo: {carga['periodo']}"),
        _linea(50, 644, f"Fecha: {str(carga['fecha'])[:19]} UTC"),
        _linea(50, 610, "Grupo      Materia", 11, negrita=True),
    ]
    y = 592
    for i in carga["inscripciones"]:
        contenido.append(_linea(50, y, f"{i['claveGrupo']:<10} {i['claveMateria']} - {i['nombreMateria']}"))
        y -= 16
    contenido.append(_qr(f"SAES|{carga['folio']}|{carga['boleta']}|{carga['periodo']}", 430, 620, 130))
    contenido.append(_linea(430, 605, "Verifica con el folio", 8))
    flujo = "".join(contenido).encode("latin-1")

    objetos = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {ANCHO} {ALTO}] "
        f"/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        f"<< /Length {len(flujo)} >>\nstream\n".encode() + flujo + b"endstream",
    ]
    salida = bytearray(b"%PDF-1.4\n")
    posiciones = []
    for n, obj in enumerate(objetos, start=1):
        posiciones.append(len(salida))
        salida += f"{n} 0 obj\n".encode() + obj + b"\nendobj\n"
    inicio_xref = len(salida)
    salida += f"xref\n0 {len(objetos) + 1}\n0000000000 65535 f \n".encode()
    for p in posiciones:
        salida += f"{p:010d} 00000 n \n".encode()
    salida += f"trailer\n<< /Size {len(objetos) + 1} /Root 1 0 R >>\nstartxref\n{inicio_xref}\n%%EOF\n".encode()
    return bytes(salida)
