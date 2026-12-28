"""Run by an operator from a reviewed, clean Git checkout. Never pushes or merges."""
import json
from pathlib import Path
import subprocess
import sys
from inbox import ROOT, database, valid

TASK = {"answer":"問題と正答の整合性", "ruby":"ふりがな", "print":"A4印刷",
        "screen":"モバイル表示と共有", "space":"記入欄の広さ", "hint":"段階的なヒント", "more":"問題の種類"}


def prepare(db, work, repo=ROOT, runner=subprocess.run):
    work = Path(work).resolve()
    if work.is_relative_to(repo) or not work.is_dir():
        raise ValueError("Choose an existing private working directory outside the repository")
    with db:
        row = db.execute("""UPDATE reports SET state='running' WHERE id=(
            SELECT id FROM reports WHERE state='approved' ORDER BY id LIMIT 1)
            AND state='approved' RETURNING id,payload""").fetchone()
    if row is None:
        return False
    number, payload = row
    try:
        d = json.loads(payload)
        if not valid(d):
            raise ValueError("Invalid approved record")
        # Only known IDs and typed settings. No external text, URL, contact or attachment.
        subject = TASK[d["kind"]]
        target = d["path"] + ("index.html" if d["path"].endswith("/") else "")
        settings = {k:d[k] for k in ("unit","step","seed","big","fold","shuffle","pages","mode","item")}
        prompt = (f"承認済みの調査対象は {target[1:]} の{subject}。再現設定 {settings}。"
                  "0は全体、-1は例。QA_RULES.mdに従い、再現できた問題だけを修正して回帰テストを追加。"
                  "不明な場合は変更しない。外部接続、投稿、コミット、push、公開は禁止。")
        branch = f"review/worksheet-{number}"
        dest = work / f"worksheet-{number}"
        runner(["git","clone","--no-local","--single-branch","--depth=1",str(repo),str(dest)],check=True)
        def run(*cmd, **kwargs):
            return runner(list(cmd),cwd=dest,check=True,timeout=1200,**kwargs)
        run("git","remote","remove","origin")
        run("git","switch","-c",branch)
        run("codex","exec","--sandbox","workspace-write","--ephemeral",prompt)
        run("git","add","-N","--","sansu","kokugo","seikatsu","shared","tests")
        changes = run("git","diff","--name-only",capture_output=True,text=True).stdout.splitlines()
        if not changes or any(not f.startswith(("sansu/","kokugo/","seikatsu/","shared/","tests/")) for f in changes):
            raise RuntimeError("No reproducible fix or unexpected files")
        if not any(f.startswith("tests/") for f in changes):
            raise RuntimeError("Regression test required")
        run("git","diff","--check")
        for name in ("check-kanji-ruby.js","check-g4-div.js","check-site.js"):
            run("node","tests/"+name)
        run(sys.executable,"tests/browser.py")
        draft = work / f"worksheet-{number}.md"
        draft.write_text(f"# {subject}の改善案（未公開）\n\n対象 {target}\n\n" +
                         "\n".join("- "+f for f in changes) +
                         "\n\n自動テスト通過。差分、個人情報、紙面と答えを人が確認してからPRを作成してください。\n")
    except Exception:
        with db:
            db.execute("UPDATE reports SET state='review' WHERE id=?",(number,))
        raise
    with db:
        db.execute("UPDATE reports SET state='draft' WHERE id=?",(number,))
    return True


if __name__ == "__main__":
    prepare(database(sys.argv[1]),sys.argv[2])

