// node tests/check-site.js
const fs = require("node:fs"), assert = require("node:assert/strict"), vm = require("node:vm");
const read = f => fs.readFileSync(__dirname + "/../" + f, "utf8");
const links = new Set();
for (const p of ["index.html","units/index.html","kokugo/index.html"]) {
  const html = read(p);
  for (const [,href] of html.matchAll(/<a [^>]*href="([^"]+)"/g))
    links.add(new URL(href.replaceAll("&amp;","&"),"https://edu-drill.com/"+p).href);
}
const urls = [...read("sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1].replaceAll("&amp;","&"));
assert.equal(urls.length, new Set(urls).size);
const ids = [...read("sansu/index.html").matchAll(/id: "([^"]+)", grade: "/g)].map(m=>m[1]);
for (const id of ids) assert.ok(urls.includes("https://edu-drill.com/sansu/?unit="+id+"&step=step1"), id);
for (const url of urls) {
  assert.ok(links.has(url), "Missing static link " + url);
  const p = new URL(url).pathname;
  const html = read(p.slice(1) + (p.endsWith("/") ? "index.html" : ""));
  assert.ok(html.includes('rel="canonical"') || html.includes('unitCanonical.rel = "canonical"'));
  assert.doesNotMatch(html,/noindex/i);
}
for (let g=1; g<=3; g++) {
  const units = vm.runInNewContext(read("kokugo/kanji"+g+"-diff-data.js")+";KANJI_DIFF_UNITS_G"+g);
  for (const u of units) for (const item of u.items) {
    assert.equal(item.pair.filter(x=>x===item.ans).length,1);
    assert.ok(item.full.includes(item.ans),item.full);
    if (item.ans==="林") assert.equal(item.yomi,"はやし");
    if (item.ans==="央") assert.equal(item.yomi,"おう");
  }
}
const script = read("shared/practice.js").split("function renderPractice()")[0];
for (const topic of ["story","budget","particle"]) for(let seed=1;seed<=6;seed++) {
  const ctx={document:{body:{dataset:{topic}},getElementById:()=>({})},URLSearchParams,location:{search:"?seed="+seed}};
  const rows = vm.runInNewContext(script+';state.answers=true; [0,1,2,3,4].map(exercise)',ctx);
  assert.equal(new Set(rows.map(x=>x[0])).size,5);
  const example = rows[0][0];
  if (topic==="particle") for(const ch of ["は","を","へ"]) assert.ok(example.includes(">"+ch+"<"));
  if (topic==="story") assert.ok(example.includes("＋") && example.includes("－"));
  if (topic==="budget") assert.ok(example.includes("－") && !example.includes("＋"));
  for(const [row, explanation] of rows.slice(1)){
    const cells = [...row.matchAll(/<span class="write">([^<]+)<\/span>/g)].map(m=>m[1]);
    if(topic==="particle"){
      const expected = /のむ|かく|はく|たべる/.test(row)?"を":/いく|かえる|むかう/.test(row)?"へ":"は";
      assert.deepEqual(cells,[expected]);
    }else{
      const [a,b] = row.split("<div")[0].match(/\d+/g).map(Number);
      const add = row.includes("もらった");
      assert.deepEqual(cells,[String(a),add?"＋":"－",String(b),String(add?a+b:a-b)]);
    }
    assert.ok(explanation);
  }
}
console.log("OK",urls.length,"URLs,",ids.length,"math units, 3 × 6 practice sets");
