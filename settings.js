// content.js とポップアップで共有する、機能のオン／オフ設定の定義
// スクリプトを入れ直したときに宣言が重複しないよう、const ではなくグローバルに代入する
globalThis.HOPE_SETTINGS = {
    storageKey: 'settings',
    features: [
        {
            id: 'courseNames',
            label: 'コースコードをコース名に置換',
            description: 'パンくずリストやタブのタイトルに表示される「20XX-10XXXXXXX」をコース名にします。'
        }
    ],

    async load () {
        const defaults = Object.fromEntries(this.features.map(feature => [feature.id, true]))

        try {
            const { [this.storageKey]: saved } = await chrome.storage.local.get(this.storageKey)
            return { ...defaults, ...saved }
        } catch {
            return defaults
        }
    },

    async save (settings) {
        await chrome.storage.local.set({ [this.storageKey]: settings })
    }
}
