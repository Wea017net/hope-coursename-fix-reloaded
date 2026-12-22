(() => {
    const COURSE_CODE_PATTERN = /^\d{4}-.+/
    const COURSE_LINK_SELECTOR = 'a[href*="/course/view.php"]'
    const ORIGINAL_TEXT_KEY = 'hopeOriginalText'
    const courseNames = new Map()
    let settings = {}
    let originalTitle = null
    let replacedTitle = null

    function replacePageTitle () {
        if (!settings.courseNames) return

        for (const [courseCode, courseName] of courseNames) {
            const titlePrefix = `${courseCode}:`

            if (document.title.startsWith(titlePrefix)) {
                originalTitle = document.title
                document.title = courseName + document.title.slice(courseCode.length)
                replacedTitle = document.title
                return
            }
        }
    }

    function restoreCourseCodes () {
        for (const link of document.querySelectorAll(`[data-hope-original-text]`)) {
            link.textContent = link.dataset[ORIGINAL_TEXT_KEY]
            delete link.dataset[ORIGINAL_TEXT_KEY]
        }

        if (originalTitle !== null && document.title === replacedTitle) {
            document.title = originalTitle
        }
        originalTitle = replacedTitle = null
    }

    function replaceCourseCodes (root = document) {
        const courseLinks = []

        if (root.matches?.(COURSE_LINK_SELECTOR)) courseLinks.push(root)
        if (root.querySelectorAll) {
            courseLinks.push(...root.querySelectorAll(COURSE_LINK_SELECTOR))
        }

        for (const link of courseLinks) {
            const displayedName = link.textContent.trim()
            const courseName = link.getAttribute('title')?.trim()

            if (settings.courseNames && COURSE_CODE_PATTERN.test(displayedName) && courseName) {
                courseNames.set(displayedName, courseName)
                link.dataset[ORIGINAL_TEXT_KEY] = displayedName
                link.textContent = courseName
                replacePageTitle()
            }
        }
    }

    function processNode (root) {
        replaceCourseCodes(root)
    }

    function applySettings (newSettings) {
        const previous = settings
        settings = newSettings

        if (previous.courseNames && !settings.courseNames) restoreCourseCodes()

        processNode(document)
        replacePageTitle()
    }

    // ポップアップで設定が変わったら、ページを再読み込みせずに反映する
    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return

        if (changes[HOPE_SETTINGS.storageKey]) {
            HOPE_SETTINGS.load().then(applySettings)
        }
    })

    HOPE_SETTINGS.load().then(applySettings)

    const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
            processNode(mutation.target)

            for (const addedNode of mutation.addedNodes) {
                processNode(addedNode)
            }

            replacePageTitle()
        }
    })

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    })
})()
