// 小4 わり算の筆算（全7単元）の QA_RULES.md §4・§5 準拠 & 数学的整合性テスト
// 使い方: node tests/check-g4-div.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "..", "sansu", "index.html"), "utf8");
const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const mainScript = scriptMatches[scriptMatches.length - 1][1];

// DOM を最小限モックして sansu/index.html の生成関数を読み込む
const noop = () => ({
  addEventListener: () => {},
  querySelectorAll: () => [],
  querySelector: () => null,
  classList: { add: () => {}, remove: () => {}, toggle: () => {} },
  style: {},
  value: "1",
  innerHTML: "",
  textContent: ""
});

const ctx = {
  console,
  Math,
  JSON,
  Set,
  Map,
  Array,
  Object,
  String,
  Number,
  Boolean,
  RegExp,
  parseInt,
  parseFloat,
  isNaN,
  setTimeout: () => {},
  clearTimeout: () => {},
  window: {
    location: { search: "", href: "https://edu-drill.com/sansu/" },
    history: { replaceState: () => {} },
    addEventListener: () => {},
    matchMedia: () => ({ matches: false })
  },
  document: {
    getElementById: noop,
    querySelector: noop,
    querySelectorAll: () => [],
    addEventListener: () => {}
  },
  URL,
  URLSearchParams
};
ctx.window.document = ctx.document;

// 末尾の初期 render() 呼び出しだけ無効化してロード
const safeScript = mainScript
  .replace(/render\(\);/g, "// render();")
  .replace(/initUnitSelect\(\);/g, "// initUnitSelect();")
  .replace(/applyUrlParams\(\);/g, "// applyUrlParams();") +
  "\nthis.__state = state;\nthis.__buildSingleSheetHTML = buildSingleSheetHTML;";

vm.runInNewContext(safeScript, ctx);

const units = [
  "g4_div_1d",
  "g4_div_1d_rem",
  "g4_div_3d1d",
  "g4_div_2d",
  "g4_div_2d_adj",
  "g4_div_3d2d",
  "g4_div_prop"
];

const errors = [];

function splitProblems(sheetHtml) {
  const parts = sheetHtml.split('<div class="problem-item"');
  return parts.slice(1).map(p => '<div class="problem-item"' + p);
}

for (const unit of units) {
  for (let seed = 1; seed <= 5; seed++) {
    ctx.__state.baseSeed = seed;
    ctx.__state.showAnswers = false;

    const s1 = ctx.__buildSingleSheetHTML(unit, "step1", 0, 1);
    const s2 = ctx.__buildSingleSheetHTML(unit, "step2", 0, 1);
    const s3 = ctx.__buildSingleSheetHTML(unit, "step3", 0, 1);

    if (!s1 || !s2 || !s3) {
      errors.push(`${unit} seed=${seed}: シート生成が null/空`);
      continue;
    }

    // 1. step1 !== step2 && step2 !== step3
    if (s1 === s2) errors.push(`${unit} seed=${seed}: step1 === step2`);
    if (s2 === s3) errors.push(`${unit} seed=${seed}: step2 === step3`);
    if (s1 === s3) errors.push(`${unit} seed=${seed}: step1 === step3`);

    const p1 = splitProblems(s1);
    const p2 = splitProblems(s2);
    const p3 = splitProblems(s3);

    if (p1.length !== 4 || p2.length !== 4 || p3.length !== 4) {
      errors.push(`${unit} seed=${seed}: 問題数が4問ではない (${p1.length}, ${p2.length}, ${p3.length})`);
      continue;
    }

    // 2. step1 の通常問題で trace > 0 かつ blank > 0
    for (let i = 1; i < p1.length; i++) {
      const traces = (p1[i].match(/class="trace"/g) || []).length;
      const blanks = (p1[i].match(/<td><\/td>|<span class="box[^"]*"><\/span>/g) || []).length;
      if (traces === 0) errors.push(`${unit} seed=${seed} step1 (${i}): trace が 0`);
      if (blanks === 0) errors.push(`${unit} seed=${seed} step1 (${i}): blank が 0`);
    }

    // 3. step2・step3 の通常問題で trace === 0
    for (let i = 1; i < p2.length; i++) {
      const t2 = (p2[i].match(/class="trace"/g) || []).length;
      const t3 = (p3[i].match(/class="trace"/g) || []).length;
      if (t2 > 0) errors.push(`${unit} seed=${seed} step2 (${i}): trace が残っている (${t2})`);
      if (t3 > 0) errors.push(`${unit} seed=${seed} step3 (${i}): trace が残っている (${t3})`);
    }

    // 4. step3 の通常問題に ↓ や補助枠が含まれないこと
    for (let i = 1; i < p3.length; i++) {
      if (p3[i].includes("↓")) errors.push(`${unit} seed=${seed} step3 (${i}): ↓ が残っている`);
      if (p3[i].includes("見当：")) errors.push(`${unit} seed=${seed} step3 (${i}): 見当ガイドが残っている`);
      if (p3[i].includes("たてる")) errors.push(`${unit} seed=${seed} step3 (${i}): 手順ガイドが残っている`);
      if (p3[i].includes("0を ")) errors.push(`${unit} seed=${seed} step3 (${i}): 0消しガイドが残っている`);
    }

    // 5. 同一シート内の重複チェック（数字のみ抽出して比較）
    const sigs = p3.map(block => {
      // p-num を除いたテキストの数字列をシグネチャにする
      const body = block.replace(/<div class="p-num">[\s\S]*?<\/div>/, "");
      return body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    });
    const uniqueSigs = new Set(sigs);
    if (uniqueSigs.size !== sigs.length) {
      errors.push(`${unit} seed=${seed}: 同一シート内に重複問題あり (${JSON.stringify(sigs)})`);
    }

    // 6. showAnswers=true でエラーなく生成できること
    ctx.__state.showAnswers = true;
    const ansHtml = ctx.__buildSingleSheetHTML(unit, "step3", 0, 1);
    if (!ansHtml || !ansHtml.includes("ans-red")) {
      errors.push(`${unit} seed=${seed}: showAnswers=true で ans-red が描画されない`);
    }
  }
}

if (errors.length) {
  console.error("FAIL:\n" + errors.join("\n"));
  process.exit(1);
}
console.log(`OK: 小4わり算筆算 全${units.length}単元 × シード1〜5 × ステップ1〜3 全項目パス`);
