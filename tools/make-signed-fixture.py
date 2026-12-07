"""Create a pyHanko-signed PDF for local verification tests.

Development-only helper. Requires pyHanko and a PEM key/certificate:
  python -m pip install pyhanko
  python tools/make-signed-fixture.py KEY.pem CERT.pem source.pdf output.pdf

The application itself does not use Python or pyHanko at runtime.
"""
from pathlib import Path
import sys

from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.sign import PdfSigner, signers
from pyhanko.sign.fields import SigFieldSpec


def main() -> None:
    if len(sys.argv) != 5:
        raise SystemExit("usage: make-signed-fixture.py KEY.pem CERT.pem source.pdf output.pdf")
    key, cert, source, output = map(Path, sys.argv[1:])
    signer = signers.SimpleSigner.load(str(key), str(cert))
    with source.open("rb") as handle:
        writer = IncrementalPdfFileWriter(handle)
        spec = SigFieldSpec("TestSignature", on_page=0, box=(36, 650, 230, 720))
        meta = signers.PdfSignatureMetadata(
            field_name="TestSignature",
            reason="Verification test",
            location="Local",
        )
        with output.open("wb+") as target:
            PdfSigner(meta, signer, new_field_spec=spec).sign_pdf(writer, output=target)
    print(output)


if __name__ == "__main__":
    main()
