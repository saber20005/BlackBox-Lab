"""Local self-assessment on synthetic files only; never an account award."""
import argparse
import hashlib
import json
import os
import stat

ROOT = "/tmp/bb-linux-lab"
SAMPLE = b"BLACKBOX synthetic evidence\nasset=WS-17\nstatus=contained\n"
LOG = (
    b"09:01 sshd user=trainee result=accepted src=192.0.2.10\n"
    b"09:02 sshd user=demo result=failed src=198.51.100.21\n"
    b"09:03 backup user=service result=completed src=192.0.2.10\n"
    b"09:04 sshd user=demo result=failed src=198.51.100.21\n"
    b"09:05 sshd user=trainee result=accepted src=192.0.2.10\n"
    b"09:06 sshd user=guest result=failed src=203.0.113.42\n"
)
EXPECTED = b"\n".join(line for line in LOG.splitlines() if b"sshd" in line and b"result=failed" in line) + b"\n"
DIGEST = hashlib.sha256(SAMPLE).hexdigest()

def directory():
    fd = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        s = os.fstat(fd)
        if s.st_uid != os.getuid() or stat.S_IMODE(s.st_mode) != 0o700:
            raise ValueError("workspace must belong to learner and have mode 0700")
        return fd
    except Exception:
        os.close(fd)
        raise

def create(fd, name, data, mode):
    with os.fdopen(os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode, dir_fd=fd), "wb") as stream:
        os.fchmod(stream.fileno(), mode)
        stream.write(data)

def read(fd, name):
    # O_NONBLOCK prevents a learner-created FIFO from blocking verification.
    with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd), "rb") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
            raise ValueError("expected a learner-owned regular file")
        data = stream.read(65537)
        if len(data) > 65536:
            raise ValueError("file too large")
        return data, stat.S_IMODE(info.st_mode)

def init():
    # Exclusive creation: never overwrite evidence or reset user files.
    os.mkdir(ROOT, 0o700)
    fd = directory()
    try:
        create(fd, "private.txt", b"training-only placeholder; not a real secret\n", 0o644)
        create(fd, "auth.log", LOG, 0o444)
        create(fd, "evidence.txt", SAMPLE, 0o444)
    finally:
        os.close(fd)

def check():
    fd = directory()
    try:
        def test(fn):
            try:
                return bool(fn())
            except (OSError, ValueError):
                return False
        results = {
            "BB-LINUX-002 permissions": test(lambda: read(fd, "private.txt")[1] == 0o600),
            "BB-LINUX-003 log triage": test(lambda: read(fd, "auth.log")[0] == LOG and read(fd, "failed.log")[0] == EXPECTED),
            "BB-LINUX-004 integrity": test(lambda: hashlib.sha256(read(fd, "evidence.txt")[0]).hexdigest() == DIGEST and read(fd, "evidence.sha256")[0].decode("ascii").strip() == DIGEST + "  evidence.txt"),
        }
        return {"scope": "local practice only; untrusted for XP or certificates", "missions": results, "completed": sum(results.values()), "total": len(results)}
    finally:
        os.close(fd)

def main():
    parser = argparse.ArgumentParser(description="BLACKBOX local Linux practical labs")
    parser.add_argument("action", choices=["init", "check"])
    args = parser.parse_args()
    try:
        if args.action == "init":
            init()
            print("Workspace ready:", ROOT)
            print("002: restrict private.txt to owner read/write (0600).")
            print("003: save only failed sshd login lines, in source order, to failed.log.")
            print("004: create evidence.sha256 using sha256sum for evidence.txt; preserve the original.")
        else:
            result = check()
            print(json.dumps(result, indent=2))
            return 0 if result["completed"] == result["total"] else 1
    except (OSError, ValueError) as error:
        print("Lab unavailable or already initialized:", type(error).__name__)
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
