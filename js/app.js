import { STATIONS, REGIONS } from "./stations.js";
import { firebaseConfig } from "./firebase-config.js";
import { createStore } from "./store.js";

const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const fmt = v => { if (!v) return "日付不明"; const [y, m, d] = v.split("-"); return `${+y}年${+m}月${+d}日`; };
const fmtAt = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
let toastT; const toast = t => { const el = $("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 2600); };

/* ---------- 駅データ ---------- */
const LON0 = 139.2, LAT0 = 45.75, KX = 73, KY = 100;
const P = (lat, lon) => [(lon - LON0) * KX, (LAT0 - lat) * KY];
const st = STATIONS.map((s, i) => { const [x, y] = P(s[4], s[5]); return { i, sid: String(s[0]), name: s[1], town: s[2], reg: s[3], x, y }; });
const bySid = Object.fromEntries(st.map(s => [s.sid, s]));
const N = st.length;

/* ---------- 状態 ---------- */
let V = {};            // sid -> "YYYY-MM-DD" | ""
let H = [];            // 履歴（新しい順）
let M = {};            // uid -> 呼び名
let gName = "";
let store = null, gid = null, closeG = null;
const GKEY = "michieki-group";
const has = s => Object.prototype.hasOwnProperty.call(V, s.sid);

async function change(list, kind) {
  // list: [{sid, after}]（after=null で外す）
  const changes = list.map(c => ({ sid: c.sid, name: bySid[c.sid].name, before: has(bySid[c.sid]) ? V[c.sid] : null, after: c.after }))
    .filter(c => c.before !== c.after);
  if (!changes.length) return;
  for (const c of changes) { if (c.after === null) delete V[c.sid]; else V[c.sid] = c.after; }
  renderAll();
  try { await store.apply(gid, changes, kind); }
  catch (e) { console.error(e); toast("保存できませんでした。電波のよい所でもう一度試してください"); }
}

/* ---------- 島の形（デフォルメ） ---------- */
const coast = [[141.94,45.52],[142.12,45.33],[142.42,45.13],[142.62,44.92],[142.95,44.6],[143.15,44.47],[143.38,44.35],[143.65,44.24],[143.95,44.12],[144.27,44.03],[144.55,43.93],[144.75,43.93],[145.0,44.1],[145.33,44.35],[145.22,44.0],[145.13,43.68],[145.32,43.58],[145.2,43.45],[145.52,43.38],[145.82,43.38],[145.5,43.24],[145.1,43.08],[144.82,42.98],[144.4,42.97],[144.05,42.93],[143.65,42.66],[143.33,42.3],[143.25,41.93],[142.98,42.1],[142.6,42.22],[142.3,42.36],[142.0,42.5],[141.62,42.62],[141.3,42.51],[141.05,42.4],[140.97,42.3],[140.86,42.45],[140.66,42.56],[140.4,42.53],[140.32,42.27],[140.55,42.12],[140.84,42.0],[141.18,41.8],[140.85,41.73],[140.62,41.74],[140.42,41.58],[140.18,41.4],[140.02,41.45],[140.08,41.78],[140.1,42.02],[139.9,42.2],[139.84,42.45],[140.0,42.68],[140.22,42.8],[140.48,42.98],[140.33,43.25],[140.48,43.38],[140.66,43.28],[140.85,43.2],[141.05,43.2],[141.3,43.22],[141.42,43.42],[141.4,43.62],[141.55,43.85],[141.65,44.0],[141.65,44.3],[141.72,44.5],[141.8,44.72],[141.75,44.92],[141.63,45.15],[141.62,45.42],[141.8,45.42]];
const smooth = pts => { const n = pts.length; let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`; for (let i = 0; i < n; i++) { const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]; const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]; d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; } return d + "Z"; };
const land = smooth(coast.map(([lo, la]) => P(la, lo)));
const isl = [[45.18, 141.24, 9], [45.38, 141.03, 5], [42.15, 139.45, 7]].map(([la, lo, r]) => { const [x, y] = P(la, lo); return `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--land)" stroke="var(--edge)" stroke-width="3"/>`; }).join("");
const lake = (la, lo, rx, ry) => { const [x, y] = P(la, lo); return `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="var(--sea)" stroke="var(--edge)" stroke-width="2.5"/>`; };
$("landG").innerHTML = `<path d="${land}" fill="#2d5a35" opacity=".3" transform="translate(0 5)"/><path d="${land}" fill="var(--land)" stroke="var(--edge)" stroke-width="5" stroke-linejoin="round"/>` + isl + lake(43.62, 144.36, 9, 6) + lake(42.77, 141.33, 7, 5) + lake(42.6, 140.85, 6, 5);
const seaT = (la, lo, t) => { const [x, y] = P(la, lo); return `<text class="sea-t" x="${x}" y="${y}" font-size="17">${t}</text>`; };
$("seaT").innerHTML = seaT(44.75, 144.3, "オホーツク海") + seaT(43.9, 139.45, "日本海") + seaT(41.85, 143.6, "太平洋");

/* ---------- 地図 ---------- */
const svg = $("svg"), mapv = $("mapv");
const W0 = (146.05 - LON0) * KX, H0 = (LAT0 - 41.3) * KY;
let vb = { x: 0, y: 0, w: W0, h: H0 }, sel = -1;
let vc = null, pinsDirty = true;          // いま実際に描いてある viewBox（動かしている最中は CSS の transform だけで見せる）
let cw = 0;             // 前回描いたときの幅（ズームが変わったときだけピンの大きさを直す）
let raf = 0, idleT = 0;
const OV = 0.5;          // 先に描いておく余白（画面の何倍ぶん外側まで描くか）
const scale = () => mapv.clientWidth / vb.w;
// 動かしている間：SVGは描き直さず、GPUで動く transform だけ更新
function live() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    if (!vc) { apply(); return; }
    const W = mapv.clientWidth, a = vc.w / vb.w;
    svg.style.transform = `translate(${(vc.x - vb.x) * W / vb.w}px,${(vc.y - vb.y) * W / vb.w}px) scale(${a})`;
  });
  mapv.classList.add("moving");
  clearTimeout(idleT); idleT = setTimeout(settle, 140);
}
// 止まったら1回だけ描き直す
function settle() { if (ptr.size) { idleT = setTimeout(settle, 140); return; } mapv.classList.remove("moving"); apply(); }
function apply() {
  svg.style.transform = ""; vc = { ...vb };
  // 画面より上下左右に半画面ずつ大きく描いておく（ピンチ・ドラッグ中に端が見切れないように）
  svg.setAttribute("viewBox", `${vb.x - vb.w * OV} ${vb.y - vb.h * OV} ${vb.w * (1 + 2 * OV)} ${vb.h * (1 + 2 * OV)}`); const k = scale();
  const zoomChanged = Math.abs(cw - vb.w) > 0.01; cw = vb.w;
  const r = Math.max(4.5, Math.min(10, 4 + k * 2.2)) / k;
  if (zoomChanged || pinsDirty) { pinsDirty = false; for (const c of $("pins").children) { const s = +c.dataset.i === sel; c.setAttribute("r", (s ? r * 1.6 : r).toFixed(2)); c.setAttribute("stroke-width", (2.4 / k).toFixed(2)); } }
  const show = k > 1.6; $("lbls").style.display = show ? "" : "none";
  if (show) {
    const placed = [], ts = [...$("lbls").children];
    const ord = sel >= 0 ? [sel, ...ts.map((_, i) => i).filter(i => i !== sel)] : ts.map((_, i) => i);
    for (const i of ord) {
      const t = ts[i], s = st[i];
      t.setAttribute("font-size", (12 / k).toFixed(2)); t.setAttribute("stroke-width", (3.5 / k).toFixed(2)); t.setAttribute("dy", (-r - 4 / k).toFixed(2));
      const w = s.name.length * 12.5 + 6, cx = (s.x - vb.x) * k, cy = (s.y - vb.y) * k - r * k - 9; const bx = [cx - w / 2, cy - 8, cx + w / 2, cy + 8];
      const hit = placed.some(p => bx[0] < p[2] && bx[2] > p[0] && bx[1] < p[3] && bx[3] > p[1]); t.style.display = hit ? "none" : ""; if (!hit) placed.push(bx);
    }
  }
}
function fit() {
  const W = mapv.clientWidth || 360, H = mapv.clientHeight || 500, a = H / W;
  if (H0 / W0 > a) { vb.h = H0 + 20; vb.w = vb.h / a; } else { vb.w = W0 + 10; vb.h = vb.w * a; }
  vb.x = W0 / 2 - vb.w / 2; vb.y = H0 / 2 - vb.h / 2; apply();
}
function zoomAt(f, px, py) {
  const W = mapv.clientWidth, H = mapv.clientHeight; const mx = vb.x + px / W * vb.w, my = vb.y + py / H * vb.h;
  const nw = Math.min(W0 * 1.6, Math.max(28, vb.w / f)); const ff = vb.w / nw;
  vb.x = mx - (mx - vb.x) / ff; vb.y = my - (my - vb.y) / ff; vb.w = nw; vb.h = nw * H / W; live();
}
function flyTo(i) { const s = st[i], W = mapv.clientWidth, H = mapv.clientHeight; const nw = Math.min(vb.w, 110); vb.w = nw; vb.h = nw * H / W; vb.x = s.x - nw / 2; vb.y = s.y - vb.h * 0.38; apply(); }
function renderPins() {
  $("pins").innerHTML = st.map(s => `<circle class="pin" data-i="${s.i}" cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" fill="${has(s) ? "var(--red)" : "var(--todo)"}" stroke="var(--edge)"/>`).join("");
  $("lbls").innerHTML = st.map(s => `<text class="lbl" x="${s.x.toFixed(1)}" y="${s.y.toFixed(1)}" text-anchor="middle">${esc(s.name)}</text>`).join("");
  if (sel >= 0) { const c = $("pins").querySelector(`[data-i="${sel}"]`); if (c) $("pins").appendChild(c); }
  pinsDirty = true; apply();
}
const ptr = new Map(); let moved = 0, pinch = null;
mapv.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; mapv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
mapv.addEventListener("pointermove", e => {
  if (!ptr.has(e.pointerId)) return; const p = ptr.get(e.pointerId); const dx = e.clientX - p[0], dy = e.clientY - p[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]);
  moved += Math.abs(dx) + Math.abs(dy); const k = scale();
  if (ptr.size === 1) { vb.x -= dx / k; vb.y -= dy / k; live(); }
  else if (ptr.size === 2 && pinch) { const [a, b] = [...ptr.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); const r = mapv.getBoundingClientRect(); zoomAt(d / pinch, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pinch = d; }
});
const up = e => {
  if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null;
  if (ptr.size === 0 && moved < 8 && e.type === "pointerup") {
    const r = mapv.getBoundingClientRect(), k = scale(); const px = e.clientX - r.left, py = e.clientY - r.top;
    let best = -1, bd = 1e9; for (const s of st) { const d = Math.hypot((s.x - vb.x) * k - px, (s.y - vb.y) * k - py); if (d < bd) { bd = d; best = s.i; } }
    if (bd < 26) open(best); else close();
  }
};
mapv.addEventListener("pointerup", up); mapv.addEventListener("pointercancel", up);
mapv.addEventListener("wheel", e => { e.preventDefault(); const r = mapv.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
$("zin").onclick = () => zoomAt(1.6, mapv.clientWidth / 2, mapv.clientHeight / 2);
$("zout").onclick = () => zoomAt(1 / 1.6, mapv.clientWidth / 2, mapv.clientHeight / 2);
$("zfit").onclick = fit;
const ro = new ResizeObserver(() => { const W = mapv.clientWidth, H = mapv.clientHeight; if (!W || !H) return; const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2; vb.h = vb.w * H / W; vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2; apply(); }); ro.observe(mapv);

/* ---------- 駅シート ---------- */
const sheet = $("sheet");
function open(i) { sel = i; renderSheet(); sheet.classList.add("on"); renderPins(); }
function close() { sel = -1; sheet.classList.remove("on"); renderPins(); }
$("sClose").onclick = close;
function lastBy(sid) { const h = H.find(x => x.sid === sid); return h && h.after !== null ? (h.nick || M[h.by] || "") : ""; }
function renderSheet() {
  const s = st[sel]; if (!s) return; const done = has(s);
  $("sName").textContent = "道の駅 " + s.name; $("sTown").textContent = s.town + "（" + s.reg + "）";
  const h = $("sHanko"); h.className = "hanko " + (done ? "done" : "todo"); h.textContent = done ? "済" : "？";
  const who = done ? lastBy(s.sid) : "";
  $("sWhen").innerHTML = done ? `<b>${esc(fmt(V[s.sid]))}</b>にゲット！${who ? `<br><small>押した人：${esc(who)}</small>` : ""}` : `<b>まだ行ってない</b>ピンバッジ未入手`;
  $("sActs").innerHTML = done ?
    `<div class="sub2"><button class="ghost" id="aEdit">日付を直す</button><button class="ghost" id="aUndo">取り消す</button></div>
     <div class="dateRow" id="dr"><input type="date" id="dIn" value="${esc(V[s.sid] || today())}" max="${today()}"><button class="ghost" id="dOk">決定</button></div>
     <div class="dateRow" id="ur"><span class="warn">「済」を取り消す？</span><button class="ghost" id="uOk">取り消す</button></div>` :
    `<button class="big" id="aDone">済！</button>
     <div class="sub2"><button class="ghost" id="aPick">日付を選んで済</button><button class="ghost" id="aOld">前に行った（日付不明）</button></div>
     <div class="dateRow" id="dr"><input type="date" id="dIn" value="${today()}" max="${today()}"><button class="ghost" id="dOk">これで済！</button></div>`;
  if (done) {
    $("aEdit").onclick = () => { $("ur").classList.remove("on"); $("dr").classList.toggle("on"); };
    $("aUndo").onclick = () => { $("dr").classList.remove("on"); $("ur").classList.toggle("on"); };
    $("uOk").onclick = () => change([{ sid: s.sid, after: null }], "unstamp");
    $("dOk").onclick = () => change([{ sid: s.sid, after: $("dIn").value || "" }], "edit");
  } else {
    $("aDone").onclick = () => stamp(s.sid, today());
    $("aOld").onclick = () => stamp(s.sid, "");
    $("aPick").onclick = () => $("dr").classList.toggle("on");
    $("dOk").onclick = () => stamp(s.sid, $("dIn").value || "");
  }
}
function stamp(sid, date) {
  change([{ sid, after: date }], "stamp");
  const b = $("boom"); b.classList.remove("go"); void b.offsetWidth; b.classList.add("go");
  const app = document.querySelector(".app"); app.classList.remove("shake"); void app.offsetWidth; app.classList.add("shake");
  try { navigator.vibrate && navigator.vibrate([30, 40, 60]); } catch (e) {}
  setTimeout(() => b.classList.remove("go"), 1700);
}

/* ---------- リスト ---------- */
let flt = "all";
$("flt").onclick = e => { const b = e.target.closest(".chip"); if (!b) return; flt = b.dataset.f; for (const c of $("flt").children) c.setAttribute("aria-pressed", c === b); renderList(); };
$("q").addEventListener("input", renderList);
function renderList() {
  const q = $("q").value.trim(); let html = "";
  for (const r of REGIONS) {
    const all = st.filter(s => s.reg === r); const dn = all.filter(has).length;
    const rows = all.filter(s => (!q || s.name.includes(q) || s.town.includes(q)) && (flt === "all" || (flt === "done") === has(s)));
    if (!rows.length) continue;
    html += `<div class="rg">${r}<small>${dn} / ${all.length}</small></div>` + rows.map(s => {
      const d = has(s);
      return `<button class="row" data-i="${s.i}" style="width:100%"><span class="n">${esc(s.name)}<span class="t">${esc(s.town)}${d ? "・" + esc(fmt(V[s.sid])) : ""}</span></span><span class="mini${d ? " done" : ""}">${d ? "済" : "？"}</span></button>`;
    }).join("");
  }
  $("rows").innerHTML = html || `<p class="empty">見つかりませんでした</p>`;
}
$("rows").onclick = e => { const b = e.target.closest(".row"); if (b) open(+b.dataset.i); };

/* ---------- タブ ---------- */
function tab(m) { $("tMap").setAttribute("aria-selected", m); $("tList").setAttribute("aria-selected", !m); $("listv").classList.toggle("on", !m); }
$("tMap").onclick = () => { tab(true); if (sel >= 0) flyTo(sel); }; $("tList").onclick = () => tab(false);

function renderAll() {
  const c = st.filter(has).length; $("cnt").textContent = c; $("tot").textContent = N; $("barI").style.width = (c / N * 100) + "%";
  renderPins(); renderList(); if (sel >= 0 && sheet.classList.contains("on")) renderSheet();
  if ($("hist").classList.contains("on")) renderHist();
}

/* ---------- 重ねパネル ---------- */
const ovOpen = id => $(id).classList.add("on");
const ovClose = id => $(id).classList.remove("on");
for (const ov of document.querySelectorAll(".ov")) ov.addEventListener("click", e => { if ((e.target === ov && ov.id !== "setup") || e.target.closest("[data-close]")) ovClose(ov.id); });

// openExternalBrowser=1：LINEでタップしたときに、LINEの中のブラウザではなくSafari/Chromeで開かせる（LINE公式の仕様）
function inviteUrl() { const u = new URL(location.href); u.search = "?g=" + gid + "&openExternalBrowser=1"; u.hash = ""; return u.toString(); }
$("menuB").onclick = () => {
  const me = M[store.uid] || "";
  const names = [...new Set(Object.values(M))];  // Safariとホーム画面のアプリなど、同じ人が2台分いても1人として数える
  $("mInfo").textContent = `「${gName || "帳面"}」・メンバー ${names.length}人（${names.join("、")}）` + (store.mode === "local" ? "・お試しモード（この端末だけに保存）" : "");
  $("invU").value = inviteUrl(); $("mNickS").textContent = "いまの呼び名：" + (me || "未設定"); $("mCf").innerHTML = "";
  ovOpen("menu");
};
$("invC").onclick = async () => { try { await navigator.clipboard.writeText($("invU").value); toast("招待リンクをコピーしました"); } catch (e) { $("invU").select(); toast("長押しでコピーしてください"); } };
$("mHist").onclick = () => { ovClose("menu"); renderHist(); ovOpen("hist"); };
$("mNick").onclick = () => {
  $("mCf").innerHTML = `<div class="cf"><div class="fld" style="margin:0"><label for="nn">新しい呼び名</label><input id="nn" maxlength="20" value="${esc(M[store.uid] || "")}"></div><div class="r"><button class="ghost" id="nnOk">変える</button></div></div>`;
  $("nnOk").onclick = async () => { const v = $("nn").value.trim(); if (!v) return; try { await store.joinGroup(gid, v, ""); M[store.uid] = v; toast("呼び名を変えました"); ovClose("menu"); } catch (e) { toast("変更できませんでした"); } };
};
$("mLeave").onclick = () => {
  $("mCf").innerHTML = `<div class="cf"><b>この端末で帳面から抜けますか？</b><br><small>帳面と記録はそのまま残ります。招待リンクとあいことばで、いつでも戻れます。</small><div class="r"><button class="ghost" id="lvOk">抜ける</button></div></div>`;
  $("lvOk").onclick = async () => { try { await store.leave(gid); } catch (e) {} try { localStorage.removeItem(GKEY); } catch (e) {} location.href = location.pathname; };
};

/* ---------- 履歴と復元 ---------- */
const KL = { stamp: "済", edit: "日付変更", unstamp: "取り消し", restore: "復元" };
function desc(h) {
  const nm = h.name || (bySid[h.sid] && bySid[h.sid].name) || h.sid;
  if (h.kind === "stamp") return `${nm} を済（${fmt(h.after)}）`;
  if (h.kind === "unstamp") return `${nm} の済を取り消し`;
  if (h.kind === "edit") return `${nm} の日付を ${fmt(h.before)} → ${fmt(h.after)}`;
  return `${nm} を${h.after === null ? "未訪問" : "済（" + fmt(h.after) + "）"}に復元`;
}
function renderHist() {
  if (!H.length) { $("hList").innerHTML = `<p class="empty">まだ履歴はありません</p>`; return; }
  $("hList").innerHTML = H.map((h, i) => `<div class="hi k-${esc(h.kind)}" data-i="${i}"><div class="w">${esc(fmtAt(h.at))}・${esc(h.nick || M[h.by] || "メンバー")}・${esc(KL[h.kind] || "")}</div><div class="d">${esc(desc(h))}</div>
    <div class="b"><button data-a="one">これだけ戻す</button><button data-a="upto">この前に戻す（${i + 1}件）</button></div><div class="slot"></div></div>`).join("");
}
function planUndo(idx, all) {
  // all=true: H[0..idx] をまとめて取り消し。各駅について「いちばん古い操作の before」に戻す
  const tgt = new Map();
  const items = all ? H.slice(0, idx + 1) : [H[idx]];
  for (const h of items) tgt.set(h.sid, h.before === undefined ? null : h.before); // 新しい順に見て、古いもので上書き
  return [...tgt].map(([sid, after]) => ({ sid, after })).filter(c => bySid[c.sid] && (has(bySid[c.sid]) ? V[c.sid] : null) !== c.after);
}
$("hList").onclick = e => {
  const b = e.target.closest("button"); if (!b) return; const box = b.closest(".hi"); const i = +box.dataset.i; const slot = box.querySelector(".slot");
  if (b.dataset.a === "go") { const plan = JSON.parse(b.dataset.plan); change(plan, "restore"); toast(`${plan.length}駅を復元しました`); slot.innerHTML = ""; return; }
  if (b.dataset.a === "no") { slot.innerHTML = ""; return; }
  const plan = planUndo(i, b.dataset.a === "upto");
  if (!plan.length) { slot.innerHTML = `<div class="cf">いまの状態と同じなので、戻すものはありません</div>`; return; }
  const ex = plan.slice(0, 4).map(c => bySid[c.sid].name + (c.after === null ? "→未訪問" : "→済")).join("、");
  slot.innerHTML = `<div class="cf"><b>${plan.length}駅を戻します</b><br><small>${esc(ex)}${plan.length > 4 ? " ほか" : ""}</small><div class="r"><button class="ghost" data-a="go" data-plan='${esc(JSON.stringify(plan))}'>戻す</button><button class="ghost" data-a="no">やめる</button></div></div>`;
};

/* ---------- はじめる（帳面を作る／参加） ---------- */
let suMode = "new";
function setSu(m) {
  suMode = m; for (const b of $("suSeg").children) b.setAttribute("aria-pressed", b.dataset.m === m);
  $("fName").hidden = m !== "new"; $("fCode").hidden = m !== "join"; $("suGo").textContent = m === "new" ? "帳面を作る" : "参加する"; $("suErr").textContent = "";
}
$("suSeg").onclick = e => { const b = e.target.closest("button"); if (b) setSu(b.dataset.m); };
$("suF").addEventListener("submit", async e => {
  e.preventDefault(); const nick = $("iNick").value.trim(), pass = $("iPass").value;
  if (!nick) { $("suErr").textContent = "呼び名を入れてください"; return; }
  if ([...String(pass).trim()].length < 3) { $("suErr").textContent = "あいことばは3文字以上にしてください"; return; }
  $("suGo").disabled = true; $("suErr").textContent = "";
  try {
    if (suMode === "new") { gid = await store.createGroup($("iName").value.trim() || "うちの道の駅帳", nick, pass); }
    else {
      const code = $("iCode").value.trim(); if (!code) { $("suErr").textContent = "招待コードを入れてください"; $("suGo").disabled = false; return; }
      const ok = await store.joinGroup(code, nick, pass);
      if (!ok) { $("suErr").textContent = "招待コードかあいことばがちがうようです"; $("suGo").disabled = false; return; }
      gid = code;
    }
    try { localStorage.setItem(GKEY, gid); } catch (e) {}
    keepUrl();
    ovClose("setup"); start(); if (suMode === "new") setTimeout(() => $("menuB").click(), 600);
  } catch (err) { console.error(err); $("suErr").textContent = "うまくいきませんでした（" + (err.code || err.message || "通信エラー") + "）"; }
  $("suGo").disabled = false;
});

let syncT = 0, lastMeta = null;
function showSync(meta) {
  lastMeta = meta; clearTimeout(syncT);
  if (store.mode === "local") { $("sync").textContent = "お試しモード：この端末だけに保存しています"; return; }
  const nm = `「${gName || "帳面"}」`;
  if (!meta.fromCache) { $("sync").textContent = nm + (meta.pending ? "・保存中…" : "・家族と同期中"); return; }
  // 端末内の記録を表示中。すぐにサーバーと照合されるので、しばらくは「同期中」と出す
  if (!navigator.onLine) { $("sync").textContent = nm + "・オフライン（電波が戻ったら同期します）"; return; }
  $("sync").textContent = nm + "・同期中…";
  syncT = setTimeout(() => { if (lastMeta && lastMeta.fromCache) $("sync").textContent = nm + "・オフライン（電波が戻ったら同期します）"; }, 10000);
}
addEventListener("online", () => lastMeta && showSync(lastMeta));
addEventListener("offline", () => lastMeta && showSync(lastMeta));

// アドレスに帳面ID（?g=…）を残しておく。ホーム画面に追加したときや、ブラウザの保存データが消えたときも
// 「招待で参加」に帳面IDが入った状態で開けるので、あいことばだけで戻れる
function keepUrl() { try { history.replaceState(null, "", location.pathname + "?g=" + gid); } catch (e) {} }

function start() {
  keepUrl();
  if (closeG) closeG();
  $("sync").textContent = "読み込み中…";
  closeG = store.open(gid, {
    onGroup: g => { gName = g ? g.name : ""; },
    onStamps: (m, meta) => { V = m; renderAll(); showSync(meta); },
    onSync: meta => showSync(meta),
    onHistory: l => { H = l; if ($("hist").classList.contains("on")) renderHist(); },
    onMembers: m => { M = m; },
    onError: e => { console.error(e); $("sync").textContent = "読み込めませんでした（" + (e.code || "エラー") + "）"; },
  });
}

/* ---------- 起動 ---------- */
requestAnimationFrame(() => { fit(); renderAll(); });
(async () => {
  try { store = await createStore(firebaseConfig); }
  catch (e) { $("sync").textContent = "サーバーにつながりません。電波を確認して再読み込みしてください"; return; }
  $("suMode").textContent = store.mode === "local" ? "※いまはお試しモードです（この端末だけに保存されます）" : "";
  if (/\bLine\//i.test(navigator.userAgent)) {
    $("suLead").innerHTML = "<b>LINEの中で開いています。</b>画面のメニュー（︙ や 共有ボタン）から「Safariで開く」（Androidは「ブラウザで開く」）を選んでから参加してください。LINEの中で参加すると、次からSafariやホーム画面で開いたときに、もう一度参加が必要になります。";
  }
  const qg = new URLSearchParams(location.search).get("g");
  let saved = null; try { saved = localStorage.getItem(GKEY); } catch (e) {}
  if (qg && qg !== saved) {
    if (await store.isMember(qg)) { gid = qg; try { localStorage.setItem(GKEY, gid); } catch (e) {} keepUrl(); start(); return; }
    setSu("join"); $("iCode").value = qg; $("suT").textContent = "帳面に招待されました"; ovOpen("setup"); return;
  }
  if (saved && await store.isMember(saved)) { gid = saved; start(); return; }
  setSu("new"); ovOpen("setup");
})();
