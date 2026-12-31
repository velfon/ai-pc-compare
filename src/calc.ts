// 比べ方の計算（仕様書 2026-12-28 の §2・§3・§5）。
// 実効予算・判定・推定速度はデータに手入力せず、すべてここで式と係数表から出す。
// 係数を変えたら FORMULA_VERSION を上げ、public/data/machines.json の formulaVersion も合わせる。
// ブラウザ（src/main.ts）と検査スクリプト（scripts/*.mjs、Node の型除去で直接読む）の両方から使う。

export const FORMULA_VERSION = "2026-12-31.1"; // 2026-12-31: 外挿の Mac 4クラスのレンジを ±20% に
export const CALIBRATED_AT = "2026-12-28"; // 係数の校正日（年1回見直す）

// 実効bpw（llama.cpp tools/quantize/README.md、Llama-3.1-8B 実測）
export const BPW = { Q4_K_M: 4.8944, Q5_K_M: 5.7036, Q6_K: 6.5633, Q8_0: 8.5008, IQ4_XS: 4.4597 } as const;
// KV キャッシュの bytes/要素（スケール分を含む）
export const KV_BYTES = { f16: 2.0, q8_0: 1.0625, q4_0: 0.5625 } as const;

export const BASE_QUANT = "Q4_K_M";
export const BASE_CONTEXT = 8192; // 判定・速度とも文脈8K
export const LONG_CONTEXT = 32768; // 別欄で併記する文脈32K
export const SPEED_FILL = 4096; // 速度は 8K の半分（4K）まで会話が進んだ状態を想定
export const OVERHEAD_STANDARD = 1.0;
export const OVERHEAD_SAFE = 1.5;
export const SAFE_MARGIN = 0.95; // ◎は実効予算の95%以内

export type BandId = "8b" | "14b" | "32b" | "70b";

export type Band = {
  id: BandId;
  label: string;
  model: string; // 代表モデル
  paramsB: number; // 総パラメータ数[B]
  layers: number;
  kvHeads: number; // GQA の KV ヘッド数（クエリヘッド数ではない）
  headDim: number;
  source: string; // 構成値の出典（config.json）
};

// 帯の定義は代表モデルの必要量で固定する。代表を差し替えたら全機種が再計算される。
export const BANDS: Band[] = [
  { id: "8b", label: "8B帯", model: "Llama 3.1 8B", paramsB: 8.03, layers: 32, kvHeads: 8, headDim: 128, source: "https://huggingface.co/meta-llama/Llama-3.1-8B" },
  { id: "14b", label: "14B帯", model: "Qwen2.5-14B", paramsB: 14.7, layers: 48, kvHeads: 8, headDim: 128, source: "https://huggingface.co/Qwen/Qwen2.5-14B" },
  { id: "32b", label: "32B帯", model: "Qwen3-32B", paramsB: 32.8, layers: 64, kvHeads: 8, headDim: 128, source: "https://huggingface.co/Qwen/Qwen3-32B" },
  { id: "70b", label: "70B帯", model: "Llama 3.3 70B", paramsB: 70.6, layers: 80, kvHeads: 8, headDim: 128, source: "https://huggingface.co/meta-llama/Llama-3.3-70B-Instruct" },
];

// 画面で扱う帯（帯ナビ・主役・方法論の帯説明・掲載基準）。8B帯は2026-12-28のユーザー決定で外した。
// BANDS には式と係数の検査用に残しているので、カードの判定（evaluate）には8Bも含まれる。
export const SHOWN_BAND_IDS: BandId[] = ["14b", "32b", "70b"];
export const SHOWN_BANDS: Band[] = BANDS.filter((b) => SHOWN_BAND_IDS.includes(b.id));

export const weightsGB =(band: Band, bpw: number = BPW.Q4_K_M) => (band.paramsB * bpw) / 8;

export const kvGB = (band: Band, context: number, bytes: number = KV_BYTES.f16) =>
  (2 * band.layers * band.kvHeads * band.headDim * context * bytes) / 1e9;

export type Need = { context?: number; kvBytes?: number; overhead?: number };

export const requiredGB = (band: Band, { context = BASE_CONTEXT, kvBytes = KV_BYTES.f16, overhead = OVERHEAD_STANDARD }: Need = {}) =>
  weightsGB(band) + kvGB(band, context, kvBytes) + overhead;

// ---- 実効GPU予算（§3.1） ----

export type Platform = "nvidia" | "mac" | "ryzen-ai-max";

export function effectiveBudgetGB(platform: Platform, memoryGB: number): number {
  switch (platform) {
    case "nvidia":
      return memoryGB - 0.5; // 表示・ドライバ分（推測を含む安全側）
    case "mac":
      // macOS 15 以前の実測集計による保守側の係数。32GB以下は2/3、36GB以上は3/4（間は安全側の2/3）
      return memoryGB >= 36 ? memoryGB * 0.75 : (memoryGB * 2) / 3;
    case "ryzen-ai-max":
      return memoryGB * 0.75; // Windows の VGM 上限
  }
}

export const BUDGET_RULES: Record<Platform, string> = {
  nvidia: "VRAM − 0.5GB",
  mac: "統一メモリ32GB以下は×2/3、36GB以上は×3/4",
  "ryzen-ai-max": "統一メモリ×75%（Windows・VGM上限）",
};

// ---- 判定（§3.2） ----

export type Rank = "◎" | "○" | "△" | "×";
export const RANK_ORDER: Record<Rank, number> = { "◎": 0, "○": 1, "△": 2, "×": 3 };
export const RANK_LABEL: Record<Rank, string> = { "◎": "安心して動く", "○": "動く", "△": "際どい", "×": "実用外" };

export type Judgement = { rank: Rank; how: string };

export function judge(band: Band, budget: number): Judgement {
  if (requiredGB(band, { overhead: OVERHEAD_SAFE }) <= budget * SAFE_MARGIN) return { rank: "◎", how: "" };
  if (requiredGB(band) <= budget) return { rank: "○", how: "" };
  // △: 設定を変えれば完全収容できる。MoE のエキスパートCPU実行と Mac の wired_limit 変更は現在の4帯（Dense）では扱わない
  if (requiredGB(band, { kvBytes: KV_BYTES.q8_0 }) <= budget) return { rank: "△", how: "KVキャッシュをq8_0にすれば入る" };
  if (requiredGB(band, { context: BASE_CONTEXT / 2 }) <= budget) return { rank: "△", how: "文脈を4Kに縮めれば入る" };
  return { rank: "×", how: "完全には載らない（はみ出すと大幅に遅くなる）" };
}

// ---- 速度推定（§5） ----

export type SpeedClass = "rtx5060ti16" | "rtx5070ti-5080" | "mac-170" | "mac-307" | "mac-614" | "mac-1200" | "ryzen-ai-max" | "m1max-400";

type ClassCoef = { label: string; coef: Partial<Record<BandId, number>>; wide: boolean; extrapolated: boolean };

// 効率係数（公開実測から校正、2026-12-28）。— は係数なし（その帯は推定しない）。
// wide: レンジを ×0.8〜1.2 に広げるクラス（Mac旧世代・Ryzen・外挿のMac）。extrapolated: 現行M系からの外挿（推測）。
// 外挿（推測）のクラスは校正の根拠が無いので、必ず wide にする（2026-12-31 決定）。
export const SPEED_CLASSES: Record<SpeedClass, ClassCoef> = {
  rtx5060ti16: { label: "RTX 5060 Ti 16GB (448GB/s)", coef: { "8b": 0.75, "14b": 0.8 }, wide: false, extrapolated: false },
  "rtx5070ti-5080": { label: "RTX 5070 Ti (896) / 5080 (960)", coef: { "8b": 0.6, "14b": 0.75 }, wide: false, extrapolated: false },
  "mac-170": { label: "Mac mini 170GB/s級", coef: { "8b": 0.8, "14b": 0.85, "32b": 0.85 }, wide: true, extrapolated: true },
  "mac-307": { label: "Mac mini 307GB/s級", coef: { "8b": 0.7, "14b": 0.8, "32b": 0.85, "70b": 0.85 }, wide: true, extrapolated: true },
  "mac-614": { label: "Mac Studio 614GB/s級", coef: { "8b": 0.55, "14b": 0.65, "32b": 0.75, "70b": 0.85 }, wide: true, extrapolated: true },
  "mac-1200": { label: "Mac Studio 1.2TB/s級", coef: { "8b": 0.5, "14b": 0.6, "32b": 0.7, "70b": 0.8 }, wide: true, extrapolated: true },
  "ryzen-ai-max": { label: "Ryzen AI Max (公称256GB/s)", coef: { "8b": 0.7, "14b": 0.75, "32b": 0.78, "70b": 0.82 }, wide: true, extrapolated: false },
  "m1max-400": { label: "中古M1 Max (400GB/s)", coef: { "8b": 0.5, "14b": 0.5, "32b": 0.52, "70b": 0.5 }, wide: true, extrapolated: false },
};

export const RANGE_NARROW = [0.85, 1.15] as const;
export const RANGE_WIDE = [0.8, 1.2] as const;

// 読込量 = 重み + 想定文脈（4K充填）ぶんの KV
export const readGB = (band: Band, fill: number = SPEED_FILL) => weightsGB(band) + kvGB(band, fill);

export type Speed = { mid: number; low: number; high: number; coef: number };

export function estimateSpeed(band: Band, speedClass: SpeedClass | null, bandwidthGBs: number, fill: number = SPEED_FILL): Speed | null {
  if (!speedClass) return null;
  const cls = SPEED_CLASSES[speedClass];
  const coef = cls?.coef[band.id];
  if (coef === undefined) return null;
  const mid = (coef * bandwidthGBs) / readGB(band, fill);
  const [lo, hi] = cls.wide ? RANGE_WIDE : RANGE_NARROW;
  return { mid, low: mid * lo, high: mid * hi, coef };
}

// ---- 機種ごとの評価 ----

export type MachineSpec = { platform: Platform; memoryGB: number; bandwidthGBs: number; speedClass: SpeedClass | null };

export type BandResult = { band: Band; judgement: Judgement; speed: Speed | null };

export type Evaluation = { formulaVersion: string; budgetGB: number; bands: BandResult[] };

export function evaluate(m: MachineSpec): Evaluation {
  const budgetGB = effectiveBudgetGB(m.platform, m.memoryGB);
  const bands = BANDS.map((band) => {
    const judgement = judge(band, budgetGB);
    // ×（実用外）には速度を出さない
    const speed = judgement.rank === "×" ? null : estimateSpeed(band, m.speedClass, m.bandwidthGBs);
    return { band, judgement, speed };
  });
  return { formulaVersion: FORMULA_VERSION, budgetGB, bands };
}
