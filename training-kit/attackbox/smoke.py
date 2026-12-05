"""Opt-in local integration test. Only creates and removes its own Compose projects."""
import json
import re
import subprocess
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def docker(*args, timeout=180, check=True):
    result = subprocess.run(["docker", *args], cwd=ROOT, text=True, capture_output=True, timeout=timeout)
    if check and result.returncode:
        detail = result.stderr.strip()[-3000:] if args[0] == "compose" and "up" in args else "(details withheld to avoid leaking training flags)"
        raise RuntimeError(f"Docker command {args[0]} failed with exit {result.returncode}: {detail}")
    return result

def main():
    projects = ["bbpilot-" + uuid.uuid4().hex[:12] for _ in range(2)]
    def compose(project, *args, **kwargs):
        return docker("compose", "-f", "compose.yaml", "-p", project, *args, **kwargs)
    def client(project, *args, check=True):
        return compose(project, "exec", "-T", "attackbox", "python", "/lab/labctl.py", *args, check=check)
    try:
        flags = []
        for project in projects:
            compose(project, "up", "-d", "--build", "--wait", timeout=240)
            for service in ("target", "attackbox"):
                cid = compose(project, "ps", "-q", service).stdout.strip()
                info = json.loads(docker("inspect", cid).stdout)[0]
                host = info["HostConfig"]
                assert not host["Privileged"]
                assert host["ReadonlyRootfs"]
                assert "ALL" in host["CapDrop"]
                assert any(x.startswith("no-new-privileges") for x in host["SecurityOpt"])
                assert host["Memory"] <= 128 * 1024 * 1024 and host["Memory"] > 0
                assert 0 < host["PidsLimit"] <= 64
                assert 0 < host["NanoCpus"] <= 500_000_000
                assert not host["PortBindings"] and not host["Binds"]
                assert not info["Mounts"] or all(m["Type"] == "tmpfs" for m in info["Mounts"])
                assert info["Config"]["User"] == "10001:10001"
                networks = info["NetworkSettings"]["Networks"]
                assert len(networks) == 1
                net = json.loads(docker("network", "inspect", next(iter(networks))).stdout)[0]
                assert net["Internal"] is True
            assert compose(project, "exec", "-T", "attackbox", "id", "-u").stdout.strip() == "10001"
            assert json.loads(client(project, "status").stdout)["status"] == "ready"
            flag = json.loads(client(project, "evidence").stdout)["flag"]
            assert re.fullmatch(r"BB\{[0-9a-f]{32}\}", flag)
            # Exercise real shell commands in the restricted, local Linux workspace.
            def lab(*args, check=True):
                return compose(project, "exec", "-T", "attackbox", "python", "/lab/linux_lab.py", *args, check=check)
            assert lab("init").returncode == 0
            assert lab("init", check=False).returncode != 0
            initial = json.loads(lab("check", check=False).stdout)
            assert initial["completed"] == 0 and initial["total"] == 3
            # All commands and paths are fixed test fixtures, not learner input.
            compose(project, "exec", "-T", "attackbox", "sh", "-c",
                    "cd /tmp/bb-linux-lab && chmod 600 private.txt && grep 'result=failed' auth.log > failed.log && sha256sum evidence.txt > evidence.sha256")
            result = json.loads(lab("check").stdout)
            assert result["completed"] == 3
            compose(project, "exec", "-T", "attackbox", "chmod", "644", "/tmp/bb-linux-lab/private.txt")
            assert json.loads(lab("check", check=False).stdout)["completed"] == 2
            compose(project, "exec", "-T", "attackbox", "sh", "-c",
                    "cd /tmp/bb-linux-lab && chmod 600 private.txt && rm failed.log && ln -s auth.log failed.log")
            assert json.loads(lab("check", check=False).stdout)["missions"]["BB-LINUX-003 log triage"] is False
            compose(project, "exec", "-T", "attackbox", "sh", "-c",
                    "cd /tmp/bb-linux-lab && rm failed.log && mkfifo failed.log")
            assert json.loads(lab("check", check=False).stdout)["missions"]["BB-LINUX-003 log triage"] is False
            compose(project, "exec", "-T", "attackbox", "sh", "-c",
                    "cd /tmp/bb-linux-lab && rm failed.log && grep 'result=failed' auth.log > failed.log && chmod 644 evidence.txt && printf 'tampered\\n' >> evidence.txt && sha256sum evidence.txt > evidence.sha256")
            assert json.loads(lab("check", check=False).stdout)["missions"]["BB-LINUX-004 integrity"] is False
            flags.append(flag)
            assert json.loads(client(project, "verify", flag).stdout)["verified"] is True
            invalid = client(project, "verify", "invalid", check=False)
            assert invalid.returncode != 0 and json.loads(invalid.stdout)["verified"] is False
        assert flags[0] != flags[1]
        wrong = client(projects[1], "verify", flags[0], check=False)
        assert wrong.returncode != 0 and json.loads(wrong.stdout)["verified"] is False
        print("PASS: local Linux, private target network, restricted containers, distinct flags and cross-session rejection.")
    finally:
        for project in projects:
            result = compose(project, "down", "--volumes", "--remove-orphans", check=False, timeout=60)
            if result.returncode:
                print("WARNING: manual cleanup required for", project)

if __name__ == "__main__":
    main()
