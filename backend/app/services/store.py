import json
import sqlite3
import threading
from datetime import datetime, timezone
from app.core.config import DATA
from app.schemas.requests import Settings

class Store:
    def __init__(self):
        self.lock = threading.RLock()
        self.db = sqlite3.connect(DATA / 'studio.sqlite3', check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        with self.db:
            self.db.execute('PRAGMA journal_mode=WAL')
            self.db.executescript('''
            CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY);
            INSERT OR IGNORE INTO migrations VALUES (1);
            CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, created TEXT NOT NULL, updated TEXT NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}', favorite INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS preferences (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS templates (id TEXT PRIMARY KEY, name TEXT NOT NULL, prompt TEXT NOT NULL);
            ''')
            if not self.db.execute('SELECT 1 FROM migrations WHERE version=2').fetchone():
                self.db.execute("UPDATE preferences SET payload=json_remove(payload,'$.history_enabled')")
                self.db.execute('INSERT INTO migrations VALUES(2)')
            # A previous server cannot own an active process after a clean restart.
            self.interrupted = [r[0] for r in self.db.execute("SELECT id FROM jobs WHERE status NOT IN ('COMPLETED','FAILED','CANCELLED')")]
            self.db.execute("UPDATE jobs SET status='FAILED', detail=? WHERE status NOT IN ('COMPLETED','FAILED','CANCELLED')", (json.dumps({'error': 'Предыдущий запуск приложения был прерван'}),))
    def close(self):
        self.db.close()
    def create(self, identifier, payload):
        now = datetime.now(timezone.utc).isoformat()
        with self.lock, self.db:
            self.db.execute('INSERT INTO jobs(id,created,updated,status,payload) VALUES(?,?,?,?,?)', (identifier, now, now, 'QUEUED', json.dumps(payload, ensure_ascii=False)))
        return self.get(identifier)
    @staticmethod
    def decode(row):
        if row is None:
            return None
        result = dict(row)
        result['payload'] = json.loads(result['payload'])
        result['detail'] = json.loads(result['detail'])
        result['favorite'] = bool(result['favorite'])
        return result
    def get(self, identifier):
        with self.lock:
            return self.decode(self.db.execute('SELECT * FROM jobs WHERE id=?', (identifier,)).fetchone())
    def update(self, identifier, status=None, **detail):
        with self.lock, self.db:
            job = self.get(identifier)
            if not job:
                return
            merged = job['detail'] | detail
            self.db.execute('UPDATE jobs SET status=?,detail=?,updated=? WHERE id=?', (status or job['status'], json.dumps(merged, ensure_ascii=False), datetime.now(timezone.utc).isoformat(), identifier))
    def jobs(self, limit=100):
        with self.lock:
            return [self.decode(r) for r in self.db.execute('SELECT * FROM jobs ORDER BY created DESC LIMIT ?', (limit,)).fetchall()]
    def gallery(self, query='', favorite=False, model='', resolution='', order='desc', offset=0, limit=60):
        sql = "SELECT * FROM jobs WHERE status='COMPLETED' AND json_extract(detail,'$.output') IS NOT NULL"
        args = []
        for condition, value, enabled in [
            ("instr(lower(json_extract(payload,'$.prompt')),lower(?))>0",query,bool(query)),
            ("favorite=?",1,favorite),
            ("json_extract(payload,'$.model')=?",model,bool(model)),
            ("(json_extract(detail,'$.width') || 'x' || json_extract(detail,'$.height'))=?",resolution,bool(resolution))]:
            if enabled:
                sql += ' AND ' + condition
                args.append(value)
        sql += ' ORDER BY created ' + ('ASC' if order == 'asc' else 'DESC') + ' LIMIT ? OFFSET ?'
        with self.lock:
            return [self.decode(r) for r in self.db.execute(sql, [*args, limit, offset]).fetchall()]
    def favorite(self, identifier, favorite):
        with self.lock, self.db:
            self.db.execute('UPDATE jobs SET favorite=? WHERE id=?', (int(favorite), identifier))
    def delete(self, identifier):
        with self.lock, self.db:
            self.db.execute('DELETE FROM jobs WHERE id=?', (identifier,))
    def settings(self):
        with self.lock:
            row = self.db.execute('SELECT payload FROM preferences WHERE id=1').fetchone()
            return Settings.model_validate_json(row[0]) if row else Settings()
    def save_settings(self, settings):
        with self.lock, self.db:
            self.db.execute('INSERT OR REPLACE INTO preferences VALUES(1,?)', (settings.model_dump_json(),))
    def terminal_ids(self):
        with self.lock:
            return [r[0] for r in self.db.execute("SELECT id FROM jobs WHERE status IN ('COMPLETED','FAILED','CANCELLED')")]
    def templates(self):
        with self.lock:
            return [dict(r) for r in self.db.execute('SELECT * FROM templates ORDER BY name')]
    def add_template(self, identifier, name, prompt):
        with self.lock, self.db:
            self.db.execute('INSERT INTO templates VALUES(?,?,?)', (identifier, name, prompt))
