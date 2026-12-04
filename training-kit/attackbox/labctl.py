"""Restricted training helper; destination fixed to this project's target."""
import argparse
import json
import urllib.request
import urllib.error

def request(action, flag=None):
    if action not in ("status", "evidence", "verify"):
        raise ValueError("Unknown action")
    body = None
    if action == "verify":
        if not isinstance(flag, str) or len(flag) > 64:
            raise ValueError("Invalid flag")
        body = json.dumps({"flag": flag}).encode("utf-8")
    req = urllib.request.Request("http://target:8080/" + action, data=body,
                                 headers={"Content-Type": "application/json"})
    # Never use configured HTTP proxies or follow redirects.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        response = opener.open(req, timeout=3)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        raw = response.read(4097)
        if len(raw) > 4096:
            raise ValueError("Response too large")
        return response.code, json.loads(raw)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="BLACKBOX local training target")
    parser.add_argument("action", choices=["status", "evidence", "verify"])
    parser.add_argument("flag", nargs="?")
    args = parser.parse_args()
    if (args.action == "verify") != (args.flag is not None):
        parser.error("verify requires a flag; other actions do not")
    try:
        code, result = request(args.action, args.flag)
        print(json.dumps(result, indent=2))
        raise SystemExit(0 if code == 200 else 1)
    except (OSError, ValueError) as error:
        print("Target unavailable or invalid request:", type(error).__name__)
        raise SystemExit(1)
