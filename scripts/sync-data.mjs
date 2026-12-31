// 公開中の machines.json を取り込む。使い方: node scripts/sync-data.mjs [取得元のURL]
// - 価格・在庫は公開中のもの（Muse の日次更新）が正本。機種の顔ぶれも公開中に合わせる。
// - 機種ごとに checkedAt の新しい方を採る（手元で確認した更新を、古い公開データで戻さないため）。同じ日なら公開中。
// - 実装側が持つ項目（formulaVersion、affiliateUrl、affiliateNetwork）は手元（main）の値を使う。
import { readFileSync, writeFileSync } from "node:fs";
import { checkData } from "./check-data.mjs";

const FILE = "public/data/machines.json";
const source = process.argv[2] ?? "https://ai-pc.lovenf.org/data/machines.json";
const stop = (message) => {
  console.error(`公開を止めました。${message}`);
  process.exit(1);
};

let live;
try {
  const url = new URL(source);
  url.searchParams.set("t", String(Date.now())); // 古いキャッシュを避ける
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  live = await res.json();
} catch (e) {
  stop(`公開中の価格データ（${source}）を取得できません: ${e.message}`);
}
if (!Array.isArray(live?.machines)) stop("公開中の価格データの形が違います（machines がない）。");

const local = JSON.parse(readFileSync(FILE, "utf8"));
const localById = new Map(local.machines.map((m) => [m.id, m]));
const liveIds = new Set(live.machines.map((m) => m.id));

const onlyLocal = local.machines.filter((m) => !liveIds.has(m.id)).map((m) => m.id);
if (onlyLocal.length) {
  stop(`手元にだけある機種があります（公開中に無い）: ${onlyLocal.join(", ")}。Muse が売り切れで外したのか、手元で追加したのかを確かめてください。`);
}

const AD_FIELDS = ["affiliateUrl", "affiliateNetwork"];
const usedLocal = [];
const machines = live.machines.map((liveMachine) => {
  const localMachine = localById.get(liveMachine.id);
  if (!localMachine) return liveMachine; // Muse が追加した機種
  const newerLocal = localMachine.checkedAt > liveMachine.checkedAt;
  if (newerLocal) usedLocal.push(liveMachine.id);
  const merged = { ...(newerLocal ? localMachine : liveMachine) };
  for (const name of AD_FIELDS) {
    if (localMachine[name] !== undefined) merged[name] = localMachine[name];
    else delete merged[name];
  }
  return merged;
});

const merged = {
  formulaVersion: local.formulaVersion,
  updatedAt: live.updatedAt > local.updatedAt ? live.updatedAt : local.updatedAt,
  machines,
};
const errors = checkData(merged);
if (errors.length) stop(`取り込んだ価格データに問題があります。\n- ${errors.join("\n- ")}`);

writeFileSync(FILE, `${JSON.stringify(merged, null, 2)}\n`);
console.log(
  `公開中の価格データ（${live.updatedAt}）を取り込みました。${usedLocal.length ? `手元の確認が新しい機種: ${usedLocal.join(", ")}` : ""}`,
);
