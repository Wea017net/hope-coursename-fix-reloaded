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

    const TIMELINE_TIME_SELECTOR = '.timeline-name > small'
    const TIMELINE_DATE_SELECTOR = '[data-region="event-list-content-date"]'
    const REMAINING_CLASS = 'hope-remaining-time'
    const REMAINING_FLAG = 'hopeRemainingTime'
    const remainingTimes = new Set()

    function parseDateHeading (dateElement) {
        const match = dateElement.textContent.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
        if (match) return { year: +match[1], month: +match[2], day: +match[3] }

        const timestamp = Number(dateElement.dataset.timestamp)
        if (!timestamp) return null

        const date = new Date(timestamp * 1000)
        return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
    }

    function parseTime (text) {
        const match = text.match(/(\d{1,2}):(\d{2})\s*(AM|PM|午前|午後)?/i)
        if (!match) return null

        let hours = Number(match[1])
        const minutes = Number(match[2])
        const meridiem = match[3]?.toUpperCase()

        if ((meridiem === 'PM' || meridiem === '午後') && hours < 12) hours += 12
        if ((meridiem === 'AM' || meridiem === '午前') && hours === 12) hours = 0

        return { hours, minutes }
    }

    const DATE_TEXT_PATTERN = /\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日/

    // data-region が無い場合は、祖先をたどって直前にある日付見出しを探す
    function findDateElementByText (timeElement) {
        for (let node = timeElement; node && node !== document.body; node = node.parentElement) {
            for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
                if (DATE_TEXT_PATTERN.test(sibling.textContent)) {
                    const headings = sibling.querySelectorAll('h1, h2, h3, h4, h5, h6')
                    const dated = [...headings].filter(h => DATE_TEXT_PATTERN.test(h.textContent))
                    return dated.at(-1) ?? sibling
                }
            }
        }

        return null
    }

    function findDateElement (timeElement) {
        return findDateElementByRegion(timeElement) ?? findDateElementByText(timeElement)
    }

    function findDateElementByRegion (timeElement) {
        let found = null

        for (const dateElement of document.querySelectorAll(TIMELINE_DATE_SELECTOR)) {
            const position = dateElement.compareDocumentPosition(timeElement)
            if (position & Node.DOCUMENT_POSITION_FOLLOWING) found = dateElement
            else break
        }

        return found
    }

    function formatRemaining (deadline) {
        const remainingSeconds = Math.ceil((deadline - Date.now()) / 1000)
        if (remainingSeconds <= 0) return { text: '期限切れ', urgent: true }

        if (remainingSeconds < 3600) {
            const minutes = Math.floor(remainingSeconds / 60)
            const seconds = remainingSeconds % 60
            return { text: `あと ${minutes} 分 ${seconds} 秒`, urgent: true }
        }

        const remainingMinutes = Math.ceil(remainingSeconds / 60)
        const days = Math.floor(remainingMinutes / 1440)
        const hours = Math.floor(remainingMinutes % 1440 / 60)
        const minutes = remainingMinutes % 60

        const text = days > 0
            ? `あと ${days} 日 ${hours} 時間`
            : `あと ${hours} 時間 ${minutes} 分`

        return { text, urgent: false }
    }

    function updateRemainingTime (element) {
        if (!element.isConnected) {
            remainingTimes.delete(element)
            return
        }

        const { text, urgent } = formatRemaining(Number(element.dataset.deadline))
        if (element.textContent !== text) element.textContent = text
        element.classList.toggle('text-danger', urgent)
        alignTimeColumn(element)
    }

    // 残り時間の文字数でアイコンの位置がずれないよう、表示中で一番長い残り時間に
    // 合わせて時刻欄の幅をそろえる
    const alignStyle = document.createElement('style')
    alignStyle.textContent = `
        .timeline-name > small[data-hope-remaining-time] {
            flex-shrink: 0;
            font-variant-numeric: tabular-nums;
        }
        .${REMAINING_CLASS} {
            width: max-content;
            margin-left: auto;
        }
    `
    const widthStyle = document.createElement('style')
    document.documentElement.append(alignStyle, widthStyle)
    let timeColumnWidth = 0

    function alignTimeColumn (element) {
        const width = Math.ceil(element.getBoundingClientRect().width)
        if (width <= timeColumnWidth) return

        timeColumnWidth = width
        widthStyle.textContent =
            `.timeline-name > small[data-hope-remaining-time] { min-width: ${width}px; }`
    }

    function addRemainingTime (timeElement) {
        if (timeElement.dataset[REMAINING_FLAG]) return

        const time = parseTime(timeElement.textContent)
        const dateElement = findDateElement(timeElement)
        const date = dateElement && parseDateHeading(dateElement)
        if (!time || !date) return

        const deadline = new Date(date.year, date.month - 1, date.day, time.hours, time.minutes)

        const remaining = document.createElement('span')
        remaining.className = `${REMAINING_CLASS} d-block`
        remaining.dataset.deadline = String(deadline.getTime())

        timeElement.dataset[REMAINING_FLAG] = 'true'
        timeElement.append(remaining)
        remainingTimes.add(remaining)
        updateRemainingTime(remaining)
    }

    function removeRemainingTimes () {
        for (const element of document.querySelectorAll(`.${REMAINING_CLASS}`)) {
            delete element.parentElement?.dataset[REMAINING_FLAG]
            element.remove()
        }
        remainingTimes.clear()
        timeColumnWidth = 0
        widthStyle.textContent = ''
    }

    function addRemainingTimes (root = document) {
        if (!settings.remainingTime) return

        const timeElements = []

        if (root.matches?.(TIMELINE_TIME_SELECTOR)) timeElements.push(root)
        if (root.querySelectorAll) {
            timeElements.push(...root.querySelectorAll(TIMELINE_TIME_SELECTOR))
        }

        for (const timeElement of timeElements) addRemainingTime(timeElement)
    }

    setInterval(() => {
        for (const element of remainingTimes) updateRemainingTime(element)
    }, 1000)

    function processNode (root) {
        if (!settings.enabled) return

        replaceCourseCodes(root)
        linkTimelineCourses(root)
        addRemainingTimes(root)
    }

    function applySettings (newSettings) {
        const previous = settings
        settings = HOPE_SETTINGS.resolve(newSettings)

        if (previous.courseNames && !settings.courseNames) restoreCourseCodes()
        if (previous.timelineLinks && !settings.timelineLinks) unlinkTimelineCourses()
        if (previous.remainingTime && !settings.remainingTime) removeRemainingTimes()

        processNode(document)
        replacePageTitle()

        // 読み込み時と、無効から有効に切り替えたとき
        if (!previous.enabled && settings.enabled) recordCurrentCourse()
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
