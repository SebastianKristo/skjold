"""Account scoped web storage. No Cloud credentials in the parcel database."""
import json
import math
import re


def library(db, subject):
    row = db.execute("SELECT revision, items FROM libraries WHERE subject=?", (subject,)).fetchone()
    return {"revision": row[0], "items": json.loads(row[1])} if row else {"revision": 0, "items": []}


def validate(items):
    def require(condition):
        if not condition:
            raise ValueError("Ugyldige pakkedata.")

    def number(n):
        return type(n) in (int, float) and 0 < n <= 10**14 and math.isfinite(n)

    require(isinstance(items, list) and len(items) <= 1000)
    seen = set()
    for p in items:
        require(isinstance(p, dict) and set(p) <= set(
            "id carrier name sent stage title date icon weight cm created archive star note sender recipient delivery".split()))
        require(re.fullmatch(r"[A-Za-z0-9-]{5,40}", p["id"]) and p["id"] not in seen)
        seen.add(p["id"])
        for k in ("carrier", "name", "title", "date"):
            require(isinstance(p[k], str) and 0 < len(p[k]) <= 180)
        require(p["icon"] in ("package", "package-check") and p["stage"] in (0, 3))
        require((p["date"],p["title"]) in (("Lagret","Venter på sporing"),("Levert","Levert")))
        require(number(p["created"]))
        require(all(type(p.get(k, False)) is bool for k in ("archive", "star", "sent")))
        require(isinstance(p.get("note", ""), str) and len(p.get("note", "")) <= 800)
        require(p.get("weight") is None or number(p["weight"]))
        dims = p.get("cm")
        require(dims is None or isinstance(dims, list) and len(dims) == 3 and all(map(number, dims)))
        for k in ("sender", "recipient", "delivery"):
            a = p.get(k)
            if a is not None:
                require(isinstance(a, dict) and set(a) <= {"person", "street", "zip", "town", "country"})
                require(all(isinstance(v, str) and len(v) <= 240 for v in a.values()))


def write(db, subject, data):
    validate(data["items"])
    revision = data["revision"]
    if type(revision) is not int or not 0 <= revision < 2**53:
        raise ValueError("Ugyldig versjon.")
    encoded = json.dumps(data["items"], allow_nan=False)
    if revision == 0:
        changed = db.execute("INSERT OR IGNORE INTO libraries VALUES(?,1,?)", (subject, encoded))
    else:
        changed = db.execute("UPDATE libraries SET revision=revision+1,items=? WHERE subject=? AND revision=?",
                             (encoded, subject, revision))
    if not changed.rowcount:
        raise ValueError("Pakkene er endret i et annet vindu. Last inn på nytt.")
    return {"revision": revision + 1}
