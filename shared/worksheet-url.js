// 旧リンクのパラメータ名を維持。共有するのは再現に必要な設定だけ。
function worksheetBig() {
  const v = new URLSearchParams(location.search).get("big");
  if (v === "1" || v === "0") return v === "1";
  try { return localStorage.getItem("sukkiri-big") === "1"; }
  catch { return false; }
}

function worksheetKeys() {
  if ("step" in state) return ["u", "s"];
  if (/kanji-(kaki|yomi)\.html$/.test(location.pathname)) return ["unit", "step"];
  return ["u", "l"];
}

function restoreWorksheet() {
  const params = new URLSearchParams(location.search);
  const [u, step] = worksheetKeys();
  const unit = getUnit(params.get(u));
  if (params.get(u) === unit.id) state.unit = unit.id;
  const value = params.get(step);
  if ("step" in state) {
    if (["step1", "step2"].includes(value)) state.step = value;
    return;
  }
  if (["step1", "step2", "step3", "all"].includes(value)) state.level = value;
  const grade = params.get("grade");
  if (params.has(u)) state.gradeFilter = grade === "all" ? "all" : getUnit(state.unit).grade;
  document.querySelectorAll(".grade-chip").forEach(c =>
    c.classList.toggle("active", c.id === "chip-" + state.gradeFilter));
  const seed = Number(params.get("seed"));
  if ("seed" in state && Number.isInteger(seed) && seed > 0 && seed <= 100001) state.seed = seed;
  if ("shuffleOrder" in state) state.shuffleOrder = params.get("shuffle") === "1";
  state.fold = params.get("fold") !== "0";
  document.getElementById("btnFold")?.classList.toggle("on", state.fold);
}

function worksheetLink() {
  const url = new URL(location.pathname, location.origin);
  const [u, step] = worksheetKeys();
  const q = url.searchParams;
  q.set(u, state.unit);
  q.set(step, state.step || state.level);
  if (state.gradeFilter) q.set("grade", state.gradeFilter);
  if (state.seed > 1) q.set("seed", state.seed);
  if (state.shuffleOrder) q.set("shuffle", "1");
  if (state.fold === false) q.set("fold", "0");
  q.set("big", worksheetBig() ? "1" : "0");
  return url.href;
}

function syncWorksheet() {
  const link = worksheetLink();
  if (link !== location.href) history.replaceState(null, "", link);
}

async function copyUnitLink() {
  const url = worksheetLink();
  try {
    await navigator.clipboard.writeText(url);
    if (typeof showToast === "function") showToast("この問題のURLをコピーしました");
    else alert("この問題のURLをコピーしました");
  } catch { prompt("このURLをコピーしてください", url); }
}
