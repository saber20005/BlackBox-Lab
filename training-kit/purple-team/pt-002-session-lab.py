#!/usr/bin/env python3
"""PT-002: offline session containment simulation with invented identities."""
import json

def emit(event, **fields):
    print(json.dumps({"lab":"PT-002","source":"local-control-test","event":event,**fields}, sort_keys=True))

def main():
    # Pure in-memory training model, not a production authentication implementation.
    sessions = {"old-employee": {"owner":"employee","active":True},
                "new-employee": {"owner":"employee","active":True},
                "other-user": {"owner":"other","active":True}}
    def allowed(session_id):
        return sessions.get(session_id,{}).get("active",False)
    emit("baseline",session="old-employee",allowed=allowed("old-employee"))
    for row in sessions.values():
        if row["owner"] == "employee":
            row["active"] = False
    emit("revocation",owner="employee",revoked=sum(not row["active"] for row in sessions.values()))
    for session_id in ("old-employee","new-employee","other-user"):
        emit("access_check",session=session_id,allowed=allowed(session_id))
    if allowed("old-employee") or allowed("new-employee") or not allowed("other-user"):
        raise RuntimeError("Session containment policy failed")
    emit("control_test",outcome="passed")

if __name__ == "__main__":
    main()
