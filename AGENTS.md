# ai-pc-compare の作業ルール

Muse と Claude が共同で管理する（2026-12-31 決定。apple-deals と同じ分担）。**Muse は価格・在庫の更新と公開、Claude は画面・機能**を担当する。Muse の日次更新はまだ始まっていない（手順は `docs/muse-request.md`）。

## 正本

| 内容 | 正本 | 変える人 |
| --- | --- | --- |
| 価格・在庫（`public/data/machines.json` の価格・送料・総額・確認日・在庫・`priceStatus`） | 公開中の https://ai-pc.lovenf.org/data/machines.json | Muse |
| それ以外のすべて（`formulaVersion`、構成・帯域・`speedClass`、広告の設定、項目の追加を含む） | GitHub の `main` | Claude |

GitHub にある machines.json の価格は古いことがある。価格の確認には公開中のデータを使う。

## 実装（Claude）

1. 価格・在庫・確認日は変えない（本人が確認を頼んだ機種を除く。その場合も確認できた機種だけ `checkedAt` を更新する）。
2. 計算値（実効予算・判定・推定速度）はデータに入れない。係数を変えたら `FORMULA_VERSION` と `formulaVersion` を合わせる。
3. 仕様が変わったら `HANDOFF.md` を直す。日々の価格の記録は書かない。
4. `main` に入れてから `npm run deploy` で公開する。公開中の価格データは自動で取り込まれる（`sync-data`。機種ごとに確認日の新しい方を採る）。
5. Muse の更新時刻（決まったら `docs/muse-request.md` に書く）の前後は公開しない。

## 両方が守ること

- 検査で止まったら、検査を外したり別の方法で公開したりせず、理由を報告する。
- Amazon の価格は載せない。広告リンクがあるときは【PR】表記が自動で出る仕組みを壊さない（LinkSwitch のような自動変換は入れない）。
- リポジトリは公開されている。鍵、個人情報、非公開のリストを入れない。
