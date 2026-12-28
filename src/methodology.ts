// 方法論ページの表を src/calc.ts の式と係数から出す（ページと計算がずれないように）。
import "./style.css";
import {
  BANDS,
  BPW,
  BUDGET_RULES,
  CALIBRATED_AT,
  FORMULA_VERSION,
  LONG_CONTEXT,
  RANGE_NARROW,
  RANGE_WIDE,
  SPEED_CLASSES,
  estimateSpeed,
  kvGB,
  requiredGB,
  weightsGB,
  BASE_CONTEXT,
  OVERHEAD_SAFE,
  type BandId,
  type SpeedClass,
} from "./calc.ts";

const f = (n: number, d = 2) => n.toFixed(d);
const set = (sel: string, html: string) => {
  const el = document.querySelector<HTMLElement>(sel);
  if (el) el.innerHTML = html;
};
const table = (head: string[], rows: string[][]) =>
  `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join("")}</tr>`)
    .join("")}</tbody></table></div>`;

set("[data-doc-meta]", `式バージョン ${FORMULA_VERSION}・係数の校正 ${CALIBRATED_AT}`);

set(
  "[data-bands-table]",
  table(
    ["帯", "代表モデル", "重み", "KV 8K", "KV 32K", "必要量 8K", "必要量 8K（安全側）", "必要量 32K"],
    BANDS.map((b) => [
      b.label,
      `<a href="${b.source}">${b.model}</a><br><small>${b.paramsB}B・${b.layers}層・KVヘッド${b.kvHeads}・head_dim ${b.headDim}</small>`,
      `${f(weightsGB(b))}GB`,
      `${f(kvGB(b, BASE_CONTEXT))}GB`,
      `${f(kvGB(b, LONG_CONTEXT))}GB`,
      `<b>${f(requiredGB(b), 1)}GB</b>`,
      `${f(requiredGB(b, { overhead: OVERHEAD_SAFE }), 1)}GB`,
      `${f(requiredGB(b, { context: LONG_CONTEXT }), 1)}GB`,
    ]),
  ),
);

const QUANT_NOTE: Record<string, string> = {
  Q4_K_M: "基準。品質の低下（ΔPPL）+0.175",
  Q5_K_M: "ΔPPL +0.057。容量+16%・速度−7%",
  Q6_K: "ΔPPL +0.022。容量+34%・速度−18%",
  Q8_0: "ΔPPL +0.003",
  IQ4_XS: "imatrix前提で品質が配布元次第のため基準にしない",
};
set("[data-quant-table]", table(["量子化", "実効bpw", "メモ"], Object.entries(BPW).map(([k, v]) => [k, String(v), QUANT_NOTE[k] ?? ""])));

set(
  "[data-budget-table]",
  table(
    ["機材", "実効予算"],
    [
      ["NVIDIAのGPU", BUDGET_RULES.nvidia + "（表示・ドライバのぶん。推測を含む安全側）"],
      ["Mac（統一メモリ）", BUDGET_RULES.mac],
      ["Ryzen AI Max", BUDGET_RULES["ryzen-ai-max"]],
    ],
  ),
);

const bandIds: BandId[] = ["8b", "14b", "32b", "70b"];
set(
  "[data-coef-table]",
  table(
    ["クラス", ...BANDS.map((b) => b.label), "レンジ"],
    (Object.keys(SPEED_CLASSES) as SpeedClass[]).map((k) => {
      const c = SPEED_CLASSES[k];
      const [lo, hi] = c.wide ? RANGE_WIDE : RANGE_NARROW;
      return [
        `${c.label}${c.extrapolated ? "<br><small>外挿（推測）</small>" : ""}`,
        ...bandIds.map((id) => (c.coef[id] === undefined ? "—" : f(c.coef[id]!))),
        `×${lo}〜${hi}`,
      ];
    }),
  ),
);

// scripts/check-calc.mjs と同じ公開実測
const MEASURED: { label: string; cls: SpeedClass; bw: number; band: BandId; value: string; center: number }[] = [
  { label: "RTX 5060 Ti 16GB × 14B", cls: "rtx5060ti16", bw: 448, band: "14b", value: "41.1", center: 41.1 },
  { label: "RTX 5080 × 14B", cls: "rtx5070ti-5080", bw: 960, band: "14b", value: "84〜88", center: 86 },
  { label: "M4 Pro（273GB/s）× 32B", cls: "mac-307", bw: 273, band: "32b", value: "11.8〜13.5", center: 12.65 },
  { label: "M1 Max × 70B", cls: "m1max-400", bw: 400, band: "70b", value: "4.09", center: 4.09 },
  { label: "Ryzen AI Max+ 395 × 70B", cls: "ryzen-ai-max", bw: 256, band: "70b", value: "5.1", center: 5.1 },
];
set(
  "[data-calib-table]",
  table(
    ["組み合わせ", "実測 tok/s", "推定レンジ（文脈0）", "結果"],
    MEASURED.map((m) => {
      const s = estimateSpeed(BANDS.find((b) => b.id === m.band)!, m.cls, m.bw, 0)!;
      const inside = m.center >= s.low && m.center <= s.high;
      return [m.label, m.value, `${f(s.low, 1)}〜${f(s.high, 1)}`, inside ? "レンジ内" : "レンジ外"];
    }),
  ),
);
