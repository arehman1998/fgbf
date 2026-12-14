# FGBF on Windows — local read-only preview

Extract the entire GitHub branch. Start Docker Desktop using Linux containers. Double-click Start-FGBF.cmd in fgbf-server. The first build downloads images and Python packages. The launcher generates local secrets once and opens http://127.0.0.1:8000 after the health check. Stop-FGBF.cmd shuts down both containers while retaining the database volume. Never share .env. Docker Compose also works from this directory after python setup.py.

This uses the checked-out site, including the original adapter and team aliases. Only selected public assets are mounted. The server fetches the configured public Apps Script feed on demand, stores it as PostgreSQL JSONB and reuses it for 60 seconds. Check /api/status for the last database refresh. On failure the app can show the browser cache or the repository sample from /api/sample. The sample is from December 9 and is not a current result. The timestamp indicates a successful fetch, not an audit. Lineups, moves and trade writes are disabled. External links can leave the local preview. No private PIN is required.

The separate /api/standings/2027 staging endpoint starts empty and is not used to override official standings. POST /internal/standings expects a bearer SYNC_TOKEN and eight complete balanced rows (see check.py). It does not model ties yet. No automated imports into this separate table. Apps Script remains authoritative.

Local testing only. Keep port 8000 bound to loopback. Do not deploy the local database administrator credentials or expose this service to the internet. For production, separate database roles, validate full feed versions, add TLS, backups, authenticated private workflows and verify parity before switching traffic. Schema initialization runs only on a new volume.

Linux integration test with Python 3.12 from this folder:
    
    python -m pip install -r requirements.txt pgserver==0.1.4 httpx
    python check.py

Tests start an isolated temporary PostgreSQL database, with mock public feed requests.
