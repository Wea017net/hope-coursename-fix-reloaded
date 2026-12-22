# Hopeful

公立はこだて未来大学の Moodle システム「HOPE」を使いやすくする Chrome 拡張機能です。コースコードを読みやすいコース名へ置き換えるほか、タイムラインのリンク化や残り時間の表示に対応しています。

> 旧名: HOPE CourseNameFix Reloaded
>
> 個人が開発した非公式の拡張機能であり、公立はこだて未来大学とは関係ありません。

<table>
  <tr>
    <td align="center">
      <img src="https://github.com/Wea017net/.github/blob/main/hope-coursename-fix-reloaded/resources/before.png?raw=true" height="240" alt="before">
    </td>
    <td align="center">
      <img src="https://github.com/Wea017net/.github/blob/main/hope-coursename-fix-reloaded/resources/after.png?raw=true" height="240" alt="after">
    </td>
  </tr>
  <tr>
    <td align="center"><b>Before</b></td>
    <td align="center"><b>After</b></td>
  </tr>
</table>

## 機能

- パンくずリストなどに表示される `20XX-10XXXXXXX` 形式のコースコードを正式なコース名へ置換
- タブに表示されるページタイトルもコース名へ置換
- assign、page、forum、questionnaire を含む HOPE 内の全ページに対応
- ダッシュボードのタイムラインに表示されるコース名を、コースページへのリンクに置換（一度開いたことのあるコース、またはメニューの「一括取得」で記録したコース）
- タイムラインの期限時刻の下に「あと n 時間 n 分」などの残り時間を表示し、自動で更新（1 時間を切ると秒単位・赤字）
- Moodle が動的に追加した表示にも自動で対応
- 拡張機能アイコンをクリックして開くメニューから、各機能を個別にオン／オフ（開いている HOPE のページにすぐ反映）
- メニュー上部のスイッチで、各機能の設定を保持したまま拡張機能全体を有効／無効に切り替え

コース名には、HOPE がコースリンクの `title` 属性へ設定している値を使用します。タイムラインのリンク先には、コースページを開いたときに記録したコース名と URL を使います。メニューの「一括取得」を押したときだけ、HOPE 自身の API（受講中コース一覧）からまとめて取得します。記録はブラウザー内（`chrome.storage.local`）にだけ保存します。HOPE 以外の外部サーバーへの通信や、コース名一覧の同梱は行いません。

## インストール

https://github.com/Wea017net/hope-coursename-fix-reloaded/releases/download/1.0.0/hope-coursename-fix-reloaded.zip

1. 上記のリンクをクリックして最新のリリースをダウンロードして展開するか、`git clone` します。
2. Chrome で `chrome://extensions/` を開きます。
3. 右上の「デベロッパー モード」を有効にします。
4. 「パッケージ化されていない拡張機能を読み込む」を選択します。
5. このリポジトリのフォルダーを指定します。

更新後は `chrome://extensions/` で拡張機能の再読み込みボタンを押し、HOPE のページも再読み込みしてください。

## プライバシー

この拡張機能は、閲覧中の HOPE ページに含まれる情報だけを使用します。閲覧情報や個人情報を外部へ送信しません。

## 謝辞

本プロジェクトは、[Better-HOPE/hope-coursename-fix](https://github.com/Better-HOPE/hope-coursename-fix) のアイデアを基に、現在の HOPE に対応するよう再実装したものです。元プロジェクトの開発者に感謝します。

## ライセンス

[MIT License](LICENSE)
