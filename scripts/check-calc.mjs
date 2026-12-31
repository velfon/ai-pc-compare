// 式と係数の検査（仕様書 §2・§9）。使い方: node scripts/check-calc.mjs
// 1. 式が仕様書の代表モデル表を再現するか（重みは実ファイルとの差 ±2% 以内、KV は 0.5% 以内）
// 2. 公開実測が推定レンジに入るか（実測は空コンテキストの tg128 なので、推定も文脈0で比べる）
// 3. 外挿（推測）のクラスはレンジを ±20% にしているか（2026-12-31 決定）
import { BANDS, SPEED_CLASSES, weightsGB, kvGB, requiredGB, estimateSpeed, BASE_CONTEXT, LONG_CONTEXT } from "../src/calc.ts";

// 仕様書 §2 の表（重みは Q4_K_M 実ファイル、F16 KV、オーバーヘッド1.0GB込み）
const SPEC_TABLE = {
  "8b": { weights: 4.92, kv8k: 1.07, kv32k: 4.29, need8k: 7.0, need32k: 10.2 },
  "14b": { weights: 8.99, kv8k: 1.61, kv32k: 6.44, need8k: 11.6, need32k: 16.4 },
  "32b": { weights: 19.76, kv8k: 2.15, kv32k: 8.59, need8k: 22.9, need32k: 29.4 },
  "70b": { weights: 42.52, kv8k: 2.68, kv32k: 10.74, need8k: 46.2, need32k: 54.3 },
};

// 仕様書 §5 の校正根拠（公開実測）
const MEASURED = [
  { label: "RTX 5060 Ti 16GB × 14B", cls: "rtx5060ti16", bw: 448, band: "14b", lo: 41.1, hi: 41.1, src: "https://rigrunsai.com/gpu/rtx-5060-ti-16gb/" },
  { label: "RTX 5080 × 14B", cls: "rtx5070ti-5080", bw: 960, band: "14b", lo: 84, hi: 88, src: "https://github.com/XiongjieDai/GPU-Benchmarks-on-LLM-Inference" },
  { label: "M4 Pro (273GB/s) × 32B", cls: "mac-307", bw: 273, band: "32b", lo: 11.8, hi: 13.5, src: "https://specpicks.com/reviews/run-deepseek-r1-32b-on-m4-pro" },
  { label: "M1 Max × 70B", cls: "m1max-400", bw: 400, band: "70b", lo: 4.09, hi: 4.09, src: "https://github.com/XiongjieDai/GPU-Benchmarks-on-LLM-Inference" },
  { label: "Ryzen AI Max+ 395 × 70B", cls: "ryzen-ai-max", bw: 256, band: "70b", lo: 5.1, hi: 5.1, src: "https://specpicks.com/reviews/ryzen-ai-max-395-llm-inference-2025" },
];

const errors = [];
const notes = [];
const pct = (a, b) => ((a - b) / b) * 100;
const f = (n, d = 2) => n.toFixed(d);

for (const band of BANDS) {
  const s = SPEC_TABLE[band.id];
  const w = weightsGB(band);
  const rows = [
    ["重み", w, s.weights, 2],
    ["KV 8K", kvGB(band, BASE_CONTEXT), s.kv8k, 0.5],
    ["KV 32K", kvGB(band, LONG_CONTEXT), s.kv32k, 0.5],
    ["必要量 8K", requiredGB(band), s.need8k, 2],
    ["必要量 32K", requiredGB(band, { context: LONG_CONTEXT }), s.need32k, 2],
  ];
  for (const [name, got, want, tol] of rows) {
    const d = pct(got, want);
    if (Math.abs(d) > tol) errors.push(`${band.label} ${name}: 式 ${f(got)}GB と仕様表 ${f(want)}GB の差 ${f(d, 1)}%（許容 ±${tol}%）`);
  }
  notes.push(`${band.label} ${band.model}: 重み ${f(w)}GB（仕様表 ${s.weights}、${f(pct(w, s.weights), 1)}%）、必要量8K ${f(requiredGB(band))}GB、32K ${f(requiredGB(band, { context: LONG_CONTEXT }))}GB`);
}

for (const m of MEASURED) {
  const band = BANDS.find((b) => b.id === m.band);
  const est = estimateSpeed(band, m.cls, m.bw, 0);
  if (!est) {
    errors.push(`${m.label}: 係数がない`);
    continue;
  }
  const center = (m.lo + m.hi) / 2;
  const line = `${m.label}: 実測 ${m.lo === m.hi ? m.lo : `${m.lo}〜${m.hi}`} tok/s ／ 推定（文脈0）${f(est.low, 1)}〜${f(est.high, 1)}（中央 ${f(est.mid, 1)}）`;
  if (center < est.low || center > est.high) errors.push(`${line} → レンジ外。係数を直してから公開する`);
  else notes.push(`${line} → レンジ内${m.hi > est.high || m.lo < est.low ? "（実測の端はレンジ外）" : ""}`);
}

for (const [name, c] of Object.entries(SPEED_CLASSES)) {
  if (c.extrapolated && !c.wide) errors.push(`${c.label}（${name}）: 外挿（推測）のクラスはレンジを ±20%（wide: true）にする`);
}

console.log(notes.map((n) => `  ${n}`).join("\n"));
if (errors.length) {
  console.error(`式と係数の検査で ${errors.length} 件の問題が見つかりました。\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("式と係数の検査: 問題なし");
