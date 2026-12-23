(async () => {
    const container = document.getElementById('features')
    const settings = await HOPE_SETTINGS.load()
    const { [HOPE_SETTINGS.bulkCountKey]: bulkCount } = await chrome.storage.local.get(HOPE_SETTINGS.bulkCountKey)

    const masterToggle = document.getElementById('master-toggle')
    const masterStatus = document.getElementById('master-status')

    // 全体が無効のあいだは各機能の操作を止める。各スイッチの状態は変えない
    function renderMaster () {
        const enabled = settings[HOPE_SETTINGS.masterKey]
        masterToggle.checked = enabled
        masterStatus.textContent = enabled ? '有効' : '無効'
        container.disabled = !enabled
    }

    masterToggle.addEventListener('change', async () => {
        settings[HOPE_SETTINGS.masterKey] = masterToggle.checked
        renderMaster()
        await HOPE_SETTINGS.save(settings)
    })

    renderMaster()

    const HOPE_ORIGIN = 'https://hope.fun.ac.jp/'
    const message = { type: 'fetchAllCourseUrls' }

    // 拡張機能を読み込み直す前から開いていたタブには、新しいスクリプトが入っていない。
    // 受け取り手がいなければスクリプトを入れ直してから、もう一度頼む
    async function requestBulkFetch (tabId) {
        try {
            return await chrome.tabs.sendMessage(tabId, message)
        } catch (error) {
            if (!error.message.includes('Receiving end does not exist')) throw error

            await chrome.scripting.executeScript({
                target: { tabId },
                files: ['settings.js', 'content.js']
            })
            return await chrome.tabs.sendMessage(tabId, message)
        }
    }

    // 開いている HOPE のタブで、API によるコース一覧の一括取得を実行する
    function createBulkFetchAction () {
        const action = document.createElement('div')
        action.className = 'feature-action'

        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = '一括取得'

        const status = document.createElement('span')
        status.className = 'action-status'
        status.textContent = bulkCount === undefined
            ? '受講中のコースをまとめて記録します'
            : `取得済み: ${bulkCount} 件`

        button.addEventListener('click', async () => {
            button.disabled = true
            status.className = 'action-status'
            status.textContent = '取得中…'

            try {
                const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
                if (!tab?.url?.startsWith(HOPE_ORIGIN)) {
                    throw new Error('HOPE のページを開いた状態で押してください')
                }

                const response = await requestBulkFetch(tab.id)
                if (!response?.ok) throw new Error(response?.error ?? '取得に失敗しました')

                status.classList.add('success')
                status.textContent = `${response.count} 件のコースを記録しました`
            } catch (error) {
                status.classList.add('error')
                status.textContent = error.message
            } finally {
                button.disabled = false
            }
        })

        action.append(button, status)
        return action
    }

    for (const feature of HOPE_SETTINGS.features) {
        const block = document.createElement('div')
        block.className = 'feature'

        const label = document.createElement('label')
        label.className = 'feature-main'

        const text = document.createElement('div')
        text.className = 'feature-text'

        const title = document.createElement('span')
        title.className = 'feature-label'
        title.textContent = feature.label

        const description = document.createElement('span')
        description.className = 'feature-description'
        description.textContent = feature.description

        text.append(title, description)

        const toggle = document.createElement('input')
        toggle.type = 'checkbox'
        toggle.className = 'switch'
        toggle.checked = settings[feature.id]
        toggle.addEventListener('change', async () => {
            settings[feature.id] = toggle.checked
            await HOPE_SETTINGS.save(settings)
        })

        label.append(text, toggle)
        block.append(label)

        if (feature.id === 'timelineLinks') block.append(createBulkFetchAction())

        container.append(block)
    }
})()
