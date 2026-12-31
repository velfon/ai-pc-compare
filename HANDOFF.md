# HANDOFF — ai-pc-compare

ローカルLLMが動くパソコンの価格比較。モデルサイズ帯（14B/32B/70B）ごとに「その帯が安心して動く最安（新品）」を主役に、GPU搭載PC・Mac・ミニPCを送料込み総額で比べる。apple-deals の型を応用。仕様の正本は `/tmp/ai-pc-compare-spec.md`（2026-12-28）、その後の決定は `docs/decision-brief-2026-12-31.md` 末尾の「決定と実施」。

- 公開: https://ai-pc.lovenf.org/ （https://ai-pc-compare.lovenf.workers.dev/ も残す。canonical は独自ドメイン）／ GitHub: velfon/ai-pc-compare（公開）
- 分担: Muse が価格・在庫の更新と公開、Claude が画面・機能（`AGENTS.md`、手順書 `docs/muse-request.md`）。**Muse の日次更新はまだ始まっていない**
- Cloudflare Workers の静的アセットのみ（Worker スクリプトなし）

## 構成の要点

```
src/calc.ts             式と係数表（必要メモリ・実効予算・◎○△×判定・速度推定）。FORMULA_VERSION を持つ
                        BANDS は8Bを含む4帯（式の検査用）、画面で扱う帯は SHOWN_BANDS（14B/32B/70B）
src/machines.ts         データの型、主役の選び方（pickHero: 新品から主役、新品○と中古は並記）、並び順
src/main.ts             帯の切り替え → 主役カード＋並記 → ほかの機種 → ×は折りたたみ。URL（?band=&sort=speed）
src/methodology.ts      方法論ページの表を calc.ts から生成（ページと計算がずれない）
index.html / methodology.html   トップと方法論（式・係数・出典・誤差・MoE未対応・prefill説明）
public/data/machines.json       機種データ。事実（価格・送料・構成・帯域）だけ。計算値は入れない
scripts/check-calc.mjs  式が仕様表を再現するか、公開実測5件が推定レンジに入るか、外挿クラスが±20%か
scripts/check-data.mjs  データ検査（計算値の混入、総額=本体+送料、Amazon不可、3帯とも×の機種不可、formulaVersion一致）
scripts/check-deploy.mjs 手元が origin/main と同じでなければ公開を止める（machines.json だけ例外）
scripts/sync-data.mjs   公開前に公開中の machines.json を取り込む（機種ごとに確認日の新しい方。formulaVersion・広告設定は main）
scripts/fetch-prices.mjs 価格の差を報告するだけ（Apple公式・イオシスのみ自動。ほかは「未確認」と出す）
```

- 主役 = 新品の◎で総額最安（±3%以内は推定速度の速い方）。主役より安い新品の○は「余裕は小さいが、もっと安く動く」、主役より安い中古・整備済み（保証90日以上）の◎/○は「中古ならもっと安い」として並記。
- 速度レンジ: 校正済み ±15%、中古M1 Max・Ryzen AI Max・外挿の Mac 4クラスは ±20%。
- 広告: `affiliateUrl`＋`affiliateNetwork` を入れると【PR】表記・`rel="sponsored"`・広告の一覧が自動で出る。LinkSwitch は入れない。いまは広告なし。
- 検査スクリプトは Node の型除去で `src/calc.ts` を直接読む（Node 22.18 以上。CI は Node 24）。

## 今回決めたこと（2026-12-31、判断材料の推奨を本人が一括承認）

- 主役は新品から（中古は並記）。主役: 14B=Mac mini M6 32GB 311,800円、32B=MS-S1 MAX 64GB 460,799円、70B=Mac Studio M5 Ultra 949,800円。中古M1 Max 240,770円は3帯とも並記。
- MoE帯は入れない（方法論に注記）。prefill は説明のみ。Mac実効係数は保守側のまま、二重割引も現状維持。
- 外挿の Mac 4クラスのレンジを ±20% に（FORMULA_VERSION 2026-12-31.1）。
- 日次更新は apple-deals 型。独自ドメイン ai-pc.lovenf.org。アフィリエイトは個別リンク方式（申請は本人）。
- Mac実測（このMac 1台）: macOS 27.3.1・M1・16GB で `recommendedMaxWorkingSetSize` は搭載量の74.0%（係数は2/3のまま。1台の値では変えない）。
- イオシス M1 Max は 12-31 に再確認（価格・送料・在庫8・3ヶ月保証とも同じ）→ `checkedAt` を 12-31 に。ほかの機種の確認日は 12-28 のまま（Apple 4機種は `npm run prices` で価格の一致を見たが、在庫は確認していないので日付は変えていない）。

## 未解決点

- **通常の `npm run deploy` は、この Mac では未確認**。初回公開（2026-12-31、b519836）では独自ドメインがまだ無かったため、同じ手順のまま取り込み元だけ workers.dev にして公開した（`node scripts/check-deploy.mjs && node scripts/sync-data.mjs https://ai-pc-compare.lovenf.workers.dev/data/machines.json && npm run check && npm run build && npx -y wrangler@latest deploy`）。その後この Mac は macOS の DNS 否定キャッシュ（mDNSResponder）で ai-pc.lovenf.org を引けず、sync-data で止まる（上流の DNS と 1.1.1.1 では解決し、サイトは応答している）。キャッシュが消えれば（再起動か `sudo killall -HUP mDNSResponder`）通常の `npm run deploy` が通るはず。次回の公開時に確認する。
- **本人の作業**: アフィリエイト申請（マウス＝バリューコマース、MINISFORUM＝公式のアフィリエイトページ）。提携後に商品リンクを Claude がデータに入れる。
- **たねたん側**: Muse の定期実行の設定（候補13:00ごろ）。始まるまで価格は日次更新されない。
- Mac実効係数の見直しには、32GB・64GB機の macOS 26/27 での実測が要る。
- 係数の二重割引（空文脈で校正、4K充填で推定）は、4K充填時の実測が無く判定できない。
- Mac Studio・現行Mac mini の係数は外挿（推測）。消費電力は全機種未確認。MS-S1 MAX の SSD 容量と128GB版の構成は未確認。

## 次にやること

1. Muse の日次更新が始まったら、最初の数回の公開結果を確認する（sync-data で手元の変更が戻らないか）。
2. アフィリエイト提携後、該当機種に `affiliateUrl`・`affiliateNetwork` を入れて公開し、【PR】表記を確認する。
3. Mac Studio M5 Max 128GB と RTX 5080 機の価格を確認して追加（追加は Muse と調整）。
4. 実測ベンチがある機種に `measured` を入れる（推定と並記、置き換えない）。

## コマンド

```
npm install
npm run dev      # 開発サーバー
npm run check    # 式と係数の検査 + データ検査
npm run build    # 型検査 + ビルド（dist/）
npm run prices   # 価格の差を報告（書き換えない）
npm run deploy   # main と一致を確認 → 公開中データの取り込み → check → build → wrangler deploy
```
