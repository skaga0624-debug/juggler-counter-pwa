# juggler-counter-pwa

ジャグラー実戦用の片手タップ小役カウンター＆リアルタイム設定判別 PWA（完全静的・外部CDN依存なし・GitHub Pages公開向け）。

## 主な機能
- 1日複数台管理（`1台目` / `2台目` / `＋台移動`）・後ヅモ対応（個人G / 開始BB・RB）
- 下部親指ゾーン：超特大「ぶどう +1」・機種別「非重複チェリー +1」・任意「ピエロ/ベル」・ボーナス4種＋レア・`1つ戻す(Undo)`
- ボーナス入力テンキーモーダル（当選時総G数・ハマりG数履歴／スキップして+1）
- 投資・回収・収支（現金 `+1k/+5k/+10k` ⇄ 貯メダル `+46/+50`、交換率プリセット、逆算ぶどう参考値）
- ガリぞう氏確定値9機種のリアルタイムベイズ設定推測（総合／個人切替）
- Gemini相談用ワンタップコピー（途中相談／稼働終了ログ）
- `localStorage` 自動永続化・JSON書き出し・画面スリープ防止（Wake Lock API）

## ローカル起動・テスト
```bash
cd /Users/kagashouhei/AntiGravity/slot-analytics/juggler-counter-pwa
node --test tests/calc.test.mjs
python3 -m http.server 8080
```

## GitHub Pages 公開手順
```bash
cd /Users/kagashouhei/AntiGravity/slot-analytics/juggler-counter-pwa
git init -b main
git add .
git commit -m "feat: initial juggler-counter-pwa MVP"
gh repo create juggler-counter-pwa --public --source=. --remote=origin --push
gh api -X POST repos/<owner>/juggler-counter-pwa/pages -f source='{"branch":"main","path":"/"}'
```
公開後、iPhone Safari で `https://<owner>.github.io/juggler-counter-pwa/` を開き、「共有 → ホーム画面に追加」でアプリ化できます。
