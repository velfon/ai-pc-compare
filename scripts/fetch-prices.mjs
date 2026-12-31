// 商品ページの価格・在庫を取得して、machines.json との差を報告する。データは書き換えない。
// 使い方: node scripts/fetch-prices.mjs [ファイル]
// 自動で読めるのは取得を確認できた店だけ（Apple公式・イオシス）。ほかは「未確認」として人が商品ページで確かめる。
// 報告は判断の材料。反映するかどうか、売り切れか読めないだけかの判断は人（Muse）が行う。
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "public/data/machines.json";
const data = JSON.parse(readFileSync(file, "utf8"));
const UA = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
const yen = (n) => (n === null || n === undefined ? "?" : `${n.toLocaleString("ja-JP")}円`);

const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");

// Apple公式: 構成ページの JSON-LD（Offer の price と送料）
function readApple(html) {
  const m = /"offers":\[\{"@type":"Offer","priceCurrency":"JPY","price":(\d+)[\s\S]*?"shippingRate":\{"@type":"MonetaryAmount","value":(\d+)/.exec(html);
  if (!m) return null;
  return { priceJpy: Number(m[1]), shippingJpy: Number(m[2]), stock: "（在庫は商品ページで確認）" };
}

// イオシス: 商品番号・在庫数・付属品・価格・保証。送料は「基本640円＋パソコン330円」の表示がある場合だけ 970円とする
function readIosys(html) {
  const t = text(html);
  const m = /(中古.ランク).{0,80}?(当社\S*保証).{0,30}?商品番号 (\d+) 在庫数 (\d+) 付属品 (\S+).{0,40}?([\d,]+) 円 （税込）/.exec(t);
  if (!m) return null;
  const shipping = t.includes("送料640円") && t.includes("別途330円") ? 970 : null;
  return {
    priceJpy: Number(m[6].replace(/,/g, "")),
    shippingJpy: shipping,
    stock: `在庫数 ${m[4]}・${m[1]}・付属品 ${m[5]}・${m[2]}`,
    soldOut: !t.includes("カートに入れる"),
  };
}

const READERS = [
  { host: "www.apple.com", read: readApple },
  { host: "iosys.co.jp", read: readIosys },
];

let attention = 0;
for (const m of data.machines) {
  const host = new URL(m.url).hostname;
  const reader = READERS.find((r) => r.host === host);
  const head = `${m.id}（データ: 総額 ${yen(m.totalJpy)}、確認日 ${m.checkedAt}）`;
  if (!reader) {
    console.log(`- ${head}\n    未確認: この店は自動取得の対象外。商品ページで確かめる → ${m.url}`);
    attention++;
    continue;
  }
  let got = null;
  let failure = "";
  try {
    const res = await fetch(m.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) failure = `HTTP ${res.status}`;
    else got = reader.read(await res.text());
  } catch (e) {
    failure = e.message;
  }
  if (!got) {
    console.log(`- ${head}\n    読めない（${failure || "ページの形が想定と違う"}）。売り切れと断定しない。商品ページで確かめる → ${m.url}`);
    attention++;
    continue;
  }
  const total = got.shippingJpy === null ? null : got.priceJpy + got.shippingJpy;
  const diffs = [];
  if (got.priceJpy !== m.priceJpy) diffs.push(`本体 ${yen(m.priceJpy)} → ${yen(got.priceJpy)}`);
  if (got.shippingJpy === null) diffs.push("送料を読めない（商品ページで確認）");
  else if (got.shippingJpy !== m.shippingJpy) diffs.push(`送料 ${yen(m.shippingJpy)} → ${yen(got.shippingJpy)}`);
  if (got.soldOut) diffs.push("「カートに入れる」が見当たらない（売り切れの可能性。商品ページで確認）");
  if (diffs.length) attention++;
  console.log(
    `- ${head}\n    取得: 本体 ${yen(got.priceJpy)}・送料 ${yen(got.shippingJpy)}・総額 ${yen(total)}・${got.stock}\n    ${diffs.length ? `差あり: ${diffs.join("／")}` : "差なし"}`,
  );
}
console.log(`\n要確認 ${attention} 件。このスクリプトはデータを書き換えません。`);
