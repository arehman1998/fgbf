CREATE TABLE IF NOT EXISTS snapshots (
 season integer NOT NULL,
 as_of timestamptz NOT NULL,
 PRIMARY KEY(season,as_of)
);
CREATE TABLE IF NOT EXISTS standings (
 season integer NOT NULL,
 as_of timestamptz NOT NULL,
 team text NOT NULL,
 wins integer NOT NULL CHECK(wins>=0),
 losses integer NOT NULL CHECK(losses>=0),
 pf numeric(12,2) NOT NULL,
 pa numeric(12,2) NOT NULL,
 waiver integer NOT NULL CHECK(waiver BETWEEN 1 AND 8),
 PRIMARY KEY(season,as_of,team),
 UNIQUE(season,as_of,waiver),
 FOREIGN KEY(season,as_of) REFERENCES snapshots
);
CREATE OR REPLACE VIEW latest_standings AS
 SELECT rank() OVER(PARTITION BY season ORDER BY wins DESC, losses ASC, pf DESC) AS rank,s.*
 FROM standings s JOIN (SELECT season,max(as_of) as as_of FROM snapshots GROUP BY season) latest USING(season,as_of);

CREATE TABLE IF NOT EXISTS public_cache (
 kind text PRIMARY KEY CHECK (kind IN ('feed','sample')),
 payload jsonb NOT NULL,
 saved timestamptz NOT NULL DEFAULT clock_timestamp()
);
