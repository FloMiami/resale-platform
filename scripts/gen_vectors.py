#!/usr/bin/env python3
"""Independent (Python stdlib) HKDF, vault-ID, vault-hash and AAD vectors for src/crypto/vectors.json.
The test-only secret below is public on purpose and never used for a real vault."""
import base64, hashlib, hmac, json, struct, sys

def b64u(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()
def hkdf(ikm, info, n=32, salt=b""):
    prk = hmac.new(salt or b"\x00" * 32, ikm, hashlib.sha256).digest()
    okm, t, i = b"", b"", 1
    while len(okm) < n:
        t = hmac.new(prk, t + info + bytes([i]), hashlib.sha256).digest(); okm += t; i += 1
    return okm[:n]
def aad(fields):
    out = b""
    for f in fields:
        e = f.encode(); out += struct.pack(">I", len(e)) + e
    return out

secret = bytes(range(32))
sec = b64u(secret)
enc = hkdf(secret, b"enc-v1"); vid = b64u(hkdf(secret, b"vault-id-v1"))
rec = dict(recordId="AAECAwQFBgcICQoLDA0ODw", kind="deal", schemaVersion=1, version="001765300000000-ZGV2aWNlLWlkLWZvci10ZQ", deleted=False)
a = aad([vid, rec["recordId"], rec["kind"], str(rec["schemaVersion"]), rec["version"], "0"])
print(json.dumps(dict(
    _note="TEST-ONLY vectors. The secret is public and must never be used for a real vault.",
    secret=sec, hkdf_enc_v1_hex=enc.hex(), vault_id=vid,
    vault_hash_upper=hashlib.sha256(vid.encode()).hexdigest().upper(),
    record=rec, aad_hex=a.hex()), indent=1))
