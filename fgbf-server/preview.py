"""Read-only local preview of the public FGBF feed."""
import json, re, urllib.request
from pathlib import Path
from fastapi import HTTPException, Response, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from psycopg.types.json import Jsonb

def install(app, db, root=Path("public")):
    app.add_middleware(TrustedHostMiddleware,allowed_hosts=["localhost","127.0.0.1","testserver"])
    config=(root/"js/config.js").read_text(encoding="utf8")
    url=re.search(r'feedUrl:\s*"(https://script\.google\.com/macros/s/[\w-]+/exec)"',config)
    if not url:
        raise RuntimeError("Cannot locate public feed URL")
    config=re.sub(r'(lineupUrl|waiverFormUrl|feedUrl|snapshotUrl):\s*"[^"]*"',r'\1: ""',config)
    config+='\nObject.assign(window.FGBF_CONFIG,{feedUrl:"/api/feed",snapshotUrl:"/api/sample",movesOn:false});'
    html=(root/"index.html").read_text(encoding="utf8")
    html=re.sub(r'<script>if \("serviceWorker".*?</script>',"",html)
    html=html.replace("<body>",'<body><div style="background:#ffe18b;color:#111;padding:10px;text-align:center;font-weight:bold">LOCAL PREVIEW · Read only · <span id="dbstate">Checking public feed</span></div>')
    html=html.replace('</body>',"""<script>
    async function statusCheck(){
      try {
        const s=await (await fetch('/api/status')).json();
        document.getElementById('dbstate').textContent=s.last ? 'Last public feed saved '+new Date(s.last).toLocaleString() : 'No public feed saved · sample or browser cache';
      } catch {document.getElementById('dbstate').textContent='Server offline'}
    }
    statusCheck();setInterval(statusCheck,5000);
    </script></body>""")
    @app.middleware("http")
    async def local(request: Request,call_next):
        response=await call_next(request)
        response.headers["Content-Security-Policy"]="connect-src 'self'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'unsafe-inline'"
        response.headers["Cache-Control"]="no-store"
        return response

    @app.get("/")
    def home():
        return HTMLResponse(html)

    @app.get("/js/config.js")
    def settings():
        return Response(config,media_type="application/javascript")

    @app.get("/api/status")
    def status():
        with db() as c:
            return c.execute("SELECT max(saved) AS last FROM public_cache WHERE kind='feed'").fetchone()

    @app.get("/api/sample")
    def sample():
        with db() as c:
            c.execute("INSERT INTO public_cache(kind,payload) VALUES ('sample',%s) ON CONFLICT DO NOTHING",
                      (Jsonb(json.loads((root/"data/sample.json").read_bytes())),))
            return c.execute("SELECT payload FROM public_cache WHERE kind='sample'").fetchone()["payload"]

    @app.get("/api/feed")
    def feed(request: Request):
        if set(request.query_params)-{"fresh"}:
            raise HTTPException(404,"Only public snapshots are available")
        with db() as c:
            c.execute("SELECT pg_advisory_xact_lock(704272)")
            old=c.execute("SELECT payload, saved > now()-interval '60 seconds' AS recent FROM public_cache WHERE kind='feed'").fetchone()
            if old and old["recent"]:
                return old["payload"]
            try:
                with urllib.request.urlopen(url.group(1),timeout=12) as f:
                    doc=json.loads(f.read(8000001))
                raw=doc.get("raw") or {}
                if not (isinstance(raw.get("standings"),list) and len(raw["standings"])>=8
                        or isinstance(doc.get("teams"),list) and len(doc["teams"])==8 and doc.get("period")):
                    raise ValueError()
            except (ValueError,OSError,AttributeError,TypeError):
                raise HTTPException(503,"Public feed unavailable. Use the labeled fallback.")
            return c.execute("""INSERT INTO public_cache(kind,payload) VALUES ('feed',%s)
                ON CONFLICT(kind) DO UPDATE SET payload=excluded.payload,saved=clock_timestamp()
                RETURNING payload""",(Jsonb(doc),)).fetchone()["payload"]

    for folder in ("js","css","data","logos","icons"):
        if (root/folder).is_dir():
            app.mount("/"+folder,StaticFiles(directory=root/folder))
