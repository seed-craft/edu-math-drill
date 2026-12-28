// 送信先は運営者が管理する受信サービスの公開後に設定する。公開リポジトリに秘密は置かない。
(() => {
  const endpoint = "";
  const bar = document.querySelector(".toolbar-actions, .toolbar-right");
  if (!bar) return;
  const trigger = document.createElement("button");
  trigger.className = "btn";
  trigger.textContent = "誤り・要望を送る";
  bar.append(trigger);
  const dialog = document.createElement("dialog");
  dialog.style.cssText = "max-width:min(92vw,430px);margin:auto;padding:20px;border:1px solid;border-radius:12px;line-height:1.7";
  dialog.innerHTML = `
    <form>
      <h2 style="font-size:1.1rem">誤り・要望を送る</h2>
      <p></p>
      <p>児童名・学校名などの個人情報は入力しないでください。単元・版・設定と選んだ項目だけが対象です。連絡先は不要です。</p>
      <label>内容 <select required name="kind">
        <option value="">選んでください</option>
        <option value="answer">答え・問題の誤り</option><option value="ruby">読み・ふりがな</option>
        <option value="print">印刷のずれ・はみ出し</option><option value="screen">画面・共有の不具合</option>
        <option value="space">書く場所を広く</option><option value="hint">ヒントを増やす</option>
        <option value="more">同じ単元の問題を増やす</option>
      </select></label><br>
      <label>問題 <select name="item"><option value="0">全体</option><option value="-1">れい</option>
        ${Array.from({length:50},(_,i)=>'<option>'+(i+1)+'</option>').join("")}</select></label>
      <p role="status"></p>
      <button type="button" class="btn">閉じる</button>
      <button type="submit" class="btn">送信する</button>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form");
  const status = dialog.querySelector("[role=status]");
  const send = dialog.querySelector("[type=submit]");
  const data = () => ({
    version: 2, path: location.pathname.replace(/\/index\.html$/, "/"),
    unit: state.unit, step: state.step || state.level, seed: state.seed || state.baseSeed || 1,
    big: state.big ?? (typeof worksheetBig === "function" && worksheetBig()),
    fold: !!state.fold, shuffle: !!state.shuffleOrder,
    pages: Number(document.getElementById("pageCount")?.value || 1),
    mode: state.answerMode || (state.answers ? "answers" : "problems"),
    kind: form.elements.kind.value, item: Number(form.elements.namedItem("item").value)
  });
  trigger.onclick = () => {
    form.reset();
    dialog.querySelector("p").textContent = document.title + " ／ " + state.unit;
    send.textContent = endpoint ? "送信する" : "報告メモをコピー";
    send.disabled = false;
    status.textContent = endpoint ? "運営者だけが確認します。保存期間は最大30日です。" :
      "オンライン受付は準備中です。報告メモを手元にコピーできます。送信はされません。";
    dialog.showModal();
  };
  dialog.querySelector("[type=button]").onclick = () => dialog.close();
  form.onsubmit = async e => {
    e.preventDefault();
    const body = JSON.stringify(data());
    if (!endpoint) {
      const note = document.title + " " + form.elements.kind.selectedOptions[0].text + "\n" + body;
      try { await navigator.clipboard.writeText(note); status.textContent = "コピーしました。未送信です。"; }
      catch { prompt("報告メモ（未送信）", note); }
      return;
    }
    send.disabled = true;
    try {
      const r = await fetch(endpoint, {method:"POST", headers:{"Content-Type":"application/json"},
        credentials:"omit", referrerPolicy:"no-referrer", redirect:"error", body, signal:AbortSignal.timeout(12000)});
      if (r.status !== 201 || (await r.json()).received !== true) throw Error();
      status.textContent = "受け付けました。ありがとうございます。";
    } catch {
      status.textContent = "受付を確認できませんでした。時間をおいてお試しください。";
      send.disabled = false;
    }
  };
})();
