/**
 * Імпорт статей блогу в CMS як ЧЕРНЕТКИ — через REST API Payload, з логіном користувача адмінки.
 * Скрипт запускають зі свого комп'ютера; на VPS нічого робити не треба.
 *
 *   Перевірка файлів (без мережі й логіну):
 *     IMPORT_DIR=../temp/articles DRY_RUN=1 npm run import:blog
 *   Імпорт:
 *     IMPORT_DIR=../temp/articles IMPORT_URL=https://agency.abect.com IMPORT_EMAIL=... IMPORT_PASSWORD=... npm run import:blog
 *   (без IMPORT_URL — локальний http://localhost:3000; DRY_RUN_OUT=<тека> — зберегти JSON статей для перегляду)
 *
 * Тека IMPORT_DIR: на кожну статтю файл `NN-<slug>.md` (обидві мови в одному файлі) і обкладинка
 * `NN-<slug>.jpg|png|webp`. Структура .md (заголовки розділів — як нижче, порядок довільний):
 *
 *   ## Технічні дані          - Слаг: `slug`   - Категорія: `slug категорії в CMS`
 *   ## SEO-метадані           ### Заголовок…, ### SEO-опис, ### Ключові слова, ### Alt банера,
 *                             ### Meta description (необов'язково, до 160 символів) —
 *                             у кожному рядки `- **UA:** …` і `- **EN:** …`
 *   ## Стаття — Українська    текст UA (Markdown)
 *   ## Article — English      текст EN (Markdown)
 *   Решта розділів (джерела, пост для соцмереж) не імпортується.
 *
 * Markdown → редактор Lexical: заголовки (найвищий рівень у тексті стає H2, наступний — H3…), абзаци,
 * списки, цитати, таблиці, **жирний**, *курсив*, `код`, [посилання](url).
 *
 * Поля статті: title / description — заголовок і SEO-опис; metaTitle — заголовок + « | ABECT», якщо
 * вміщається в 60 символів; metaDescription — з «### Meta description», а якщо його немає — перші речення
 * SEO-опису до 160 символів; metaKeywords —
 * ключові слова; обкладинка з alt UA; автор — той, хто залогінився; дата — момент імпорту;
 * status = draft. Стаття з таким slug уже є — пропускається (повторний запуск нічого не дублює).
 * Англійська версія додається, лише якщо її ще немає. Скрипт нічого не видаляє.
 * Публікує людина в адмінці після перевірки (і там же за потреби ставить дату публікації).
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const BASE = (process.env.IMPORT_URL || 'http://localhost:3000').replace(/\/$/, '')
const EMAIL = process.env.IMPORT_EMAIL || ''
const PASSWORD = process.env.IMPORT_PASSWORD || ''
const DIR = process.env.IMPORT_DIR ? path.resolve(process.env.IMPORT_DIR) : ''
const DRY_RUN = process.env.DRY_RUN === '1'
const DRY_RUN_OUT = process.env.DRY_RUN_OUT ? path.resolve(process.env.DRY_RUN_OUT) : ''

const META_TITLE_MAX = 60
const META_DESCRIPTION_MAX = 160
const BRAND = ' | ABECT'

// ---------------------------------------------------------------- Markdown → Lexical

type LexNode = Record<string, unknown>

// Формати тексту Lexical (бітова маска)
const BOLD = 1
const ITALIC = 2
const CODE = 16

const text = (value: string, format = 0): LexNode => ({
  type: 'text',
  text: value,
  format,
  detail: 0,
  mode: 'normal',
  style: '',
  version: 1,
})

const block = (type: string, children: LexNode[], extra: Record<string, unknown> = {}): LexNode => ({
  type,
  children,
  direction: 'ltr',
  format: '',
  indent: 0,
  version: 1,
  ...extra,
})

const paragraph = (children: LexNode[]) => block('paragraph', children, { textFormat: 0, textStyle: '' })

// Інлайн: [посилання](url), `код`, **жирний**, *курсив* (вкладення працює: **жирний з `кодом`**)
function inline(source: string, format = 0): LexNode[] {
  const nodes: LexNode[] = []
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*(.+?)\*\*|\*([^*\s][^*]*?)\*/g
  let last = 0
  for (const match of source.matchAll(pattern)) {
    if (match.index! > last) nodes.push(text(source.slice(last, match.index), format))
    if (match[1]) {
      nodes.push({
        ...block('link', inline(match[1], format), { version: 3 }),
        fields: { linkType: 'custom', newTab: !match[2].startsWith('/'), url: match[2] },
      })
    } else if (match[3]) nodes.push(text(match[3], format | CODE))
    else if (match[4]) nodes.push(...inline(match[4], format | BOLD))
    else if (match[5]) nodes.push(...inline(match[5], format | ITALIC))
    last = match.index! + match[0].length
  }
  if (last < source.length) nodes.push(text(source.slice(last), format))
  return nodes
}

const tableCells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())

function markdownToLexical(markdown: string) {
  const children: LexNode[] = []
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')

  // Найвищий рівень заголовка в тексті стає H2 (H1 сторінки — заголовок статті)
  const levels = lines.map((line) => /^(#{2,6})\s/.exec(line)?.[1].length).filter((n): n is number => !!n)
  const topLevel = levels.length ? Math.min(...levels) : 2

  let paragraphLines: string[] = []
  let list: { type: 'bullet' | 'number'; items: string[] } | null = null
  let table: string[][] | null = null
  let tableHasHeader = false

  const flushParagraph = () => {
    if (paragraphLines.length) children.push(paragraph(inline(paragraphLines.join(' '))))
    paragraphLines = []
  }
  const flushList = () => {
    if (!list) return
    children.push(
      block(
        'list',
        list.items.map((item, i) => block('listitem', inline(item), { value: i + 1 })),
        { listType: list.type, start: 1, tag: list.type === 'bullet' ? 'ul' : 'ol' }
      )
    )
    list = null
  }
  const flushTable = () => {
    if (!table) return
    const width = Math.max(...table.map((row) => row.length))
    children.push(
      block(
        'table',
        table.map((row, rowIndex) =>
          block(
            'tablerow',
            Array.from({ length: width }, (_, i) =>
              block('tablecell', [paragraph(inline(row[i] ?? ''))], {
                headerState: tableHasHeader && rowIndex === 0 ? 1 : 0,
                colSpan: 1,
                rowSpan: 1,
                backgroundColor: null,
              })
            )
          )
        )
      )
    )
    table = null
    tableHasHeader = false
  }
  const flushAll = () => {
    flushParagraph()
    flushList()
    flushTable()
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    const heading = /^(#{2,6})\s+(.*)$/.exec(line)
    const bullet = /^[-*]\s+(.*)$/.exec(line)
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line)
    const quote = /^>\s?(.*)$/.exec(line)
    const tableRow = /^\|.*\|$/.test(line.trim())

    if (tableRow) {
      flushParagraph()
      flushList()
      const cells = tableCells(line)
      if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) {
        if (table && table.length === 1) tableHasHeader = true // рядок-роздільник після шапки
        continue
      }
      if (!table) table = []
      table.push(cells)
      continue
    }
    flushTable()

    if (!line.trim() || /^-{3,}$/.test(line.trim())) {
      flushAll()
    } else if (heading) {
      flushAll()
      const level = Math.min(6, 2 + heading[1].length - topLevel)
      children.push(block('heading', inline(heading[2]), { tag: `h${level}` }))
    } else if (bullet || numbered) {
      flushParagraph()
      const type = bullet ? 'bullet' : 'number'
      if (list && list.type !== type) flushList()
      if (!list) list = { type, items: [] }
      list.items.push((bullet ?? numbered)![1])
    } else if (quote) {
      flushAll()
      children.push(block('quote', inline(quote[1])))
    } else {
      flushList()
      paragraphLines.push(line.trim())
    }
  }
  flushAll()

  return { root: block('root', children) }
}

// ---------------------------------------------------------------- Файл статті

type Locale = { title: string; description: string; metaDescription: string; keywords: string; body: string }
type Article = {
  file: string
  slug: string
  category: string
  coverPath: string
  coverAlt: string
  uk: Locale
  en: Locale
}

// Розділи верхнього рівня: «## Назва» → текст до наступного «## »
function topSections(source: string): Map<string, string> {
  const sections = new Map<string, string>()
  for (const part of source.split(/^## /m).slice(1)) {
    const newline = part.indexOf('\n')
    sections.set(part.slice(0, newline).trim(), part.slice(newline + 1))
  }
  return sections
}

const findSection = (sections: Map<string, string>, prefix: string) =>
  [...sections.entries()].find(([name]) => name.startsWith(prefix))?.[1]

// «### Назва…» усередині SEO-метаданих → { UA, EN } з рядків «- **UA:** …»
function bilingual(seo: string, prefix: string, file: string, optional?: false): { ua: string; en: string }
function bilingual(seo: string, prefix: string, file: string, optional: true): { ua: string; en: string } | null
function bilingual(seo: string, prefix: string, file: string, optional = false) {
  const part = seo.split(/^### /m).find((chunk) => chunk.startsWith(prefix))
  if (!part && optional) return null
  const ua = part && /^- \*\*UA:\*\*\s*(.+)$/m.exec(part)?.[1].trim()
  const en = part && /^- \*\*EN:\*\*\s*(.+)$/m.exec(part)?.[1].trim()
  if (!ua || !en) throw new Error(`${file}: у SEO-метаданих немає «${prefix}» для UA та EN`)
  return { ua, en }
}

function parseArticle(file: string, coverFiles: string[]): Article {
  const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const name = path.basename(file)
  const sections = topSections(source)
  const tech = findSection(sections, 'Технічні дані')
  const seo = findSection(sections, 'SEO-метадані')
  const bodyUk = findSection(sections, 'Стаття')
  const bodyEn = findSection(sections, 'Article')
  if (!tech || !seo || !bodyUk || !bodyEn) {
    throw new Error(`${name}: потрібні розділи «## Технічні дані», «## SEO-метадані», «## Стаття — …», «## Article — …»`)
  }

  const slug = /^- Слаг:\s*`([^`]+)`/m.exec(tech)?.[1]
  const category = /^- Категорія:\s*`([^`]+)`/m.exec(tech)?.[1]
  if (!slug) throw new Error(`${name}: у «Технічних даних» немає рядка «- Слаг: \`...\`»`)
  if (!category) throw new Error(`${name}: у «Технічних даних» немає рядка «- Категорія: \`...\`»`)

  const cover = coverFiles.find((f) => new RegExp(`(^|-)${slug}\\.(jpe?g|png|webp)$`, 'i').test(f))
  if (!cover) throw new Error(`${name}: немає обкладинки «<NN->${slug}.jpg|png|webp» у теці`)

  const title = bilingual(seo, 'Заголовок', name)
  const description = bilingual(seo, 'SEO-опис', name)
  const keywords = bilingual(seo, 'Ключові слова', name)
  const alt = bilingual(seo, 'Alt банера', name)
  const meta = bilingual(seo, 'Meta description', name, true)
  for (const value of meta ? [meta.ua, meta.en] : []) {
    if (value.length > META_DESCRIPTION_MAX) throw new Error(`${name}: Meta description довший за ${META_DESCRIPTION_MAX} символів`)
  }

  const locale = (lang: 'ua' | 'en', body: string): Locale => ({
    title: title[lang],
    description: description[lang],
    metaDescription: meta?.[lang] ?? autoMetaDescription(description[lang]),
    keywords: keywords[lang],
    body: body.trim(),
  })

  return {
    file: name,
    slug,
    category,
    coverPath: path.join(path.dirname(file), cover),
    coverAlt: alt.ua,
    uk: locale('ua', bodyUk),
    en: locale('en', bodyEn),
  }
}

// Meta title: із брендом, якщо вміщається
const metaTitle = (title: string) => (title.length + BRAND.length <= META_TITLE_MAX ? title + BRAND : title)

// Meta description, якщо в файлі немає «### Meta description»: цілі речення SEO-опису, поки вміщаються
// в ліміт (довге перше речення — обрізається по слову)
function autoMetaDescription(description: string) {
  let result = ''
  for (const sentence of description.split(/(?<=[.!?])\s+/)) {
    const next = result ? `${result} ${sentence}` : sentence
    if (next.length > META_DESCRIPTION_MAX) break
    result = next
  }
  if (result) return result
  const cut = description.slice(0, META_DESCRIPTION_MAX - 1)
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

// Час читання в секундах (поле readTime), ~180 слів за хвилину
const readTimeSeconds = (body: string) => Math.max(60, Math.round((body.split(/\s+/).length / 180) * 60))

const localeData = (locale: Locale) => ({
  title: locale.title,
  description: locale.description,
  content: markdownToLexical(locale.body),
  seo: {
    metaTitle: metaTitle(locale.title),
    metaDescription: locale.metaDescription,
    metaKeywords: locale.keywords,
  },
})

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

// ---------------------------------------------------------------- REST

let token = ''

async function api<T>(pathname: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE}${pathname}`, {
    ...init,
    headers: { ...(token ? { Authorization: `JWT ${token}` } : {}), ...(init.headers || {}) },
  })
  const body = (await response.json().catch(() => ({}))) as T & { errors?: { message: string }[] }
  if (!response.ok) {
    const details = body.errors?.map((e) => e.message).join('; ') || response.statusText
    throw new Error(`${init.method || 'GET'} ${pathname} → ${response.status}: ${details}`)
  }
  return body
}

const jsonBody = (method: 'POST' | 'PATCH', data: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})

const bySlug = (slug: string, locale: string) =>
  `?where[slug][equals]=${encodeURIComponent(slug)}&limit=1&depth=0&locale=${locale}&fallback-locale=none`

// ---------------------------------------------------------------- Запуск

function dryRun(articles: Article[]) {
  for (const article of articles) {
    const count = (body: string, re: RegExp) => (body.match(re) || []).length
    console.log(`\n${article.file} → ${article.slug}`)
    console.log(`  категорія: ${article.category}; обкладинка: ${path.basename(article.coverPath)}`)
    for (const [lang, data] of [['UA', article.uk], ['EN', article.en]] as const) {
      const meta = localeData(data).seo
      console.log(
        `  ${lang}: «${data.title}» (${data.title.length}) · metaTitle ${meta.metaTitle.length} · ` +
          `опис ${data.description.length} → metaDescription ${meta.metaDescription.length} · ` +
          `розділів ${count(data.body, /^#{2,6}\s/gm)} · таблиць ${count(data.body, /^\|[\s:]*-{2,}/gm)}`
      )
    }
    console.log(`  час читання: ${Math.round(readTimeSeconds(article.uk.body) / 60)} хв`)
    if (DRY_RUN_OUT) {
      mkdirSync(DRY_RUN_OUT, { recursive: true })
      writeFileSync(
        path.join(DRY_RUN_OUT, `${article.slug}.json`),
        JSON.stringify({ uk: localeData(article.uk), en: localeData(article.en) }, null, 2)
      )
    }
  }
  console.log(`\nПеревірено статей: ${articles.length}. Нічого не відправлено (DRY_RUN=1).`)
}

async function main() {
  if (!DIR) throw new Error('Задайте IMPORT_DIR — теку зі статтями (див. коментар на початку файлу)')
  const names = readdirSync(DIR).sort()
  const coverFiles = names.filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
  const files = names.filter((name) => name.endsWith('.md')).map((name) => path.join(DIR, name))
  if (!files.length) throw new Error(`У ${DIR} немає .md файлів`)
  const articles = files.map((file) => parseArticle(file, coverFiles)) // спершу перевірити всі файли

  const slugs = articles.map((article) => article.slug)
  const duplicate = slugs.find((slug, i) => slugs.indexOf(slug) !== i)
  if (duplicate) throw new Error(`Slug «${duplicate}» трапляється у двох файлах`)

  if (DRY_RUN) return dryRun(articles)

  if (!EMAIL || !PASSWORD) throw new Error('Задайте IMPORT_EMAIL і IMPORT_PASSWORD (користувач адмінки)')
  console.log(`Сайт: ${BASE}\nСтатей у теці: ${articles.length}`)

  const login = await api<{ token: string; user: { id: string; email: string } }>(
    '/api/users/login',
    jsonBody('POST', { email: EMAIL, password: PASSWORD })
  )
  token = login.token
  console.log(`Увійшли як ${login.user.email}`)

  // Категорії перевіряємо до створення будь-чого
  const categoryIds = new Map<string, string>()
  for (const slug of new Set(articles.map((article) => article.category))) {
    const found = await api<{ docs: { id: string }[] }>(`/api/categories${bySlug(slug, 'uk')}`)
    if (!found.docs.length) throw new Error(`Немає категорії зі slug «${slug}» — створіть її в адмінці або виправте файл`)
    categoryIds.set(slug, found.docs[0].id)
  }

  for (const article of articles) {
    const label = `«${article.uk.title}»`
    const existing = await api<{ docs: { id: string; title?: string | null }[] }>(`/api/posts${bySlug(article.slug, 'uk')}`)
    let postId = existing.docs[0]?.id

    if (postId) {
      console.log(`– пропущено ${label}: стаття зі slug «${article.slug}» уже є`)
    } else {
      const form = new FormData()
      const ext = path.extname(article.coverPath).toLowerCase()
      form.append('file', new Blob([readFileSync(article.coverPath)], { type: MIME[ext] }), `${article.slug}${ext}`)
      form.append('_payload', JSON.stringify({ alt: article.coverAlt, folder: 'posts' }))
      const cover = await api<{ doc: { id: string } }>('/api/media', { method: 'POST', body: form })

      const created = await api<{ doc: { id: string } }>(
        '/api/posts?locale=uk',
        jsonBody('POST', {
          ...localeData(article.uk),
          slug: article.slug,
          author: login.user.id,
          category: categoryIds.get(article.category),
          date: new Date().toISOString(),
          cover: cover.doc.id,
          readTime: readTimeSeconds(article.uk.body),
          status: 'draft',
          featured: false,
        })
      )
      postId = created.doc.id
      console.log(`+ чернетка ${label} → ${BASE}/admin/collections/posts/${postId}`)
    }

    const english = await api<{ docs: { title?: string | null }[] }>(`/api/posts${bySlug(article.slug, 'en')}`)
    if (english.docs[0]?.title) {
      console.log(`  – англійська версія вже є`)
      continue
    }
    await api(`/api/posts/${postId}?locale=en`, jsonBody('PATCH', localeData(article.en)))
    console.log(`  + англійська версія → ${BASE}/admin/collections/posts/${postId}?locale=en`)
  }

  console.log('Готово. Перевірте чернетки в адмінці (обидві мови) й опублікуйте (статус «Опубліковано»).')
}

main().catch((error: Error) => {
  console.error(`Помилка: ${error.message}`)
  process.exit(1)
})
