// machines.json の形式と値を検査する。使い方: node scripts/check-data.mjs [ファイル]
// 計算値（実効予算・判定・推定速度）は式から出すので、データに入っていたら止める。
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { FORMULA_VERSION, SPEED_CLASSES, SHOWN_BAND_IDS, evaluate } from "../src/calc.ts";

const KINDS = ["gpu-pc", "mac", "mini-pc", "gpu-only"];
const CONDITIONS = ["new", "refurbished", "used"];
const STOCKS = ["in-stock", "out-of-stock", "unknown"];
const PLATFORMS = ["nvidia", "mac", "ryzen-ai-max"];
const PRICE_STATUS = ["confirmed", "unconfirmed"];
const BAND_IDS = ["8b", "14b", "32b", "70b"];

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === "string";
const isFilled = (v) => isText(v) && v.trim() !== "";
const isYen = (v) => Number.isInteger(v) && v > 0;
const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;
const isPositive = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const isUrl = (v) => isText(v) && /^https?:\/\//i.test(v) && URL.canParse(v);
const isAmazon = (v) => isUrl(v) && /(^|\.)(amazon\.co\.jp|amazon\.com|amzn\.to|amzn\.asia)$/i.test(new URL(v).hostname);
const isDate = (v) => {
  if (!isText(v) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};
const oneOf = (list) => [(v) => list.includes(v), `${list.join(" / ")} のどれかにする`];

const text = [isText, "文字列にする"];
const filled = [isFilled, "空でない文字列にする"];
const yen = [isYen, "1以上の整数にする"];
const date = [isDate, "YYYY-MM-DD の実在する日付にする"];

// 項目名: [検査, 直し方, 省略できるか]
const FIELDS = {
  id: [(v) => isText(v) && /^[a-z0-9-]+$/.test(v), "英小文字・数字・ハイフンにする"],
  name: filled,
  kind: oneOf(KINDS),
  condition: oneOf(CONDITIONS),
  shop: filled,
  url: [isUrl, "http(s) の URL にする"],
  affiliateUrl: [isUrl, "http(s) の URL にする", true],
  affiliateNetwork: [...filled, true],
  priceJpy: yen,
  shippingJpy: [isNonNegInt, "0以上の整数にする"],
  totalJpy: yen,
  checkedAt: date,
  priceStatus: oneOf(PRICE_STATUS),
  configConfirmed: [(v) => typeof v === "boolean", "true か false にする"],
  stock: oneOf(STOCKS),
  stockNote: text,
  platform: oneOf(PLATFORMS),
  gpu: filled,
  memoryGB: [isPositive, "正の数にする"],
  bandwidthGBs: [isPositive, "正の数にする（公表も実測もない機種は載せない）"],
  speedClass: [(v) => v === null || v in SPEED_CLASSES, `null か ${Object.keys(SPEED_CLASSES).join(" / ")} にする`],
  cpu: filled,
  systemMemory: filled,
  ssd: filled,
  warranty: filled,
  warrantyDays: [(v) => v === null || isNonNegInt(v), "0以上の整数か、不明なら null にする"],
  power: text,
  caution: filled,
  configNote: [...text, true],
  measured: [Array.isArray, "配列にする", true],
};

// 計算値はデータに入れない（式と係数表から生成する）
const COMPUTED = ["effectiveBudgetGB", "budgetGB", "bands", "judgement", "rank", "speed", "tokS", "requiredGB"];

export function checkData(data) {
  if (!isObject(data) || !Array.isArray(data.machines)) return ["全体: { formulaVersion, updatedAt, machines: [] } の形にする"];
  const errors = [];
  if (data.formulaVersion !== FORMULA_VERSION)
    errors.push(`全体: formulaVersion を src/calc.ts の FORMULA_VERSION（${FORMULA_VERSION}）に合わせる`);
  if (!isDate(data.updatedAt)) errors.push("全体: updatedAt は YYYY-MM-DD にする");
  for (const k of Object.keys(data)) if (!["formulaVersion", "updatedAt", "machines"].includes(k)) errors.push(`全体: ${k} は未定義の項目`);
  if (data.machines.length === 0) errors.push("全体: machines が空");

  const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10); // 日本時間
  if (isDate(data.updatedAt) && data.updatedAt > today) errors.push("全体: updatedAt が未来の日付");

  const ids = new Set();
  data.machines.forEach((m, i) => {
    if (!isObject(m)) return errors.push(`${i + 1}件目: オブジェクトにする`);
    const at = isFilled(m.id) ? m.id : `${i + 1}件目`;
    for (const [name, [valid, hint, optional]] of Object.entries(FIELDS)) {
      if (m[name] === undefined) {
        if (!optional) errors.push(`${at}: ${name} がない`);
      } else if (!valid(m[name])) errors.push(`${at}: ${name} は${hint}`);
    }
    for (const name of Object.keys(m)) {
      if (COMPUTED.includes(name)) errors.push(`${at}: ${name} は計算値。データに入れず src/calc.ts で出す`);
      else if (!(name in FIELDS)) errors.push(`${at}: ${name} は未定義の項目（追加は実装側で行う）`);
    }
    if (ids.has(m.id)) errors.push(`${at}: id が重複している`);
    ids.add(m.id);
    if (isDate(m.checkedAt) && isDate(data.updatedAt) && m.checkedAt > data.updatedAt) errors.push(`${at}: checkedAt が updatedAt より新しい`);
    if (isYen(m.priceJpy) && isNonNegInt(m.shippingJpy) && isYen(m.totalJpy) && m.totalJpy !== m.priceJpy + m.shippingJpy)
      errors.push(`${at}: totalJpy は priceJpy + shippingJpy にする`);
    if (isAmazon(m.url) || isAmazon(m.affiliateUrl)) errors.push(`${at}: Amazon の価格は載せない（リンクのみ可）`);
    if (isFilled(m.affiliateUrl) !== isFilled(m.affiliateNetwork)) errors.push(`${at}: affiliateUrl と affiliateNetwork は両方そろえる`);
    if (m.platform === "nvidia" && m.kind === "mac") errors.push(`${at}: kind と platform が合わない`);
    if (m.platform === "mac" && m.kind !== "mac") errors.push(`${at}: kind と platform が合わない`);
    if (Array.isArray(m.measured))
      m.measured.forEach((x, j) => {
        if (!isObject(x) || !BAND_IDS.includes(x.band) || !isFilled(x.tokS) || !isUrl(x.source) || !isFilled(x.condition))
          errors.push(`${at}: measured ${j + 1} は { band, tokS, source(URL), condition } にする`);
      });

    // 載せない基準: 画面で扱う帯（14B・32B・70B）のどれでも × のみ
    if (PLATFORMS.includes(m.platform) && isPositive(m.memoryGB) && isPositive(m.bandwidthGBs)) {
      const ev = evaluate({ platform: m.platform, memoryGB: m.memoryGB, bandwidthGBs: m.bandwidthGBs, speedClass: m.speedClass ?? null });
      if (ev.bands.filter((b) => SHOWN_BAND_IDS.includes(b.band.id)).every((b) => b.judgement.rank === "×"))
        errors.push(`${at}: 14B・32B・70Bのどの帯でも実用外（×）なので載せない`);
    }
  });
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? "public/data/machines.json";
  let errors;
  try {
    errors = checkData(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    errors = [`${file} を読めない: ${e.message}`];
  }
  if (errors.length) {
    console.error(`データの検査で ${errors.length} 件の問題が見つかりました。\n- ${errors.join("\n- ")}`);
    process.exit(1);
  }
  console.log("データの検査: 問題なし");
}
