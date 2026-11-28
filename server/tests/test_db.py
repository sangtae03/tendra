from datetime import date, datetime

import pytest

from emg_server.db import Database


@pytest.fixture
def db():
    d = Database(":memory:")
    yield d
    d.close()


def add(db, day, duration, moves, avg, mx, assist, hour=9):
    sid = db.create_session(datetime(day.year, day.month, day.day, hour, 0, 0), assist)
    db.finish_session(sid, duration, moves, avg, mx, assist)
    return sid


def test_schema_has_the_two_spec_tables(db):
    names = {r[0] for r in db._conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"TrainingSessions", "EMGSamples"} <= names
    cols = [r[1] for r in db._conn.execute("PRAGMA table_info(TrainingSessions)")]
    assert cols == ["id", "date", "start_time", "duration", "movement_count", "avg_emg", "max_emg", "assist_level"]
    cols = [r[1] for r in db._conn.execute("PRAGMA table_info(EMGSamples)")]
    assert cols == ["id", "session_id", "timestamp", "emg_value", "activity", "motor_state"]


def test_create_finish_and_get(db):
    sid = db.create_session(datetime(2026, 11, 24, 10, 30, 5), 60)
    row = db.get_session(sid)
    assert row["date"] == "2026-11-24"
    assert row["start_time"] == "2026-11-24T10:30:05"
    assert row["duration"] == 0
    db.finish_session(sid, 125, 12, 41.234, 88.8, 70)
    row = db.get_session(sid)
    assert (row["duration"], row["movement_count"], row["avg_emg"], row["max_emg"], row["assist_level"]) == (
        125, 12, 41.23, 88.8, 70)


def test_unfinished_sessions_are_hidden_from_list(db):
    db.create_session(datetime(2026, 11, 24, 10, 0, 0), 50)
    assert db.list_sessions() == []


def test_list_filters_by_date_and_orders_newest_first(db):
    add(db, date(2026, 11, 20), 60, 5, 30, 70, 50)
    add(db, date(2026, 11, 22), 60, 6, 30, 70, 50, hour=8)
    add(db, date(2026, 11, 22), 60, 7, 30, 70, 50, hour=15)
    got = db.list_sessions(date(2026, 11, 21), date(2026, 11, 23))
    assert [s["movement_count"] for s in got] == [7, 6]


def test_samples_downsample(db):
    sid = db.create_session(datetime(2026, 11, 24, 10, 0, 0), 50)
    db.add_samples(sid, [(float(i), 100.0 + i, float(i % 100), "standby") for i in range(1000)])
    assert len(db.get_samples(sid, max_points=0)) == 1000
    assert len(db.get_samples(sid, max_points=100)) == 100
    assert db.get_samples(sid, max_points=100)[0]["timestamp"] == 0.0


def test_weekly_summary_fills_seven_days_and_weights_by_duration(db):
    add(db, date(2026, 11, 18), 100, 10, 40.0, 80.0, 50)
    add(db, date(2026, 11, 18), 300, 20, 60.0, 95.0, 70, hour=15)
    add(db, date(2026, 11, 20), 60, 4, 10.0, 30.0, 30)
    add(db, date(2026, 11, 30), 60, 99, 99.0, 99.0, 99)  # 범위 밖
    week = db.weekly_summary(date(2026, 11, 18))
    assert week["start"] == "2026-11-18" and week["end"] == "2026-11-24"
    assert [d["date"] for d in week["days"]][0] == "2026-11-18"
    assert len(week["days"]) == 7
    d18 = week["days"][0]
    assert d18["sessions"] == 2 and d18["movement_count"] == 30 and d18["duration"] == 400
    assert d18["avg_emg"] == 55.0  # (40×100 + 60×300) / 400
    assert d18["avg_assist_level"] == 65.0  # (50×100 + 70×300) / 400
    assert d18["max_emg"] == 95.0
    assert week["days"][1]["movement_count"] == 0
    t = week["totals"]
    assert t["movement_count"] == 34 and t["sessions"] == 3 and t["duration"] == 460
    assert t["max_emg"] == 95.0


def test_weekly_summary_empty(db):
    week = db.weekly_summary(date(2026, 11, 18))
    assert week["totals"]["movement_count"] == 0
    assert week["totals"]["avg_emg"] == 0.0


def test_today_movement_count(db):
    add(db, date(2026, 11, 24), 60, 5, 30, 70, 50)
    add(db, date(2026, 11, 24), 60, 7, 30, 70, 50, hour=14)
    add(db, date(2026, 11, 23), 60, 100, 30, 70, 50)
    assert db.today_movement_count(date(2026, 11, 24)) == 12


def test_discard_session_removes_its_samples(db):
    sid = db.create_session(datetime(2026, 11, 24, 10, 0, 0), 50)
    db.add_samples(sid, [(1.0, 1.0, 1.0, "standby")])
    db.discard_session(sid)
    assert db.get_session(sid) is None
    assert db._conn.execute("SELECT COUNT(*) FROM EMGSamples").fetchone()[0] == 0


def test_clear_all(db):
    sid = add(db, date(2026, 11, 24), 60, 5, 30, 70, 50)
    db.add_samples(sid, [(1.0, 1.0, 1.0, "standby")])
    assert db.clear_all() == 1
    assert db.list_sessions() == []
    assert db._conn.execute("SELECT COUNT(*) FROM EMGSamples").fetchone()[0] == 0


def test_recover_unfinished_fixes_or_deletes(db):
    kept = db.create_session(datetime(2026, 11, 24, 10, 0, 0), 50)
    db.add_samples(kept, [(100.0 + i, 5.0, 40.0, "assisting") for i in range(20)])
    dropped = db.create_session(datetime(2026, 11, 24, 11, 0, 0), 50)
    assert db.recover_unfinished() == 2
    row = db.get_session(kept)
    assert row["duration"] == 19 and row["avg_emg"] == 40.0
    assert db.get_session(dropped) is None


def test_two_files_stay_separate(tmp_path):
    real, demo = Database(tmp_path / "emg_real.db"), Database(tmp_path / "emg_demo.db")
    add(real, date(2026, 11, 24), 60, 5, 30, 70, 50)
    assert demo.list_sessions() == []
    assert len(real.list_sessions()) == 1
    real.close()
    demo.close()
