"""Private single-process receiver. Keep database and logs outside the public site."""
import argparse
from collections import Counter
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import re
import sqlite3
import time
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://edu-drill.com"
CATEGORIES = {"answer":"教材", "ruby":"教材", "print":"印刷", "screen":"画面",
              "hint":"要望", "space":"要望", "more":"要望"}
FIELDS = set("version path unit step seed big fold shuffle pages mode kind item".split())


@lru_cache
def catalog():
    valid = {"/sansu/story.html":{"story"}, "/seikatsu/budget.html":{"budget"},
             "/kokugo/particle.html":{"particle"}, "/sansu/":set(), "/seikatsu/":set()}
    for loc in ET.parse(ROOT/"sitemap.xml").findall(".//{*}loc"):
        p = urlsplit(loc.text)
        if p.query:
            valid[p.path].add(next(iter(parse_qs(p.query).values()))[0])
    for name, files in [("diff","kanji?-diff-data.js"), ("okurigana","kanji-okurigana-data.js"),
                        ("puzzle","kanji-puzzle-data.js"), ("bun","kanji?-data.js"),
                        ("kaki","kanji?-data.js"), ("yomi","kanji?-data.js")]:
        valid["/kokugo/kanji-" + name + ".html"] = {
            unit for f in (ROOT/"kokugo").glob(files)
            for unit in re.findall(r'\bid:\s*"([a-z0-9-]+)"', f.read_text())}
    return valid


def valid(d):
    if type(d) is not dict or set(d) != FIELDS:
        return False
    if any(type(d[k]) is not str for k in ("unit","path","kind","step","mode")):
        return False
    if any(type(d[k]) is not bool for k in ("big","fold","shuffle")):
        return False
    if any(type(d[k]) is not int for k in ("item","version","pages","seed")):
        return False
    path = d["path"]
    steps = ["step1","step2","step3","all"]
    if path.endswith(("okurigana.html","puzzle.html")):
        steps = steps[:2]
    elif path == "/seikatsu/" or d["unit"] in ("story","budget","particle"):
        steps = steps[:3]
    return (d["version"] == 2 and d["unit"] in catalog().get(path, set())
            and d["kind"] in CATEGORIES and d["step"] in steps
            and d["mode"] in ("problems","answers","both") and d["pages"] in (1,5,10)
            and -1 <= d["item"] <= 50 and 1 <= d["seed"] < 1000000)


def database(path):
    path = Path(path).resolve()
    if path.is_relative_to(ROOT):
        raise ValueError("Use a private directory outside the web root")
    os.umask(0o077)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.execute("""CREATE TABLE IF NOT EXISTS reports(
        id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT, category TEXT,
        hits INTEGER DEFAULT 1, created INTEGER, state TEXT DEFAULT 'pending')""")
    purge(db)
    return db


def purge(db):
    with db:
        db.execute("DELETE FROM reports WHERE created < ?", (time.time()-30*86400,))


def receive(db, d):
    if not valid(d):
        return 400
    payload = json.dumps(d, sort_keys=True)
    with db:
        cur = db.execute("UPDATE reports SET hits=hits+1 WHERE payload=? AND state='pending'", (payload,))
        if not cur.rowcount:
            db.execute("INSERT INTO reports(payload,category,created) VALUES (?,?,?)",
                       (payload,CATEGORIES[d["kind"]],int(time.time())))
    return 201


class Receiver(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code):
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if code == 201:
            self.wfile.write(b'{"received":true}')

    def do_OPTIONS(self):
        self.reply(204 if self.path == "/feedback" and self.headers.get("Origin") == ORIGIN else 403)

    def do_POST(self):
        if self.path != "/feedback" or self.headers.get("Origin") != ORIGIN:
            return self.reply(403)
        if self.headers.get_content_type() != "application/json":
            return self.reply(415)
        if not self.server.allow(self.client_address[0]):
            return self.reply(429)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 1024:
                return self.reply(413)
            self.connection.settimeout(3)
            data = json.loads(self.rfile.read(size))
        except (ValueError, TimeoutError, RecursionError):
            return self.reply(400)
        self.reply(receive(self.server.db, data))


class Server(HTTPServer):
    def __init__(self, address, db):
        self.db = db
        self.hour = self.purge_at = 0
        super().__init__(address, Receiver)

    def allow(self, client):
        window = int(time.time())//60
        if self.hour != window:
            self.hour = window
            self.counts = Counter()
        if self.counts.total() >= 90 or self.counts[client] >= 10:
            return False
        self.counts[client] += 1
        return True

    def service_actions(self):
        if time.time() >= self.purge_at:
            purge(self.db)
            self.purge_at = time.time()+60


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("db")
    parser.add_argument("command", choices=["serve","list","approve"])
    parser.add_argument("number", type=int, nargs="?")
    args = parser.parse_args()
    conn = database(args.db)
    if args.command == "serve":
        Server(("127.0.0.1",8787),conn).serve_forever()
    elif args.command == "list":
        for report in conn.execute("SELECT id,category,hits,state,payload FROM reports ORDER BY id DESC"):
            print(*report)
    else:
        with conn:
            if not conn.execute("UPDATE reports SET state='approved' WHERE id=? AND state='pending'",
                                (args.number,)).rowcount:
                raise SystemExit("No pending report with that ID")

