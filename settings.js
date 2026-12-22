// content.js とポップアップで共有する、機能のオン／オフ設定の定義
// スクリプトを入れ直したときに宣言が重複しないよう、const ではなくグローバルに代入する
globalThis.HOPE_SETTINGS = {
    storageKey: 'settings',
    // 拡張機能全体の有効／無効。各機能の設定とは別に保存する
    masterKey: 'enabled',
    // 最後に「一括取得」したコースの件数の保存先
    bulkCountKey: 'bulkFetchedCount',
    features: [
        {
            id: 'courseNames',
            label: 'コースコードをコース名に置換',
            description: 'パンくずリストやタブのタイトルに表示される「20XX-10XXXXXXX」をコース名にします。'
        },
        {
            id: 'timelineLinks',
            label: 'タイムラインのコース名をリンクにする',
            description: '一度開いたことのあるコースを、ダッシュボードのタイムラインからコースページへ移動できるようにします。「一括取得」で受講中のコースをまとめて記録することもできます。'
        },
        {
            id: 'remainingTime',
            label: '期限までの残り時間を表示',
            description: 'タイムラインの期限時刻の下に「あと n 時間 n 分」を表示します。'
        }
    ],

    async load () {
        const defaults = { [this.masterKey]: true }
        for (const feature of this.features) defaults[feature.id] = true

        try {
            const { [this.storageKey]: saved } = await chrome.storage.local.get(this.storageKey)
            return { ...defaults, ...saved }
        } catch {
            return defaults
        }
    },

    async save (settings) {
        await chrome.storage.local.set({ [this.storageKey]: settings })
    },

    // 実際に働かせる設定を返す。全体が無効なら、保存した設定は変えずに全機能をオフとして扱う
    resolve (settings) {
        if (settings[this.masterKey]) return settings

        const resolved = { ...settings }
        for (const feature of this.features) resolved[feature.id] = false
        return resolved
    }
}
