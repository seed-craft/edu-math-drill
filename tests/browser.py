"""Run after installing Playwright with Chromium. Serves only local files, including all test submissions."""
import itertools
from http.client import HTTPConnection
import os
import sys
import tempfile
import threading
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/"_feedback"))
from inbox import Server, database
from draft import prepare

base = 'https://edu-drill.com/'
errors = []
test_receiver = False


def route(r):
    u = urlsplit(r.request.url)
    if u.hostname != 'edu-drill.com':
        return r.abort()
    if u.path == '/feedback':
        client = HTTPConnection("127.0.0.1", server.server_port)
        client.request("POST", "/feedback", r.request.post_data_buffer,
                       {"Origin":base[:-1],"Content-Type":"application/json"})
        response = client.getresponse()
        return r.fulfill(status=response.status,body=response.read(),content_type="application/json")
    f = ROOT/u.path.lstrip('/')
    if f.is_dir():
        f = f/'index.html'
    if f.name == 'report.js' and test_receiver:
        return r.fulfill(content_type="application/javascript",
                         body=f.read_text().replace('const endpoint = "";','const endpoint = "/feedback";'))
    return r.fulfill(path=str(f)) if f.is_file() else r.fulfill(status=404)


def visit(path):
    page.goto(base+path)
    settle()


def settle():
    page.evaluate("()=>document.fonts.ready")
    page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
    assert not errors, errors
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), page.url


def one_page():
    assert page.pdf(format="A4",prefer_css_page_size=True).count(b'/Type /Page\n') == 1, page.url


def receiver(db):
    with Server(("127.0.0.1",0),database(db)) as http:
        global server
        server = http
        ready.set()
        http.serve_forever()


with tempfile.TemporaryDirectory() as folder, sync_playwright() as p:
    db = Path(folder)/"private.sqlite"
    ready = threading.Event()
    thread = threading.Thread(target=receiver,args=(db,),daemon=True)
    thread.start()
    assert ready.wait(10)
    browser = p.chromium.launch(executable_path=os.getenv("CHROME"))
    page = browser.new_page(viewport={"width":360,"height":800})
    page.route("**/*",route)
    page.on("pageerror",lambda err:errors.append(str(err)))
    page.set_default_timeout(4500)
    for path in ("sansu/","seikatsu/","seikatsu/?u=cal-2&s=step1"):
        visit(path)
        assert page.locator("link[rel=canonical]").get_attribute("href")==base+path
    visit("")
    page.click('a[href="units/"]')
    page.fill("#term","小１ 足し算")
    assert page.locator('li:visible a[href*="g1_add_10"]').count() == 1
    page.emulate_media(media="print")
    assert page.locator("li:visible").count() > 0
    page.emulate_media(media="null")
    page.fill("#term","2年 時計")
    page.select_option("#step","step2")
    page.locator('li:visible a[href*="clock_after_cross"]').click()
    settle()
    assert page.evaluate("state.level==='step2' && state.unit==='clock_after_cross'")
    assert page.locator("link[rel=canonical]").get_attribute("href")==base+"sansu/?unit=clock_after_cross&step=step1"
    one_page()
    # Build every lesson without replacing the currently displayed worksheet.
    failures = page.evaluate("""() => {
      const previous = {...state};
      const errors = [];
      for (const unit of CATALOG.flatMap(group => group.items)) {
        for (let seed = 1; seed <= 5; seed++) {
          state.unit = unit.id;
          state.baseSeed = seed;
          const seen = new Set();
          for (const step of ["step1", "step2", "step3"]) {
            const fail = reason => errors.push([unit.id, seed, step, reason]);
            state.showAnswers = false;
            const html = buildSingleSheetHTML(unit.id, step, 0, 1);
            if (seen.has(html)) fail("same step");
            seen.add(html);
            const container = document.createElement("div");
            container.innerHTML = html;
            const items = [...container.querySelectorAll(".problem-item")].filter(el => !el.querySelector(".rei-badge"));
            if (!items.length) fail("empty");
            if (items.some(el => el.querySelector(".trace")) !== (step === "step1")) fail("trace");
            if (step === "step1" && !items.some(el =>
                el.querySelector(".box:empty, td:empty, .blank, input, .cell:empty"))) fail("no blank");
            if (step === "step3" && items.some(el => el.textContent.includes("↓"))) fail("arrow");
            if (new Set(items.map(itemKey)).size !== items.length) fail("duplicate");
            state.showAnswers = true;
            const answer = buildSingleSheetHTML(unit.id, step, 0, 1);
            if (/NaN|undefined/.test(answer) || !answer.includes("ans-red")) fail("answers");
          }
        }
      }
      Object.assign(state, previous);
      return errors;
    }""")
    assert not failures, failures
    page.click('button[onclick="shuffle()"]')
    page.select_option("#answerMode","both")
    page.reload()
    settle()
    assert page.evaluate("state.baseSeed===20 && state.answerMode==='both'")
    assert page.locator(".sheet").count()==2
    visit("?unit=clock_after_cross&step=step3")
    assert page.evaluate("state.unit==='clock_after_cross' && state.level==='step3'")
    for name in ("kaki","yomi","diff","bun","okurigana","puzzle","life"):
        visit("")
        page.click(".seikatsu" if name=="life" else ".kokugo")
        if name!="life":
            page.click('a[href="kanji-'+name+'.html"]')
        settle()
        page.evaluate("""()=>{
            document.querySelectorAll('.unit-btn')[1].click();
            setStep('step2');
            if(typeof shuffleItems==='function')shuffleItems();
            if(typeof shuffleChoices==='function')shuffleChoices();
            if(typeof toggleFold==='function')toggleFold();
        }""")
        settle()
        selected = page.evaluate("state")
        page.click(".big-toggle")
        page.wait_for_url("**big=*")
        settle()
        assert selected == page.evaluate("state"), (name,selected,page.evaluate("state"))
        assert page.locator(".unit-btn.active").count()==1
        one_page()
    for subject in ("sansu/story","kokugo/particle","seikatsu/budget"):
        for big,step in itertools.product(range(2),range(1,4)):
            visit(f"{subject}.html?step=step{step}&big={big}")
            assert page.locator("section").count()==5-big
            assert not page.locator("dialog").count()
            assert not page.get_by_text("誤り・要望を送る").count()
            if subject=="kokugo/particle" and step==3:
                assert not page.locator("section:not(:first-child) small").count()
            if subject=="seikatsu/budget":
                assert "＋" not in page.locator("article").inner_text()
                assert "ひこう" in page.locator("#instruction").inner_text()
            page.emulate_media(media="print")
            assert page.locator(".paper-name").is_visible()
            page.emulate_media(media="null")
            one_page()
            page.click("#answer")
            assert page.locator("section:nth-child(2) .write").last.evaluate(
                "x => getComputedStyle(x).borderStyle") == "double"
            one_page()
            page.reload()
            assert not page.evaluate("state.answers")
    test_receiver = True
    visit("seikatsu/budget.html")
    for _ in range(2):
        page.get_by_role("button",name="誤り・要望を送る",exact=True).click()
        page.select_option("[name=kind]","print")
        page.click("dialog [type=submit]")
        page.get_by_text("受け付けました。ありがとうございます。").wait_for()
        page.click("dialog [type=button]")
    conn=database(db)
    assert conn.execute("SELECT category,hits,state FROM reports").fetchall()==[("印刷",2,"pending")]
    assert not prepare(conn,folder)
    server.shutdown()
    thread.join()
    browser.close()
    print("OK: navigation, settings, A4, private test submissions and approval gate")
