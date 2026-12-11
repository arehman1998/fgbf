#!/usr/bin/env python3
"""Refresh data/static.json "bp" (Breaking Point matches) — the fallback the site uses until the feed carries them.
Same compact shape as feed/Code.gs fetchBp(). Usage: python3 tools/bp_refresh.py"""
import json, subprocess, urllib.parse, pathlib
def page(status):
    inp = {'0': {'json': {'seasonId': 2027, 'status': status, 'cdlOnly': False, 'teamIds': [], 'eventIds': [], 'pageSize': 60, 'slug': 'cod'}}}
    u = 'https://breakingpoint.gg/api/trpc/cached.matches.fetchMatchesPage?batch=1&input=' + urllib.parse.quote(json.dumps(inp))
    return json.loads(subprocess.check_output(['curl', '-s', u]))[0]['result']['data']['json']['data']
out = []
for m in page('completed') + page('upcoming_live'):
    out.append({'id': str(m['id']), 'ev': m['event_id'], 'start': m['datetime'], 'round': (m.get('round') or {}).get('name', ''), 'st': m['status'],
                't1': (m.get('team1') or {}).get('name'), 't2': (m.get('team2') or {}).get('name'), 's1': m['team_1_score'], 's2': m['team_2_score'],
                'w': None if m['winner_id'] is None else (1 if m['winner_id'] == m['team_1_id'] else 2), 'lnx': m['loser_next_match_id'] is not None})
p = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'static.json'
d = json.loads(p.read_text()); d['bp'] = out; d.setdefault('eventPeriods', {})['1245'] = 'min1.1'
# Pro roster news fallback (same compact shape as feed/Roster.gs fetchTransfers), moves since 2026-12-01.
SINCE = '2026-12-01'
inp = {'0': {'json': {'limit': 50, 'searchTerm': '', 'startDate': '2026-11-17T00:00:00.000Z', 'endDate': ''}}}
u = 'https://breakingpoint.gg/api/trpc/playerTransfers.fetchTransfers?batch=1&input=' + urllib.parse.quote(json.dumps(inp))
tr = json.loads(subprocess.check_output(['curl', '-s', u]))[0]['result']['data']['json']['data']
d['transfers'] = [{'id': t['id'], 'tag': (t.get('player') or {}).get('tag', ''), 'date': t.get('start_date') or '', 'logged': (t.get('created_at') or '')[:10],
                   'from': (t.get('teamFrom') or {}).get('name'), 'to': (t.get('teamTo') or {}).get('name'),
                   'roleFrom': (t.get('roleFrom') or {}).get('role'), 'roleTo': (t.get('roleTo') or {}).get('role')}
                  for t in tr if (t.get('start_date') or '') >= SINCE or (t.get('created_at') or '')[:10] >= SINCE]
p.write_text(json.dumps(d, indent=1, ensure_ascii=False) + '\n'); print(len(out), 'matches')
