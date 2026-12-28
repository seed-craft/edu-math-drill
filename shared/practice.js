// 同じ版・ステップなら、端末を変えても同じ問題。
const topic = document.body.dataset.topic;
const q = new URLSearchParams(location.search);
const state = {
  unit: topic,
  level: ["step1", "step2", "step3"].includes(q.get("step")) ? q.get("step") : "step1",
  seed: /^[1-6]$/.test(q.get("seed")) ? Number(q.get("seed")) : 1,
  big: q.get("big") === "1",
  answers: false
};
const byId = id => document.getElementById(id);
const directions = byId("instruction").textContent;
const stage = {step1:"なぞって かこう", step2:"ヒントを みよう", step3:"ひとりで やってみよう"};
const box = (value, trace = false) =>
  '<span class="write' + (trace ? ' trace' : '') + '">' + value + '</span>';

// 1組に各助詞を必ず含める。ステップ3では問題ごとのヒントを外す。
const sentences = [
  ["わたし", " ほんを よむ。", "は", "だれの はなし？"],
  ["ねこ", " ねて いる。", "は", "だれの はなし？"],
  ["うさぎ", " はねる。", "は", "だれの はなし？"],
  ["ぼくは みず", " のむ。", "を", "なにを？"],
  ["わたしは え", " かく。", "を", "なにを？"],
  ["ぼくは くつ", " はく。", "を", "なにを？"],
  ["ぼくは うみ", " いく。", "へ", "どこへ？"],
  ["わたしは いえ", " かえる。", "へ", "どこへ？"],
  ["ぼくは やま", " むかう。", "へ", "どこへ？"]
];
function exercise(i) {
  const example = i === 0, show = example || state.answers;
  const trace = !show && state.level === "step1";
  const hint = show || state.level !== "step3";
  const n = state.seed - 1;
  if (topic === "particle") {
    if (example) {
      return ['<div class="models"><span>いぬ' + box("は") + 'はしる。</span>' +
        '<span>パン' + box("を") + 'たべる。</span><span>そと' + box("へ") + 'でる。</span></div>', ""];
    }
    const [pre, post, ans, clue] =
      sentences[3 * ((i + n - 1) % 3) + ((Math.floor((i - 1) / 3) + Math.floor(n / 3) + i - 1) % 3)];
    const reason = {は:"はなしの しゅやく。わ と よむよ。",を:"なにを するか。お と よむよ。",へ:"いきさき。え と よむよ。"}[ans];
    return [pre + box(show || trace ? ans : "", trace) + post, show ? reason : hint ? clue : ""];
  }
  const budget = topic === "budget";
  const add = !budget && (example || (i + n) % 2 === 0);
  const a = budget ? (example ? 80 : 10 * (5 + (n + i) % 5)) : (example ? 3 : 4 + (i + n) % 3);
  const b = budget ? (example ? 50 : 10 * (1 + (i * 3 + n) % 4)) : (example ? 2 : 1 + (i * 2 + n) % 3);
  const op = add ? "＋" : "－";
  const result = add ? a + b : a - b;
  const unit = budget ? "えん" : "こ";
  const prompt = budget ? "ねだんは " + a + "えん。 " + b + "えん もっています。" :
    "あめが " + a + "こ。 " + b + (add ? "こ もらった。 いま なんこ？" : "こ たべた。 のこりは なんこ？");
  const equation = (hint ? box(a) : box("")) + box(show || trace ? op : "", trace)
    + (hint ? box(b) : box("")) + " ＝ " + box(show ? result : "") + " " + unit;
  const reason = budget ? "たりないのは " + result + "えん。" :
    add ? "もらうと ふえるから たすよ。" : "たべると へるから ひくよ。";
  const clue = budget ? "ねだん － もっている おかね" : "ふえる？　へる？";
  if (example && !budget) {
    return ['<div class="models"><span>3こ。2こ もらう。<br>3 ＋ 2 ＝ 5こ</span>' +
      '<span>3こ。1こ たべる。<br>3 － 1 ＝ 2こ</span></div>', ""];
  }
  const help = show ? reason : hint ? clue : "";
  return [prompt + '<div class="equation">' + equation + '</div>',
          state.answers && budget && !example ? help + "　たしかめ　" + b + " ＋ " + result + " ＝ " + a : help];
}

function renderPractice() {
  const link = new URL(location.pathname, location.origin);
  link.search = new URLSearchParams({step:state.level, seed:state.seed, big:Number(state.big)});
  history.replaceState(null, "", link);
  document.body.classList.toggle("large", state.big);
  document.body.classList.toggle("answer-key", state.answers);
  byId("large").textContent = state.big ? "文字をふつうに" : "文字を大きく";
  byId("answer").textContent = state.answers ? "問題に戻る" : "先生用の答え";
  byId("print").textContent = (state.answers ? "答え" : "問題") + "をA4印刷";
  byId("instruction").textContent = state.answers ? "先生用　太い二重枠が答えです。" : directions;
  byId("stage").textContent = state.answers ? "先生用" : stage[state.level];
  byId("version").textContent = "No." + state.seed + "　" + state.level;
  document.querySelectorAll("[data-step]").forEach(b =>
    b.setAttribute("aria-pressed", "step" + b.dataset.step === state.level));
  const count = state.big ? 3 : 4;
  byId("items").innerHTML = Array.from({length:count + 1}, (_, i) => {
    const [task, help] = exercise(i);
    return '<section><b>' + (i || "れい") + '</b><div>' + task +
      (help ? '<small>' + help + '</small>' : '') + '</div></section>';
  }).join("");
  document.querySelector("[role=status]").textContent = "";
}
document.querySelectorAll("[data-step]").forEach(b => b.onclick = () => {
  state.level = "step" + b.dataset.step;
  state.answers = false;
  renderPractice();
});
byId("large").onclick = () => {state.big = !state.big; renderPractice();};
byId("change").onclick = () => {state.seed = state.seed % 6 + 1; renderPractice();};
byId("answer").onclick = () => {state.answers = !state.answers; renderPractice();};
byId("print").onclick = () => window.print();
byId("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    document.querySelector("[role=status]").textContent = "児童用の問題のURLをコピーしました";
  } catch { prompt("このURLをコピーしてください", location.href); }
};
renderPractice();
