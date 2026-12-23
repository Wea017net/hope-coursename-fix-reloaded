(async () => {
    const container = document.getElementById('features')
    const settings = await HOPE_SETTINGS.load()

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

        container.append(block)
    }
})()
