"""SQLite 저장소. 테이블은 사양 그대로 TrainingSessions, EMGSamples 두 개다.

- 실측은 emg_real.db, 데모(가상 신호)는 emg_demo.db로 파일을 나눈다. (설정 db_filename 참고)
- date는 장치 기준 현지 날짜(YYYY-MM-DD), start_time은 ISO 8601, duration은 초,
  avg_emg·max_emg·activity는 활성도(%), emg_value는 포락선 값(0~1023 눈금).
- 진행 중인 훈련은 duration=0으로 저장된다. 비정상 종료 뒤에는 recover_unfinished()가 정리한다.
"""

from __future__ import annotations

import sqlite3
import threading
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

SCHEMA = """
CREATE TABLE IF NOT EXISTS TrainingSessions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    date           TEXT    NOT NULL,
    start_time     TEXT    NOT NULL,
    duration       INTEGER NOT NULL DEFAULT 0,
    movement_count INTEGER NOT NULL DEFAULT 0,
    avg_emg        REAL    NOT NULL DEFAULT 0,
    max_emg        REAL    NOT NULL DEFAULT 0,
    assist_level   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS EMGSamples (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  INTEGER NOT NULL REFERENCES TrainingSessions(id) ON DELETE CASCADE,
    timestamp   REAL    NOT NULL,
    emg_value   REAL    NOT NULL,
    activity    REAL    NOT NULL,
    motor_state TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON TrainingSessions(date);
CREATE INDEX IF NOT EXISTS idx_samples_session ON EMGSamples(session_id, timestamp);
"""

SESSION_COLUMNS = "id, date, start_time, duration, movement_count, avg_emg, max_emg, assist_level"
SampleRow = Tuple[float, float, float, str]  # (timestamp, emg_value, activity, motor_state)


class Database:
    def __init__(self, path: Path | str):
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self.path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA foreign_keys = ON")
        if self.path != ":memory:":
            self._conn.execute("PRAGMA journal_mode = WAL")
        self._conn.executescript(SCHEMA)
        self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    # --- 쓰기 ------------------------------------------------------------
    def create_session(self, start: datetime, assist_level: int) -> int:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO TrainingSessions (date, start_time, assist_level) VALUES (?, ?, ?)",
                (start.date().isoformat(), start.isoformat(timespec="seconds"), int(assist_level)),
            )
            self._conn.commit()
            return int(cur.lastrowid)

    def add_samples(self, session_id: int, rows: Iterable[SampleRow]) -> None:
        data = [(session_id, ts, emg, act, state) for (ts, emg, act, state) in rows]
        if not data:
            return
        with self._lock:
            self._conn.executemany(
                "INSERT INTO EMGSamples (session_id, timestamp, emg_value, activity, motor_state) "
                "VALUES (?, ?, ?, ?, ?)",
                data,
            )
            self._conn.commit()

    def finish_session(
        self,
        session_id: int,
        duration_s: int,
        movement_count: int,
        avg_emg: float,
        max_emg: float,
        assist_level: int,
    ) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE TrainingSessions SET duration=?, movement_count=?, avg_emg=?, max_emg=?, "
                "assist_level=? WHERE id=?",
                (
                    int(duration_s),
                    int(movement_count),
                    round(float(avg_emg), 2),
                    round(float(max_emg), 2),
                    int(assist_level),
                    session_id,
                ),
            )
            self._conn.commit()

    def discard_session(self, session_id: int) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM TrainingSessions WHERE id=?", (session_id,))
            self._conn.commit()

    def recover_unfinished(self) -> int:
        """비정상 종료로 duration=0인 채 남은 훈련을 정리한다. (처리한 개수를 돌려줌)"""
        fixed = 0
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, start_time FROM TrainingSessions WHERE duration = 0"
            ).fetchall()
            for row in rows:
                stat = self._conn.execute(
                    "SELECT COUNT(*) AS n, MIN(timestamp) AS t0, MAX(timestamp) AS t1, "
                    "AVG(activity) AS avg_a, MAX(activity) AS max_a FROM EMGSamples WHERE session_id=?",
                    (row["id"],),
                ).fetchone()
                if not stat["n"] or (stat["t1"] - stat["t0"]) < 2:
                    self._conn.execute("DELETE FROM TrainingSessions WHERE id=?", (row["id"],))
                else:
                    self._conn.execute(
                        "UPDATE TrainingSessions SET duration=?, avg_emg=?, max_emg=? WHERE id=?",
                        (
                            int(round(stat["t1"] - stat["t0"])),
                            round(stat["avg_a"], 2),
                            round(stat["max_a"], 2),
                            row["id"],
                        ),
                    )
                fixed += 1
            self._conn.commit()
        return fixed

    def clear_all(self) -> int:
        """이 DB 파일의 모든 기록을 지운다. (지운 훈련 개수를 돌려줌)"""
        with self._lock:
            n = self._conn.execute("SELECT COUNT(*) FROM TrainingSessions").fetchone()[0]
            self._conn.execute("DELETE FROM EMGSamples")
            self._conn.execute("DELETE FROM TrainingSessions")
            self._conn.commit()
            return int(n)

    # --- 읽기 ------------------------------------------------------------
    def list_sessions(
        self, date_from: Optional[date] = None, date_to: Optional[date] = None, limit: int = 200
    ) -> List[Dict[str, Any]]:
        where, params = ["duration > 0"], []  # 진행 중인 훈련은 목록에서 뺀다
        if date_from:
            where.append("date >= ?")
            params.append(date_from.isoformat())
        if date_to:
            where.append("date <= ?")
            params.append(date_to.isoformat())
        sql = (
            f"SELECT {SESSION_COLUMNS} FROM TrainingSessions WHERE {' AND '.join(where)} "
            "ORDER BY start_time DESC LIMIT ?"
        )
        with self._lock:
            rows = self._conn.execute(sql, (*params, int(limit))).fetchall()
        return [dict(r) for r in rows]

    def get_session(self, session_id: int) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute(
                f"SELECT {SESSION_COLUMNS} FROM TrainingSessions WHERE id=?", (session_id,)
            ).fetchone()
        return dict(row) if row else None

    def get_samples(self, session_id: int, max_points: int = 300) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT timestamp, emg_value, activity, motor_state FROM EMGSamples "
                "WHERE session_id=? ORDER BY timestamp",
                (session_id,),
            ).fetchall()
        samples = [dict(r) for r in rows]
        if max_points > 0 and len(samples) > max_points:
            stride = len(samples) / max_points
            samples = [samples[int(i * stride)] for i in range(max_points)]
        return samples

    def today_movement_count(self, day: date) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT COALESCE(SUM(movement_count), 0) FROM TrainingSessions WHERE date=? AND duration > 0",
                (day.isoformat(),),
            ).fetchone()
        return int(row[0])

    def weekly_summary(self, start: date) -> Dict[str, Any]:
        """start부터 7일(start~start+6)의 하루별 합계와 전체 평균."""
        end = start + timedelta(days=6)
        with self._lock:
            rows = self._conn.execute(
                "SELECT date, COUNT(*) AS sessions, SUM(duration) AS duration, "
                "SUM(movement_count) AS movement_count, "
                "SUM(avg_emg * duration) AS w_emg, MAX(max_emg) AS max_emg, "
                "SUM(assist_level * duration) AS w_assist "
                "FROM TrainingSessions WHERE duration > 0 AND date BETWEEN ? AND ? GROUP BY date",
                (start.isoformat(), end.isoformat()),
            ).fetchall()
        by_date = {r["date"]: r for r in rows}
        days: List[Dict[str, Any]] = []
        tot = dict(sessions=0, duration=0, movement_count=0, w_emg=0.0, w_assist=0.0, max_emg=0.0)
        for i in range(7):
            d = (start + timedelta(days=i)).isoformat()
            r = by_date.get(d)
            if r:
                dur = int(r["duration"] or 0)
                days.append(
                    {
                        "date": d,
                        "sessions": int(r["sessions"]),
                        "duration": dur,
                        "movement_count": int(r["movement_count"] or 0),
                        "avg_emg": round((r["w_emg"] or 0.0) / dur, 1) if dur else 0.0,
                        "max_emg": round(r["max_emg"] or 0.0, 1),
                        "avg_assist_level": round((r["w_assist"] or 0.0) / dur, 1) if dur else 0.0,
                    }
                )
                tot["sessions"] += int(r["sessions"])
                tot["duration"] += dur
                tot["movement_count"] += int(r["movement_count"] or 0)
                tot["w_emg"] += r["w_emg"] or 0.0
                tot["w_assist"] += r["w_assist"] or 0.0
                tot["max_emg"] = max(tot["max_emg"], r["max_emg"] or 0.0)
            else:
                days.append(
                    {
                        "date": d,
                        "sessions": 0,
                        "duration": 0,
                        "movement_count": 0,
                        "avg_emg": 0.0,
                        "max_emg": 0.0,
                        "avg_assist_level": 0.0,
                    }
                )
        dur_total = tot["duration"]
        return {
            "start": start.isoformat(),
            "end": end.isoformat(),
            "days": days,
            "totals": {
                "sessions": tot["sessions"],
                "duration": dur_total,
                "movement_count": tot["movement_count"],
                "avg_emg": round(tot["w_emg"] / dur_total, 1) if dur_total else 0.0,
                "max_emg": round(tot["max_emg"], 1),
                "avg_assist_level": round(tot["w_assist"] / dur_total, 1) if dur_total else 0.0,
            },
        }
