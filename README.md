# 道の駅ピンバッジ帳

北海道の道の駅（128駅）のピンバッジ収集を、家族で1冊の帳面として記録するWebアプリです。

- デフォルメした北海道の地図に全駅のピン。行った駅は朱色、まだの駅は白
- 「済！」でハンコがドドン。日付指定・日付不明（前に行った）も登録できる
- 家族で共有：招待リンク＋あいことばで参加。だれかが押すと全員の地図にすぐ反映
- 履歴と復元：だれがいつ押したかが残り、まちがえて消しても「この前に戻す」で復元できる
- 電波の悪い道の駅でも押せる（電波が戻ったら同期）

## しくみ

| ファイル | 役割 |
|---|---|
| `index.html` | 画面（見た目） |
| `js/app.js` | 画面の動き |
| `js/store.js` | 保存先（Firebase / お試しモード）の切り替え |
| `js/stations.js` | 駅データ（公式の登録番号・駅名・市町村・地域・緯度経度の目安） |
| `js/firebase-config.js` | Firebaseの接続設定（`null` のときはお試しモード） |
| `firestore.rules` | Firestoreのセキュリティルール（Firebaseコンソールに貼る） |

### データの形（Firestore）

```
groups/{gid}                 帳面        { name, createdBy, createdAt }
groups/{gid}/keys/{sha256}   あいことば   （だれも読めない）
groups/{gid}/members/{uid}   メンバー     { nick, key, joinedAt }
groups/{gid}/stamps/{登録番号} 済         { date, by, at }
groups/{gid}/history/{id}    履歴（追記のみ）{ sid, name, before, after, kind, by, nick, at }
```

- ログインは匿名認証。メンバーだけが帳面を読み書きできる
- 参加には帳面ID（招待リンク）と正しいあいことばが必要
- 履歴は追記のみで、だれも変更・削除できない
- 駅IDは「北の道の駅」公式一覧の登録番号（欠番：10 足寄湖、15 まるせっぷ、33 フォーレスト276大滝）

## 駅データの出典

- 北の道の駅「道の駅一覧」 https://hokkaido-michinoeki.jp/ichiran/
- 国土交通省「道の駅」登録一覧 https://www.mlit.go.jp/road/Michi-no-Eki/list.html

緯度経度は住所・国道沿いからの目安です。

## メモ

「道の駅」の文字とシンボルマークは国土交通省の登録商標です。個人・家族での利用を前提にしています。一般公開・ストア配布するときは名称や使用申請を検討すること。
