PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, config TEXT NOT NULL, touched REAL NOT NULL);
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,room TEXT,state TEXT,role TEXT,grp INTEGER,last REAL);
CREATE INDEX IF NOT EXISTS roster ON players(room);
CREATE TABLE IF NOT EXISTS answers(room TEXT,id TEXT,k TEXT,v TEXT,PRIMARY KEY(room,id,k));
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY,room TEXT,author TEXT,kind TEXT,topic TEXT,body TEXT,status TEXT DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS marks(room TEXT,id TEXT,post INTEGER,kind TEXT,value TEXT,challenge INTEGER DEFAULT 0,PRIMARY KEY(room,id,post,kind,challenge));
PRAGMA user_version=1;
