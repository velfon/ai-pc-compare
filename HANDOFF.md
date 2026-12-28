# HANDOFF — ai-pc-compare

ローカルLLMが動くパソコンの価格比較。モデルサイズ帯（14B/32B/70B）ごとに「その帯が安心して動く最安」を主役に、GPU搭載PC・Mac・ミニPCを送料込み総額で比べる。apple-deals の型を応用。仕様の正本は `/tmp/ai-pc-compare-spec.md`（2026-12-28）。

- 公開: https://ai-pc-compare.lovenf.workers.dev/ ／ GitHub: velfon/ai-pc-compare（公開）
- Cloudflare Workers の静的アセットのみ（Worker スクリプトなし、独自ドメインなし）

## 構成の要点

```
src/calc.ts             式と係数表（必要メモリ・実効予算・◎○△×判定・速度推定）。FORMULA_VERSION を持つ
                        BANDS は8Bを含む4帯（式の検査用）、画面で扱う帯は SHOWN_BANDS（14B/32B/70B）
src/machines.ts         データの型、主役の選び方（pickHero）、並び順、主役の対象外理由（heroBlocker）
src/main.ts             帯の切り替え → 主役カード → ほかの機種 → ×は折りたたみ。状態は URL（?band=&sort=speed）
src/methodology.ts      方法論ページの表を calc.ts から生成（ページと計算がずれない）
index.html / methodology.html   トップと方法論（式・係数・出典・誤差）。vite.config.ts で2ページビルド
public/data/machines.json       機種データ。事実（価格・送料・構成・帯域）だけ。計算値は入れない
scripts/check-calc.mjs  式が仕様表を再現するか（±2%）と、公開実測5件が推定レンジに入るか
scripts/check-data.mjs  データ検査（計算値の混入、総額=本体+送料、Amazon不可、×のみの機種不可、formulaVersion一致）
scripts/check-deploy.mjs 手元が origin/main と同じでなければ公開を止める
```

- 検査スクリプトは Node の型除去で `src/calc.ts` を直接読む（Node 22.18 以上が必要。CI は Node 24）。
- 係数を変えたら `FORMULA_VERSION` を上げ、`machines.json` の `formulaVersion` も合わせる（検査で止まる）。全機種が自動で再計算される。
- 広告: `affiliateUrl` と `affiliateNetwork` を入れた機種があると、上部の【PR】表記・リンクの `rel="sponsored"`・フッター「広告について」の一覧が自動で出る。いまは広告なし（フッターに「広告はありません」と表示）。

## 今回決めたこと（2026-12-28）

- **8B帯を外した（ユーザー決定）**。帯ナビ・主役・方法論の帯説明・係数表の列・掲載基準（×のみは載せない）は14B/32B/70Bだけ。式・係数表と check-calc の仕様表照合には8Bを残している（`?band=8b` は14Bに戻る）。式の結果は変わらないので FORMULA_VERSION は据え置き。

- 掲載は商品ページで価格・送料・構成を確認できた11機種。企画案の価格と違ったものはページの表示を採用: マウス DG-A7G6T 499,800円（企画 319,800円）、ドスパラ XGR7M-R57T-GD 364,780円（企画 384,980円）、Mac mini M6 32GB/1TB 311,800円（企画 221,800円）、Mac mini M5 Pro 64GB/1TB 569,800円（企画 479,800円）。RTX 5070 機は「翌日出荷」表示（企画では在庫なし）。
- 入れなかった機種: ドスパラ XGR7M-R58-GD（RTX 5080、商品ページが見つからない）、Mac Studio M5 Max 128GB（標準構成になく価格未確認）、GMKtec EVO-X2（構成別価格が未確認）。
- MS-S1 MAX 128GB は、商品ページが128GB/192GB・CPU 2種をまとめており最安表示の構成を確認できないため `configConfirmed: false`（掲載するが主役にしない）。
- 主役: ◎の中で総額最安（±3%以内は推定速度の速い方）。○がそれより安ければ「余裕は小さいが、もっと安く動く」として並べる。◎が無い帯は○から。
- △は「KVをq8_0にすれば入る」「文脈4Kなら入る」の2条件だけを判定。MoEのCPU実行・Macの wired_limit 変更は扱わない（Dense 4帯のため）。
- 重みは式（総パラメータ×4.8944÷8）で出す。仕様表の重みは実ファイルの値で、32B/70Bは式が+1.6%大きい（安全側）。代表モデルのパラメータ数は公式（8.03/14.7/32.8/70.6B）。
- RTX 5070（12GB・672GB/s）は係数表にないので速度は「推定なし（係数未校正）」。MacBook Pro M6 は帯域が同じため Mac mini 170GB/s級の係数を使う。
- prefill（長文読込）は実測代表値が手元に無いので数値を出さず、方法論ページで説明のみ。
- 独自ドメインは付けていない（workers.dev のみ）。

## 未解決点

- 仕様書 §10 の判断待ち（MoE帯、prefill表示、中古M1 Maxの主役扱い、Mac係数、レンジ幅）。帯の範囲は14B/32B/70Bに決定済み。いまは中古M1 Maxが14B/32Bの主役。
- 係数は空文脈（tg128）の実測から校正されているのに、推定は文脈4K充填の読込量を使うため、やや二重に控えめな可能性。M4 Pro×32B の実測上端 13.5 は推定上端 13.3 をわずかに超える。
- Mac Studio・現行Mac mini の係数は外挿（推測）。
- 消費電力は未確認のため全機種空欄。MS-S1 MAX の SSD 容量は未確認。
- 価格の日次更新の担当と手順（apple-deals の Muse 分担に相当）が未定。
- 独自ドメイン（企画案: ai-pc.lovenf.org 等）とアフィリエイト（マウスはバリューコマース経由）を入れるかは未定。

## 次にやること

1. §10 の残りの判断を反映（特に14B/32B帯の中古主役）。
2. 価格の日次確認の手順書（docs/）と担当を決める。
3. Mac Studio M5 Max 128GB と RTX 5080 機の価格を確認して追加。
4. 実測ベンチがある機種に `measured` を入れる（推定と並記、置き換えない）。

## コマンド

```
npm install
npm run dev      # 開発サーバー
npm run check    # 式と係数の検査 + データ検査
npm run build    # 型検査 + ビルド（dist/）
npm run deploy   # main と一致を確認 → check → build → wrangler deploy
```
