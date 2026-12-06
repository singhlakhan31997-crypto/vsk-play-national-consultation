"""Take a consistent SQLite backup including committed WAL changes."""
import sqlite3,sys
from pathlib import Path
src,dst=map(Path,sys.argv[1:3])
if not src.is_file() or dst.exists():raise SystemExit('Provide an existing source and a fresh backup path.')
with sqlite3.connect(src.as_uri()+'?mode=ro' if src.is_absolute() else src.resolve().as_uri()+'?mode=ro',uri=True) as a,sqlite3.connect(dst) as b:
    a.backup(b)
    assert b.execute('PRAGMA integrity_check').fetchone()==('ok',)
