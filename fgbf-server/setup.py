import os,secrets
from pathlib import Path
if not Path(".env").exists():
    with os.fdopen(os.open(".env",os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),"w") as f:
        for key in ("DB_PASSWORD","SYNC_TOKEN"):
            print(key+"="+secrets.token_hex(32),file=f)
