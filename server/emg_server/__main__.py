"""서버 실행: ``python -m emg_server --mode simulate``"""

from __future__ import annotations

import argparse
import logging

import uvicorn

from .api import create_app
from .config import Settings


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description="Tendra 서버")
    p.add_argument("--mode", choices=["real", "simulate"], help="real=실제 센서·모터, simulate=가상 신호")
    p.add_argument("--host", help="기본 0.0.0.0")
    p.add_argument("--port", type=int, help="기본 8000")
    p.add_argument("--data-dir", dest="data_dir", help="DB·보정 파일 폴더 (기본 ./data)")
    p.add_argument("--signal-type", dest="signal_type", choices=["raw", "envelope"])
    p.add_argument("--log-level", default="info", choices=["debug", "info", "warning", "error"])
    args = p.parse_args(argv)

    logging.basicConfig(
        level=getattr(logging, args.log_level.upper()),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    settings = Settings.from_env(
        {
            "mode": args.mode,
            "host": args.host,
            "port": args.port,
            "data_dir": args.data_dir,
            "signal_type": args.signal_type,
        }
    )
    logging.getLogger("emg").info(
        "starting mode=%s db=%s port=%d", settings.mode, settings.db_path, settings.port
    )
    uvicorn.run(create_app(settings), host=settings.host, port=settings.port, log_level=args.log_level)


if __name__ == "__main__":
    main()
