// 機種データの形と、帯ごとの主役の選び方（仕様書 §6・§7）。
import { evaluate, RANK_ORDER, type Evaluation, type Platform, type SpeedClass, type BandId, type BandResult } from "./calc.ts";

export type Kind = "gpu-pc" | "mac" | "mini-pc" | "gpu-only";
export type Condition = "new" | "refurbished" | "used";
export type Stock = "in-stock" | "out-of-stock" | "unknown";

export type Machine = {
  id: string;
  name: string;
  kind: Kind;
  condition: Condition;
  shop: string;
  url: string;
  affiliateUrl?: string; // ASP 経由のリンク（あれば url より優先し【PR】を出す）
  affiliateNetwork?: string;
  priceJpy: number; // 本体価格（税込）
  shippingJpy: number;
  totalJpy: number; // 総額 = 本体 + 送料
  checkedAt: string;
  priceStatus: "confirmed" | "unconfirmed"; // ページが読めなければ unconfirmed（主役から外す）
  configConfirmed: boolean; // 価格表示と構成の対応を確認できたか
  stock: Stock;
  stockNote: string;
  platform: Platform;
  gpu: string;
  memoryGB: number; // VRAM または統一メモリ（公称）
  bandwidthGBs: number; // 公称
  speedClass: SpeedClass | null; // 係数表のクラス。null は係数未校正（速度を出さない）
  cpu: string;
  systemMemory: string;
  ssd: string;
  warranty: string;
  warrantyDays: number | null;
  power: string;
  caution: string;
  configNote?: string;
  measured?: { band: BandId; tokS: string; source: string; condition: string }[];
};

export type MachinesFile = { formulaVersion: string; updatedAt: string; machines: Machine[] };

export const KIND_LABEL: Record<Kind, string> = { "gpu-pc": "GPU搭載PC", mac: "Mac", "mini-pc": "ミニPC", "gpu-only": "GPU単体" };
export const CONDITION_LABEL: Record<Condition, string> = { new: "新品", refurbished: "整備済み", used: "中古" };

export type Rated = { machine: Machine; evaluation: Evaluation };

export const rate = (machine: Machine): Rated => ({ machine, evaluation: evaluate(machine) });

export const bandOf = (r: Rated, band: BandId): BandResult => r.evaluation.bands.find((b) => b.band.id === band)!;

// 主役になれない理由（なければ空）
export function heroBlocker(m: Machine): string {
  if (m.priceStatus !== "confirmed") return "価格未確認";
  if (!m.configConfirmed) return "構成未確認";
  if (m.stock === "out-of-stock") return "在庫なし";
  if (m.kind === "gpu-only") return "GPU単体（自作前提）";
  if (m.condition !== "new" && (m.warrantyDays === null || m.warrantyDays < 90)) return "保証90日未満・不明";
  return "";
}

const mid = (r: Rated, band: BandId) => bandOf(r, band).speed?.mid ?? -1;

// 並び順: 判定ランク（◎>○>△>×）→ 総額昇順
export function sortForBand(list: Rated[], band: BandId, by: "price" | "speed" = "price"): Rated[] {
  return [...list].sort((a, b) => {
    const rank = RANK_ORDER[bandOf(a, band).judgement.rank] - RANK_ORDER[bandOf(b, band).judgement.rank];
    if (rank) return rank;
    if (by === "speed") return mid(b, band) - mid(a, band) || a.machine.totalJpy - b.machine.totalJpy;
    return a.machine.totalJpy - b.machine.totalJpy;
  });
}

export type Pick = { hero: Rated | null; tied: Rated[]; cheaperOk: Rated | null; cheaperUsed: Rated | null };

export const isSecondhand = (m: Machine) => m.condition !== "new";

// 主役は新品だけから選ぶ（2026-12-31 決定。中古は在庫が日ごとに動き、本体のみなど総額が同じ土俵にならないため）。
// 主役 = 新品の◎の中で総額最安。±3%以内は推定速度（中央値）が高い方を主役にし、もう一方も並記。◎が無ければ○から選ぶ。
// cheaperOk: 新品の○で主役より安いもの（余裕は小さいが、もっと安く動く）。
// cheaperUsed: 中古・整備済み（主役の条件＝保証90日以上などは満たすもの）の◎/○の最安が主役より安ければ並記する。
export function pickHero(list: Rated[], band: BandId): Pick {
  const eligible = list.filter((r) => !heroBlocker(r.machine));
  const runs = (r: Rated) => ["◎", "○"].includes(bandOf(r, band).judgement.rank);
  const cheapestFirst = (a: Rated, b: Rated) => a.machine.totalJpy - b.machine.totalJpy;
  const fresh = eligible.filter((r) => !isSecondhand(r.machine));
  const byPrice = (rank: "◎" | "○") => fresh.filter((r) => bandOf(r, band).judgement.rank === rank).sort(cheapestFirst);
  const safe = byPrice("◎");
  const ok = byPrice("○");
  const pool = safe.length ? safe : ok;
  const used = eligible.filter((r) => isSecondhand(r.machine) && runs(r)).sort(cheapestFirst)[0] ?? null;
  if (!pool.length) return { hero: null, tied: [], cheaperOk: null, cheaperUsed: used };
  const cheapest = pool[0].machine.totalJpy;
  const near = pool.filter((r) => r.machine.totalJpy <= cheapest * 1.03).sort((a, b) => mid(b, band) - mid(a, band) || cheapestFirst(a, b));
  const hero = near[0];
  const cheaperOk = safe.length && ok.length && ok[0].machine.totalJpy < hero.machine.totalJpy ? ok[0] : null;
  const cheaperUsed = used && used.machine.totalJpy < hero.machine.totalJpy ? used : null;
  return { hero, tied: near.slice(1), cheaperOk, cheaperUsed };
}
