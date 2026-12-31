import "./style.css";
import {
  SHOWN_BANDS,
  BUDGET_RULES,
  CALIBRATED_AT,
  FORMULA_VERSION,
  LONG_CONTEXT,
  OVERHEAD_STANDARD,
  RANK_LABEL,
  SAFE_MARGIN,
  kvGB,
  requiredGB,
  weightsGB,
  BASE_CONTEXT,
  type BandId,
  type BandResult,
} from "./calc.ts";
import { CONDITION_LABEL, KIND_LABEL, bandOf, heroBlocker, isSecondhand, pickHero, rate, sortForBand, type MachinesFile, type Rated } from "./machines.ts";

const yen = (n: number) => n.toLocaleString("ja-JP");
const gb = (n: number) => n.toFixed(1);

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const safeUrl = (u: string | undefined) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");

const formatDate = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : s;
};

const RANK_CLASS = { "◎": "safe", "○": "ok", "△": "edge", "×": "out" } as const;

// ---- URL の状態 ----
const params = new URLSearchParams(location.search);
let band: BandId = (SHOWN_BANDS.find((b) => b.id === params.get("band"))?.id ?? "14b") as BandId;
let sort: "price" | "speed" = params.get("sort") === "speed" ? "speed" : "price";

function syncUrl() {
  const p = new URLSearchParams();
  if (band !== "14b") p.set("band", band);
  if (sort !== "price") p.set("sort", sort);
  const q = p.toString();
  history.replaceState(null, "", q ? `?${q}` : location.pathname);
}

// ---- 部品 ----

// メモリ収容ゲージ: 実効予算の中に 重み・KV(8K)・余裕 がどう収まるか
function gauge(r: Rated, res: BandResult): string {
  const budget = r.evaluation.budgetGB;
  const w = weightsGB(res.band);
  const kv = kvGB(res.band, BASE_CONTEXT);
  const need = requiredGB(res.band);
  const scale = Math.max(budget, need) * 1.04;
  const pc = (x: number) => `${((x / scale) * 100).toFixed(2)}%`;
  const over = need > budget;
  return `
    <div class="gauge ${over ? "is-over" : ""}" role="img" aria-label="必要 ${gb(need)}GB、実効予算 ${gb(budget)}GB">
      <div class="gauge-track" style="width:${pc(budget)}"></div>
      <div class="gauge-fill">
        <span class="seg seg-w" style="width:${pc(w)}"></span><span class="seg seg-kv" style="width:${pc(kv)}"></span><span class="seg seg-oh" style="width:${pc(OVERHEAD_STANDARD)}"></span>
      </div>
      <div class="gauge-safe" style="left:${pc(budget * SAFE_MARGIN)}" title="安心ライン（実効予算の95%）"></div>
    </div>
    <p class="gauge-legend"><span>必要 <b>${gb(need)}GB</b></span><span>実効予算 <b>${gb(budget)}GB</b></span></p>`;
}

function speedText(r: Rated, res: BandResult): string {
  const rank = res.judgement.rank;
  if (rank === "×") return `<p class="speed muted">生成速度: 実用外のため推定を出していません</p>`;
  if (!res.speed) {
    const why = r.machine.speedClass ? "この帯の係数がありません" : "この機種の係数が未校正です";
    return `<p class="speed muted">生成速度: 推定なし（${why}）</p>`;
  }
  const s = res.speed;
  const edge = rank === "△" ? `<span class="speed-note">（${escapeHtml(res.judgement.how)}場合。大幅に遅くなることがあります）</span>` : "";
  return `<p class="speed">生成速度 推定 <b>約${s.low.toFixed(0)}〜${s.high.toFixed(0)}</b> tok/s<span class="speed-cond">（Q4_K_M、1人利用）</span>${edge}</p>`;
}

function shopLink(r: Rated): string {
  const m = r.machine;
  const aff = safeUrl(m.affiliateUrl);
  const href = aff || safeUrl(m.url);
  if (!href) return "";
  const rel = aff ? "sponsored noopener" : "noopener";
  return `<a class="shop-link" href="${escapeHtml(href)}" target="_blank" rel="${rel}">${escapeHtml(m.shop)}で見る${aff ? "<span class=\"pr\">PR</span>" : ""}</a>`;
}

function priceBlock(r: Rated): string {
  const m = r.machine;
  const ship = m.shippingJpy === 0 ? "送料無料" : `本体 ${yen(m.priceJpy)}円＋送料 ${yen(m.shippingJpy)}円`;
  return `
    <p class="price"><span class="price-num">${yen(m.totalJpy)}</span><span class="price-unit">円</span><span class="price-tax">送料込み・税込</span></p>
    <p class="price-sub">${ship}・${formatDate(m.checkedAt)}確認</p>`;
}

function chips(r: Rated): string {
  const m = r.machine;
  const list = [KIND_LABEL[m.kind], CONDITION_LABEL[m.condition], m.gpu];
  if (m.stockNote) list.push(m.stockNote);
  return `<ul class="chips">${list.map((c, i) => `<li class="${i === 1 && m.condition !== "new" ? "chip-used" : ""}">${escapeHtml(c)}</li>`).join("")}</ul>`;
}

function details(r: Rated, res: BandResult): string {
  const m = r.machine;
  const need32 = requiredGB(res.band, { context: LONG_CONTEXT });
  const perGB = Math.round(m.totalJpy / r.evaluation.budgetGB);
  const rows: [string, string][] = [
    ["実効予算", `${gb(r.evaluation.budgetGB)}GB（${BUDGET_RULES[m.platform]}、公称${m.memoryGB}GB）`],
    ["メモリ帯域", `${m.bandwidthGBs >= 1000 ? `${(m.bandwidthGBs / 1000).toFixed(1)}TB/s` : `${m.bandwidthGBs}GB/s`}（公称）`],
    ["文脈32Kの必要量", `${gb(need32)}GB${need32 <= r.evaluation.budgetGB ? "（収まる）" : "（収まらない）"}`],
    ["円/実効GB", `${yen(perGB)}円（補助の指標）`],
    ["CPU", m.cpu],
    ["システムメモリ", m.systemMemory],
    ["SSD", m.ssd],
    ["保証", m.warranty],
  ];
  if (m.power) rows.push(["消費電力", m.power]);
  if (m.configNote) rows.push(["構成・価格の注記", m.configNote]);
  for (const x of m.measured ?? []) if (x.band === res.band.id) rows.push(["実測", `${x.tokS} tok/s（${x.condition}）`]);
  return `
    <details class="spec">
      <summary>くわしい仕様と計算</summary>
      <dl>${rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join("")}</dl>
    </details>`;
}

function rankBadge(res: BandResult): string {
  const rank = res.judgement.rank;
  return `<p class="rank rank-${RANK_CLASS[rank]}"><span class="rank-mark" aria-hidden="true">${rank}</span><span class="rank-label">${RANK_LABEL[rank]}</span></p>`;
}

function card(r: Rated, opts: { role?: string } = {}): string {
  const res = bandOf(r, band);
  // 主役の対象外の理由。中古・整備済みは主役にしない（並記はする）ので、その旨も添える。並記カード（role あり）では出さない
  const blocker = heroBlocker(r.machine) || (isSecondhand(r.machine) ? "中古・整備済み（主役は新品から選びます）" : "");
  return `
    <article class="card card-${RANK_CLASS[res.judgement.rank]}">
      <div class="card-head">
        ${rankBadge(res)}
        ${opts.role ? `<p class="card-role">${escapeHtml(opts.role)}</p>` : ""}
      </div>
      <h3 class="card-name">${escapeHtml(r.machine.name)}</h3>
      ${chips(r)}
      ${priceBlock(r)}
      ${gauge(r, res)}
      ${speedText(r, res)}
      <p class="caution">${escapeHtml(r.machine.caution)}</p>
      ${blocker && !opts.role && res.judgement.rank !== "×" ? `<p class="blocker">主役の対象外: ${escapeHtml(blocker)}</p>` : ""}
      <p class="cond">Q4_K_M・文脈8K・完全収容前提</p>
      ${details(r, res)}
      ${shopLink(r)}
    </article>`;
}

// ---- 画面 ----

function renderBands(root: HTMLElement) {
  root.innerHTML = SHOWN_BANDS.map((b) => {
    const need = requiredGB(b);
    return `<button type="button" class="band" data-band="${b.id}" aria-pressed="${b.id === band}">
      <span class="band-size">${b.id.toUpperCase()}</span>
      <span class="band-model">${escapeHtml(b.model)}級</span>
      <span class="band-need">必要 約${gb(need)}GB</span>
    </button>`;
  }).join("");
}

function renderMain(root: HTMLElement, rated: Rated[]) {
  const b = SHOWN_BANDS.find((x) => x.id === band)!;
  const pick = pickHero(rated, band);
  const heroIds = new Set([pick.hero, ...pick.tied, pick.cheaperOk, pick.cheaperUsed].filter(Boolean).map((r) => r!.machine.id));
  const usedRole = (r: Rated) =>
    `${CONDITION_LABEL[r.machine.condition]}ならもっと安い${bandOf(r, band).judgement.rank === "○" ? "（余裕は小さい）" : ""}`;

  const heroTitle = pick.hero && bandOf(pick.hero, band).judgement.rank === "○" ? `${b.label}が動く最安（◎の機種なし）` : `${b.label}が安心して動く最安`;
  const hero = pick.hero
    ? `<section class="lead-pick" aria-labelledby="pick-title">
        <h2 id="pick-title" class="pick-title">${heroTitle}</h2>
        <p class="pick-says">「動きます」とは言い切れません。下の条件で<strong>安心して動く条件を満たします</strong>。</p>
        <div class="pick-grid">
          ${card(pick.hero, { role: "主役" })}
          ${pick.tied.map((r) => card(r, { role: "ほぼ同額（±3%以内）" })).join("")}
          ${pick.cheaperOk ? card(pick.cheaperOk, { role: "余裕は小さいが、もっと安く動く" }) : ""}
          ${pick.cheaperUsed ? card(pick.cheaperUsed, { role: usedRole(pick.cheaperUsed) }) : ""}
        </div>
        <p class="pick-note">主役は新品から選んでいます。中古・整備済みは在庫が日ごとに動くため主役にせず、主役より安いときに並べます。</p>
      </section>`
    : pick.cheaperUsed
      ? `<section class="lead-pick"><h2 class="pick-title">${b.label}が動く新品は、いまの掲載にありません</h2>
          <div class="pick-grid">${card(pick.cheaperUsed, { role: usedRole(pick.cheaperUsed) })}</div></section>`
      : `<section class="lead-pick"><h2 class="pick-title">${b.label}が動く機種は、いまの掲載にありません</h2><p>掲載機種は確認できたものに限っています。</p></section>`;

  const rest = sortForBand(rated.filter((r) => !heroIds.has(r.machine.id)), band, sort);
  const shown = rest.filter((r) => bandOf(r, band).judgement.rank !== "×");
  const out = rest.filter((r) => bandOf(r, band).judgement.rank === "×");

  root.innerHTML = `
    ${hero}
    <section class="others" aria-labelledby="others-title">
      <div class="others-head">
        <h2 id="others-title">${b.label}のほかの機種</h2>
        <div class="sort" role="group" aria-label="並び替え">
          <button type="button" data-sort="price" aria-pressed="${sort === "price"}">安い順</button>
          <button type="button" data-sort="speed" aria-pressed="${sort === "speed"}">速い順</button>
        </div>
      </div>
      <p class="others-note">判定（◎ 安心して動く ＞ ○ 動く ＞ △ 際どい）の順に、同じ判定の中で${sort === "price" ? "総額の安い順" : "推定速度（中央値）の速い順"}に並べています。</p>
      <div class="grid">${shown.map((r) => card(r)).join("") || `<p class="empty">ほかに動く機種はありません。</p>`}</div>
      ${
        out.length
          ? `<details class="out-list"><summary>${b.label}では実用外（×）の機種 ${out.length}件</summary>
              <ul>${out.map((r) => `<li><b>${escapeHtml(r.machine.name)}</b> ${yen(r.machine.totalJpy)}円 — 実効予算 ${gb(r.evaluation.budgetGB)}GB に対し必要 ${gb(requiredGB(b))}GB</li>`).join("")}</ul>
            </details>`
          : ""
      }
    </section>`;
}

function renderAds(rated: Rated[]) {
  const networks = [...new Set(rated.map((r) => (safeUrl(r.machine.affiliateUrl) ? r.machine.affiliateNetwork : "")).filter(Boolean))] as string[];
  if (!networks.length) return;
  document.querySelector<HTMLElement>(".pr-bar")!.hidden = false;
  document.querySelector<HTMLElement>("[data-ad-none]")!.hidden = true;
  document.querySelector<HTMLElement>("[data-ad-some]")!.hidden = false;
  document.getElementById("ad-networks")!.innerHTML = networks.map((n) => `<li>${escapeHtml(n)}</li>`).join("");
}

async function init() {
  const main = document.getElementById("main")!;
  const bandsEl = document.querySelector<HTMLElement>("[data-bands]")!;
  renderBands(bandsEl);

  let file: MachinesFile;
  try {
    const res = await fetch("/data/machines.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    file = await res.json();
  } catch {
    main.innerHTML = `<p class="status">機種データを読み込めませんでした。ページを再読み込みしてください。</p>`;
    return;
  }
  const rated = file.machines.map(rate);
  const versionNote = file.formulaVersion === FORMULA_VERSION ? "" : `（データの式バージョン ${escapeHtml(file.formulaVersion)} と画面の式が違います）`;
  document.querySelector<HTMLElement>("[data-meta]")!.innerHTML =
    `掲載 ${rated.length}機種・データ更新 ${formatDate(file.updatedAt)}・式バージョン ${FORMULA_VERSION}・係数の校正 ${formatDate(CALIBRATED_AT)}${versionNote}`;
  renderAds(rated);

  const draw = () => {
    renderBands(bandsEl);
    renderMain(main, rated);
    syncUrl();
  };
  bandsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-band]");
    if (!btn) return;
    band = btn.dataset.band as BandId;
    draw();
  });
  main.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-sort]");
    if (!btn) return;
    sort = btn.dataset.sort === "speed" ? "speed" : "price";
    draw();
  });
  draw();
}

init();
