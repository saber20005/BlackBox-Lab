#!/usr/bin/env python3
"""CI-only loopback smoke check using the real Nmap CLI and synthetic target."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading

from target_service import TargetHandler, ThreadingHTTPServer
from review_nmap import compare


def scan(nmap, path):
    subprocess.run(
        [nmap, "-n", "-Pn", "-sT", "-p", "8088", "--reason",
         "-oX", str(path), "127.0.0.1"],
        check=True, timeout=30, capture_output=True,
    )


def main():
    nmap = shutil.which("nmap")
    if not nmap:
        raise SystemExit("Nmap is required for this separate real-scan smoke test.")
    with tempfile.TemporaryDirectory() as tmp:
        before, after = Path(tmp) / "before.xml", Path(tmp) / "after.xml"
        # If this port is occupied, fail closed: never scan an unknown service.
        with ThreadingHTTPServer(("127.0.0.1", 8088), TargetHandler) as server:
            server.daemon_threads = True
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                scan(nmap, before)
            finally:
                server.shutdown()
                worker.join(timeout=3)
        # The owned listener is closed. A replacement listener would not
        # satisfy the expected transition; do not scan any other port.
        scan(nmap, after)
        if compare(before, after) != ("open", "closed"):
            raise SystemExit("Real Nmap reports did not establish open -> closed.")
        print("Real loopback Nmap smoke passed: 8088/tcp open -> closed.")


if __name__ == "__main__":
    main()
