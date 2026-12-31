# Muse への依頼文（ai-pc-compare の日次更新）

本人が Muse に送る文。2026-12-31 の決定（判断材料の項目6・案A）による。**定期実行はまだ始まっていない**。実行時刻と定期実行の設定は、たねたん側で決める。

> ai-pc-compare の価格・在庫の日次更新をお願いします。分担は apple-deals と同じで、Muse が価格・在庫の確認と公開、Claude が画面・機能を担当します。
>
> **実行時刻の候補**: 毎日 13:00ごろ（日本時間）。apple-deals の更新（10:30ごろ、10:00〜11:30 は公開しない）と重ならない時間にしてください。
>
> **公開までの順番**（毎回この順で行う）
>
> 1. https://github.com/velfon/ai-pc-compare の `main` から、最新のファイル一式を取得する。前回の複製は使い回さない。
> 2. `public/data/machines.json` だけは、公開中の https://ai-pc.lovenf.org/data/machines.json で置き換える。GitHub にある価格は古いことがあるため。
> 3. `npm ci` のあと `npm run prices` を実行する。Apple公式とイオシスは、商品ページの価格・送料・在庫をデータと比べて差を報告する（データは書き換えない）。ほかの店は「未確認」と出るので、商品ページを開いて確かめる。
> 4. 確認した結果を `public/data/machines.json` に反映する（下の「変えてよい項目」だけ）。
> 5. `npm run check`、`npm run build` を順に実行し、通ったら `npm run deploy` で公開する。
>
> **変えてよい項目**: `priceJpy`、`shippingJpy`、`totalJpy`（＝本体＋送料）、`checkedAt`、`stock`、`stockNote`、`priceStatus`、全体の `updatedAt`。
>
> **変えない項目**: 構成（`cpu`・`systemMemory`・`ssd`・`gpu`・`memoryGB`）、`bandwidthGBs`、`speedClass`、`platform`、`configConfirmed`、`formulaVersion`、`affiliateUrl`・`affiliateNetwork`。項目の追加もしない。
>
> **計算値は入れない**: 実効予算・判定（◎○△×）・推定速度は、画面が式から出す。データに入れると `npm run check` で止まる。
>
> **判断の規則**
>
> - ページが読めない・表示がおかしいときは `priceStatus` を `"unconfirmed"` にする。**売り切れと断定しない**（主役からは自動で外れる）。
> - 中古が売り切れたら、その日のうちにその機種をデータから外す。
> - 在庫が1点のものは、`stockNote` に「在庫1点」と書く。
> - `checkedAt` は、その日に実際に価格と在庫を確認できた機種だけ新しくする。確認していない機種の日付は変えない。
> - 構成が基準（システムメモリ32GB・SSD 1TB）と違うことに気づいたら、直さずに知らせる（`configNote` は Claude が直す）。
> - 新しい機種を見つけたら、追加せずに知らせる。
> - Amazon の価格は載せない。
>
> **止まったとき・困ったとき**
>
> - 途中で失敗したら公開せず、どの手順で何が出たかを知らせてください。検査を外したり、別の方法で公開したりしないでください。
> - 画面や機能の変更が必要だと気づいたら、直さずに知らせてください。
>
> この手順がそちらの環境で実行できるか、できない場合はどこで止まるかを教えてください。
