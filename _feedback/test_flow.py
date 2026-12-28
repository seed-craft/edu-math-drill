"""Synthetic data and a fake local editor. No account, external calls, AI or push."""
import tempfile
import subprocess
from pathlib import Path
from inbox import Server, database, receive
from draft import prepare


def fixture():
    return dict(version=2,path="/sansu/",unit="clock_after_cross",step="step2",seed=1,
                pages=1,item=1,mode="problems",kind="print",big=False,fold=False,shuffle=False)


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    db = database(root/"db")
    d = fixture()
    assert receive(db,dict(d,seed=0)) == 400
    assert receive(db,dict(d,step="step4")) == 400
    assert receive(db,dict(d,item=51)) == 400
    assert receive(db,dict(d,kind="")) == 400
    assert receive(db,d) == receive(db,d) == 201
    assert db.execute("SELECT hits,category FROM reports").fetchall() == [(2,"印刷")]
    with Server(("127.0.0.1",0),db) as server:
        assert sum(server.allow("test") for _ in range(11)) == 10
    assert not prepare(db, root)
    repo = root/"source"
    repo.mkdir()
    for name in ["shared","sansu","kokugo","seikatsu","tests"]:
        (repo/name).mkdir()
        (repo/name/"fixture").write_text("fixture\n")
    subprocess.run(["git","init","-q"],cwd=repo,check=True)
    subprocess.run(["git","add","."],cwd=repo,check=True)
    subprocess.run(["git","-c","user.name=Fixture","-c","user.email=test@example.invalid",
                    "commit","-qm","fixture"],cwd=repo,check=True)
    calls = []
    def simulate(command, **kwargs):
        if command[0] == "git":
            return subprocess.run(command,**kwargs)
        calls.append(command[0])
        if command[0] == "codex":
            assert "clock_after_cross" in command[-1]
            for f in ["shared/fixture","tests/fixture"]:
                (kwargs["cwd"]/f).write_text("updated fixture\n")
        return subprocess.CompletedProcess(command,0)

    db.execute("UPDATE reports SET state='approved' WHERE id=1")
    db.commit()
    assert prepare(db,root,repo,simulate)
    assert not prepare(db,root,repo,simulate)
    assert (root/"worksheet-1.md").is_file()
    assert calls[0]=="codex" and calls.count("node")==3 and len(calls)==5
    assert (repo/"shared/fixture").read_text()=="fixture\n"
    print("OK: validation, rate, dedup, approval, isolated Git branch and local draft (mock editor/test runners)")
