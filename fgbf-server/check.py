import os,secrets,tempfile
from pathlib import Path
import importlib.util,subprocess,socket,atexit
binpath=Path(importlib.util.find_spec("pgserver").origin).parent/"pginstall/bin"
from fastapi.testclient import TestClient
from server import app,db,root
with tempfile.TemporaryDirectory() as d:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    def run(*args):
        subprocess.run([str(binpath/args[0]),*args[1:]],check=True)
    pw=secrets.token_hex(20)
    pwfile=Path(d)/"pass"
    pwfile.write_text(pw)
    path=str(Path(d)/"db")
    run("initdb","-D",path,"-U","tester","-A","scram-sha-256","--pwfile",str(pwfile))
    run("pg_ctl","-D",path,"-l",d+"/log","-o",f"-h 127.0.0.1 -p {port} -c unix_socket_directories=''","-w","start")
    os.environ["DATABASE_URL"]=f"postgresql://tester:{pw}@127.0.0.1:{port}/postgres"
    try:
        os.environ["SYNC_TOKEN"]=secrets.token_hex(32)
        with db() as c:
            print(c.execute("show server_version").fetchone())
            c.execute(Path("schema.sql").read_text())
        client=TestClient(app)
        assert client.get("/api/health").status_code==200
        names="Chin Huq Lij ClaudAR Roho GLAM Tan Shah".split()
        scores=[332.82,330.04,314.60,311.34,308.07,297.38,291.33,289.20]
        teams=[dict(team=n,wins=int(i<4),losses=int(i>=4),pf=scores[i],pa=scores[[7,5,6,4,3,1,2,0][i]],waiver=[8,2,4,5,7,6,3,1][i]) for i,n in enumerate(names)]
        data=dict(season=2027,as_of="2020-01-01T00:00:00Z",teams=teams[::-1])
        def post():
            return client.post("/internal/standings",json=data)
        assert post().status_code==401
        client.headers["Authorization"]="Bearer "+os.environ["SYNC_TOKEN"]
        assert post().status_code==200
        assert post().status_code==409
        data["as_of"]="2020-01-02T00:00:00Z"
        teams[0]["team"]="Huq"
        assert post().status_code==422
        result=client.get("/api/standings/2027").json()
        assert [r["team"] for r in result]==names
        print("PASS",[(r["rank"],r["team"]) for r in result])
        if (root/"index.html").exists():
            from unittest.mock import patch
            from io import BytesIO
            import json
            assert "LOCAL PREVIEW" in client.get("/").text
            config=client.get("/js/config.js").text
            assert "script.google.com" not in config and "/api/feed" in config
            sample=client.get("/api/sample").json()
            assert len(sample["teams"])==8
            with patch("urllib.request.urlopen",side_effect=OSError):
                assert client.get("/api/feed").status_code==503
            with patch("urllib.request.urlopen",return_value=BytesIO(json.dumps(sample).encode())) as remote:
                assert client.get("/api/feed").json()==sample
                assert client.get("/api/feed?fresh=1").json()==sample
                assert remote.call_count==1
            assert client.get("/api/status").json()["last"]
            assert client.post("/api/feed").status_code==405
            print("PASS local preview")
    finally:
        run("pg_ctl","-D",path,"-w","stop")
