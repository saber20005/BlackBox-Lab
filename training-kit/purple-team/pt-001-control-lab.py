#!/usr/bin/env python3
"""PT-001: offline SQLite security control lab. No network, files, or real data."""
import json
import sqlite3

def emit(event, **fields):
    print(json.dumps({"lab":"PT-001","source":"local-control-test","event":event,**fields}, sort_keys=True))

def main():
    with sqlite3.connect(":memory:") as db:
        db.executescript("CREATE TABLE products(name TEXT); CREATE TABLE customers(marker TEXT);")
        db.executemany("INSERT INTO products VALUES (?)",[("Notebook",),("Analyst's handbook",)])
        db.execute("INSERT INTO customers VALUES (?)",("synthetic-only",))
        # Finish fixture setup before enforcing the read-only authorizer.
        db.commit()
        # Simulate least privilege for the catalog's read-only database role.
        def authorize(action, table, _column, _database, _trigger):
            if action == sqlite3.SQLITE_SELECT or (action == sqlite3.SQLITE_READ and table == "products"):
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY
        db.set_authorizer(authorize)
        for request_id, term, expected in [("local-001","Notebook",1),("local-002","Analyst's handbook",1),("local-003","Missing product",0)]:
            rows=db.execute("SELECT name FROM products WHERE name = ?",(term,)).fetchall()
            emit("search",request_id=request_id,parameterized=True,table="products",rows=len(rows))
            if len(rows)!=expected:
                raise RuntimeError("Unexpected product result")
        try:
            db.execute("SELECT marker FROM customers").fetchall()
        except sqlite3.DatabaseError:
            emit("access_control",request_id="local-004",table="customers",outcome="denied")
        else:
            raise RuntimeError("Customer read should be denied")
        emit("control_test",outcome="passed")

if __name__ == "__main__":
    main()
