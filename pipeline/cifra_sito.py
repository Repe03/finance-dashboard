"""Prepara la versione online del sito, cifrata con password.

Il sito pubblico contiene solo una pagina di accesso e file cifrati (AES-256-GCM, chiave
ricavata dalla password con PBKDF2-SHA256). Senza password si vede solo la pagina di accesso.

Uso:  SITE_PASSWORD=...  python cifra_sito.py ../site ../_sito
"""
import base64
import gzip
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 600_000
SALT = hashlib.sha256(b"finance-dashboard/sito-privato").digest()[:16]  # fisso: il "ricordami" resta valido tra un aggiornamento e l'altro


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    pwd = os.environ.get("SITE_PASSWORD", "")
    if len(pwd) < 10:
        sys.exit("SITE_PASSWORD mancante o troppo corta (minimo 10 caratteri)")
    key = hashlib.pbkdf2_hmac("sha256", pwd.encode("utf-8"), SALT, ITER, dklen=32)
    aes = AESGCM(key)

    def enc(data: bytes) -> bytes:
        iv = os.urandom(12)  # compresso prima di cifrare: 5-8 volte più leggero sul telefono
        return iv + aes.encrypt(iv, gzip.compress(data, 9, mtime=0), None)

    if out.exists():
        shutil.rmtree(out)
    (out / "data").mkdir(parents=True)

    html = (src / "index.html").read_text(encoding="utf-8")
    body = html.split("<body>", 1)[1].rsplit("</body>", 1)[0]
    body = "\n".join(l for l in body.splitlines() if not l.strip().startswith("<script src="))
    bundle = {
        "html": body,
        "css": (src / "style.css").read_text(encoding="utf-8"),
        "js": [(src / f).read_text(encoding="utf-8") for f in ("config.js", "app.js", "info.js")],
    }
    (out / "app.enc").write_bytes(enc(json.dumps(bundle).encode("utf-8")))
    for f in (src / "data").glob("*.json"):
        (out / "data" / (f.name + ".enc")).write_bytes(enc(f.read_bytes()))

    login = (Path(__file__).parent / "accesso.html").read_text(encoding="utf-8")
    login = login.replace("__SALT__", base64.b64encode(SALT).decode()).replace("__ITER__", str(ITER))
    (out / "index.html").write_text(login, encoding="utf-8")
    (out / ".nojekyll").write_text("")
    for f in (Path(__file__).parent / "pwa").iterdir():  # per installarla come app sul telefono
        shutil.copy(f, out / f.name)
    (out / "robots.txt").write_text("User-agent: *\nDisallow: /\n")
    print(f"Sito cifrato in {out}: {len(list((out / 'data').iterdir()))} file dati")


if __name__ == "__main__":
    main()
