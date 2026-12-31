#!/usr/bin/env python3
"""Review two learner-generated XML reports for the loopback Nmap exercise.

No network access, subprocesses, writes, grade or proof of scan execution.
"""
import argparse
from pathlib import Path
import re
import stat
import sys
import xml.etree.ElementTree as ET

TARGET = "127.0.0.1"
PORT = "8088"
MAX_BYTES = 64 * 1024
STATES = {"open", "closed", "filtered", "unfiltered", "open|filtered", "closed|filtered"}


def one(parent, path):
    items = parent.findall(path)
    if len(items) != 1:
        raise ValueError("Expected exactly one " + path)
    return items[0]


def timestamp(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,12}", value):
        raise ValueError("Missing or invalid scan timestamp")
    return int(value)


def read_report(path):
    path = Path(path)
    if not stat.S_ISREG(path.stat().st_mode):
        raise ValueError("Expected a regular XML file")
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError("XML report must be 1 to 65536 bytes")
    # Normal Nmap documents contain a simple doctype. Reject custom DTDs,
    # entities and non-UTF-8 input; never follow stylesheets or external URLs.
    xml = raw.decode("utf-8-sig")
    if "\x00" in xml or re.search(r"<!\s*ENTITY\b", xml, re.I):
        raise ValueError("External/custom XML declarations are not accepted")
    if re.search(r"<!\s*DOCTYPE\b", xml.replace("<!DOCTYPE nmaprun>", ""), re.I):
        raise ValueError("Only the standard Nmap DOCTYPE is accepted")
    root = ET.fromstring(xml)
    if root.tag != "nmaprun" or root.get("scanner") != "nmap":
        raise ValueError("Expected Nmap XML, not text or another scanner format")
    scan = one(root, "scaninfo")
    if (scan.get("type"), scan.get("protocol"), scan.get("numservices"), scan.get("services")) != (
        "connect", "tcp", "1", PORT
    ):
        raise ValueError("Use only the exercise's one-port TCP connect scan")
    host = one(root, "host")
    address = one(host, "address[@addrtype='ipv4']")
    if address.get("addr") != TARGET or len(host.findall("address")) != 1:
        raise ValueError("Only the exercise's IPv4 loopback target is accepted")
    if one(host, "status").get("state") != "up":
        raise ValueError("Target status is not up; rerun the documented command")
    stats = one(root, "runstats")
    finished = one(stats, "finished")
    hosts = one(stats, "hosts")
    if finished.get("exit") != "success" or hosts.get("total") != "1" or hosts.get("up") != "1":
        raise ValueError("Incomplete scan or unexpected host count")
    start, end = timestamp(root.get("start")), timestamp(finished.get("time"))
    if start > end:
        raise ValueError("Scan timestamps are out of order")
    ports = one(host, "ports")
    explicit, grouped = ports.findall("port"), ports.findall("extraports")
    if len(explicit) == 1 and not grouped:
        port = explicit[0]
        if port.get("protocol") != "tcp" or port.get("portid") != PORT:
            raise ValueError("Unexpected port")
        state = one(port, "state").get("state")
    elif not explicit and len(grouped) == 1 and grouped[0].get("count") == "1":
        # Nmap may aggregate the sole uninteresting port. scaninfo has
        # already established the exact port, protocol and singleton scope.
        state = grouped[0].get("state")
    else:
        raise ValueError("Missing, extra or ambiguous port results")
    if state not in STATES:
        raise ValueError("Unrecognized port state")
    return start, end, state


def compare(before_path, after_path):
    before = read_report(before_path)
    after = read_report(after_path)
    if after[0] < before[1]:
        raise ValueError("After-scan starts before the first scan finished")
    return before[2], after[2]


def main(argv=None):
    parser = argparse.ArgumentParser(description="Local loopback Nmap exercise report review")
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    args = parser.parse_args(argv)
    try:
        before, after = compare(args.before, args.after)
    except (OSError, UnicodeError, ValueError, ET.ParseError):
        print("Invalid report or scope. Check XML, one TCP port 8088, loopback, and scan order.", file=sys.stderr)
        return 2
    print(f"127.0.0.1:8088/tcp | before: {before} | after: {after}")
    print("Local file comparison only; not proof of execution or a verified grade.")
    if (before, after) == ("open", "closed"):
        print("Expected transition observed in the supplied reports. Explain why and its limits.")
        return 0
    print("Expected open -> closed transition not established. Investigate before drawing conclusions.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
