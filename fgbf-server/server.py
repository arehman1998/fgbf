import os, secrets
from pathlib import Path
from decimal import Decimal
from fastapi import FastAPI, HTTPException, Header
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, AwareDatetime, Field, ConfigDict
import psycopg
from psycopg.rows import dict_row

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

def db():
    return psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=5, row_factory=dict_row)

class Row(BaseModel):
    model_config = ConfigDict(extra="forbid")
    team: str = Field(min_length=1,max_length=50,pattern=r"^[a-zA-Z0-9_. -]+$")
    wins: int = Field(ge=0,le=500)
    losses: int = Field(ge=0,le=500)
    pf: Decimal = Field(max_digits=12,decimal_places=2,allow_inf_nan=False)
    pa: Decimal = Field(max_digits=12,decimal_places=2,allow_inf_nan=False)
    waiver: int = Field(ge=1,le=8)

class Snapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    season: int = Field(ge=2027,le=2100)
    as_of: AwareDatetime
    teams: list[Row] = Field(min_length=8,max_length=8)

@app.get("/api/health")
def health():
    with db() as c:
        c.execute("SELECT 1 FROM latest_standings LIMIT 1")
    return {"ready":True}

@app.get("/api/standings/{season}")
def standings(season:int):
    with db() as c:
        rows=c.execute("SELECT * FROM latest_standings WHERE season=%s ORDER BY rank,team",(season,)).fetchall()
    if not rows:
        raise HTTPException(404,"No published snapshot")
    return rows

@app.post("/internal/standings")
def ingest(data:Snapshot,authorization:str=Header(default="")):
    token=os.environ.get("SYNC_TOKEN","")
    if len(token)<32 or not secrets.compare_digest(authorization.encode(),("Bearer "+token).encode()):
        raise HTTPException(401,"Invalid credentials")
    rows=data.teams
    if (len({r.team.strip().lower() for r in rows if r.team.strip()})!=8
        or len({r.waiver for r in rows})!=8 or sum(r.wins-r.losses for r in rows)
        or sum(r.pf-r.pa for r in rows)):
        raise HTTPException(422,"Unbalanced or duplicate standings")
    with db() as c:
        c.execute("SELECT pg_advisory_xact_lock(%s)",(data.season,))
        if c.execute("SELECT %s > now() + interval '5 minutes' AS future",(data.as_of,)).fetchone()["future"]:
            raise HTTPException(422,"Future timestamp")
        last=c.execute("SELECT max(as_of) AS t FROM snapshots WHERE season=%s",(data.season,)).fetchone()["t"]
        if last and last>=data.as_of:
            raise HTTPException(409,"Snapshot already recorded or stale")
        c.execute("INSERT INTO snapshots VALUES (%s,%s)",(data.season,data.as_of))
        with c.cursor() as cur:
            cur.executemany("INSERT INTO standings VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                [(data.season,data.as_of,r.team.strip(),r.wins,r.losses,r.pf,r.pa,r.waiver) for r in rows])
    return {"stored":8}

root = Path("public") if Path("public/index.html").is_file() else Path("..")
if (root/"index.html").is_file():
    from preview import install
    install(app,db,root)
