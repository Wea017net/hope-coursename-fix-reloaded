(() => {
    const COURSE_CODE_PATTERN = /^\d{4}-.+/
    const COURSE_LINK_SELECTOR = 'a[href*="/course/view.php"]'
    const TIMELINE_COURSE_SELECTOR = '.event-name-container small'
    const TIMELINE_SEPARATOR = '·'
    const LINKED_FLAG = 'hopeCourseLinked'
    const CACHE_KEY = 'visitedCourseUrls'
    const LEGACY_CACHE_KEY = 'courseUrls' // 以前の API 取得版が保存していたデータ
    const COURSE_LINK_CLASS = 'hope-course-link'
    const ORIGINAL_TEXT_KEY = 'hopeOriginalText'
    const courseNames = new Map()
    let settings = {}
    let originalTitle = null
    const courseUrls = new Map()
    const cacheLoaded = loadCachedCourseUrls()

    async function loadCachedCourseUrls () {
        try {
            await chrome.storage.local.remove(LEGACY_CACHE_KEY)
            const { [CACHE_KEY]: cached } = await chrome.storage.local.get(CACHE_KEY)
            for (const [name, url] of Object.entries(cached ?? {})) {
                registerCourseUrl(name, url)
            }
        } catch {}
    }

    function normalizeName (name) {
        return name.replace(/\s+/g, ' ').trim()
    }

    function registerCourseUrl (name, url) {
        const key = normalizeName(name)
        if (key && url && !courseUrls.has(key)) courseUrls.set(key, url)
    }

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

            if (courseName) registerCourseUrl(courseName, link.href)

            if (settings.courseNames && COURSE_CODE_PATTERN.test(displayedName) && courseName) {
                courseNames.set(displayedName, courseName)
                link.dataset[ORIGINAL_TEXT_KEY] = displayedName
                link.textContent = courseName
                replacePageTitle()
            }
        }
    }

    // コースページ (/course/view.php?id=N) を開いたときに、コース名と URL を記録する
    function getCurrentCourse () {
        if (location.pathname !== '/course/view.php') return null

        const id = new URLSearchParams(location.search).get('id')
        if (!id) return null

        const url = `${location.origin}/course/view.php?id=${id}`

        // パンくずリストなどにある、このコースへのリンクの title (正式なコース名) を優先する
        for (const link of document.querySelectorAll(COURSE_LINK_SELECTOR)) {
            const linkId = new URL(link.href).searchParams.get('id')
            const title = link.getAttribute('title')?.trim()
            if (linkId === id && title) return { name: title, url }
        }

        const heading = document.querySelector('.page-header-headings h1, #page-header h1')
        let name = heading?.textContent.trim()
        if (name && COURSE_CODE_PATTERN.test(name)) name = courseNames.get(name)
        if (!name) return null

        return { name, url }
    }

    async function recordCurrentCourse () {
        const course = getCurrentCourse()
        if (!course) return

        const name = normalizeName(course.name)
        courseUrls.set(name, course.url)

        try {
            const { [CACHE_KEY]: cached } = await chrome.storage.local.get(CACHE_KEY)
            if (cached?.[name] === course.url) return

            await chrome.storage.local.set({ [CACHE_KEY]: { ...cached, [name]: course.url } })
        } catch {}
    }

    // ポップアップの「一括取得」から呼ばれる: HOPE の API で受講中のコース一覧を取得して記録する
    function findSesskey () {
        const sesskeyInput = document.querySelector('input[name="sesskey"]')
        if (sesskeyInput?.value) return sesskeyInput.value

        for (const link of document.querySelectorAll('a[href*="sesskey="]')) {
            const sesskey = new URL(link.href).searchParams.get('sesskey')
            if (sesskey) return sesskey
        }

        for (const script of document.querySelectorAll('script:not([src])')) {
            const match = script.textContent.match(/"sesskey":"([^"]+)"/)
            if (match) return match[1]
        }

        return null
    }

    function decodeHtml (html) {
        const doc = new DOMParser().parseFromString(html, 'text/html')
        return doc.documentElement.textContent
    }

    async function fetchEnrolledCourses (sesskey, classification) {
        const methodname = 'core_course_get_enrolled_courses_by_timeline_classification'
        const response = await fetch(
            `/lib/ajax/service.php?sesskey=${encodeURIComponent(sesskey)}&info=${methodname}`,
            {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify([{
                    index: 0,
                    methodname,
                    args: { offset: 0, limit: 0, classification, sort: 'fullname' }
                }])
            }
        )
        const [result] = await response.json()

        if (!result || result.error) throw new Error('コース一覧を取得できませんでした')
        return result.data.courses
    }

    async function fetchAllCourseUrls () {
        const sesskey = findSesskey()
        if (!sesskey) throw new Error('ログイン情報が見つかりませんでした。HOPE にログインしたページで実行してください')

        let courses
        try {
            courses = await fetchEnrolledCourses(sesskey, 'allincludinghidden')
        } catch {
            courses = await fetchEnrolledCourses(sesskey, 'all')
        }

        const fetched = {}
        for (const course of courses) {
            const url = course.viewurl || `${location.origin}/course/view.php?id=${course.id}`
            for (const name of [course.fullnamedisplay, course.fullname]) {
                if (name) fetched[normalizeName(decodeHtml(name))] = url
            }
        }

        const { [CACHE_KEY]: cached } = await chrome.storage.local.get(CACHE_KEY)
        await chrome.storage.local.set({
            [CACHE_KEY]: { ...cached, ...fetched },
            [HOPE_SETTINGS.bulkCountKey]: courses.length
        })

        return courses.length
    }

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message?.type !== 'fetchAllCourseUrls') return

        fetchAllCourseUrls()
            .then(count => sendResponse({ ok: true, count }))
            .catch(error => sendResponse({ ok: false, error: error.message }))
        return true
    })

    function linkTimelineCourse (container) {
        if (container.dataset[LINKED_FLAG]) return true

        const text = container.textContent
        const separatorIndex = text.lastIndexOf(TIMELINE_SEPARATOR)
        if (separatorIndex < 0) return true

        const courseName = text.slice(separatorIndex + 1).trim()
        const url = courseUrls.get(normalizeName(courseName))
        if (!url) return false

        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
        let targetNode = null
        while (walker.nextNode()) {
            if (walker.currentNode.data.includes(courseName)) targetNode = walker.currentNode
        }
        if (!targetNode) return false

        const nameIndex = targetNode.data.lastIndexOf(courseName)
        const nameNode = targetNode.splitText(nameIndex)
        nameNode.splitText(courseName.length)

        const link = document.createElement('a')
        link.className = COURSE_LINK_CLASS
        link.href = url
        link.textContent = courseName
        nameNode.replaceWith(link)

        container.dataset[LINKED_FLAG] = 'true'
        return true
    }

    function unlinkTimelineCourses () {
        for (const link of document.querySelectorAll(`.${COURSE_LINK_CLASS}`)) {
            const container = link.parentElement
            link.replaceWith(link.textContent)
            container.normalize()
            delete container.dataset[LINKED_FLAG]
        }
    }

    function linkTimelineCourses (root = document) {
        if (!settings.timelineLinks) return

        const containers = []

        if (root.matches?.(TIMELINE_COURSE_SELECTOR)) containers.push(root)
        if (root.querySelectorAll) {
            containers.push(...root.querySelectorAll(TIMELINE_COURSE_SELECTOR))
        }

        const pending = containers.filter(container => !linkTimelineCourse(container))
        if (pending.length === 0) return

        // 記録済みのコースを読み込み終えてから、もう一度試す
        // (一度も開いていないコースはリンクにしない)
        cacheLoaded.then(() => {
            if (!settings.timelineLinks) return
            for (const container of pending) linkTimelineCourse(container)
        })
    }

    function processNode (root) {
        replaceCourseCodes(root)
        linkTimelineCourses(root)
    }

    function applySettings (newSettings) {
        const previous = settings
        settings = newSettings

        if (previous.courseNames && !settings.courseNames) restoreCourseCodes()
        if (previous.timelineLinks && !settings.timelineLinks) unlinkTimelineCourses()

        processNode(document)
        replacePageTitle()
    }

    // ポップアップで設定が変わったら、ページを再読み込みせずに反映する
    chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return

        if (changes[HOPE_SETTINGS.storageKey]) {
            HOPE_SETTINGS.load().then(applySettings)
        }

        // 一括取得や別タブで記録が増えたら、このページのタイムラインにも反映する
        if (changes[CACHE_KEY]) {
            for (const [name, url] of Object.entries(changes[CACHE_KEY].newValue ?? {})) {
                courseUrls.set(normalizeName(name), url)
            }
            linkTimelineCourses(document)
        }
    })

    HOPE_SETTINGS.load().then(loaded => {
        applySettings(loaded)
        recordCurrentCourse()
    })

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
