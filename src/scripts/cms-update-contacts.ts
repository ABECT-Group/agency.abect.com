/**
 * Кейси й послуги: старі контакти студії в текстах → актуальні (ISS-064). Через REST API Payload, обома мовами.
 * Запускається з будь-якого ПК; кеш сайту скидає сам Payload (хуки колекцій), реліз не потрібен.
 *
 *   npm run cms:contacts         # лише план: що і на що заміниться (без логіну, нічого не змінює)
 *   npm run cms:contacts:apply   # застосувати: спитає email і пароль адмінки, збереже копію текстів у backups/
 *
 * Інший сервер — змінна IMPORT_URL (наприклад, http://localhost:3000).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const BASE = (process.env.IMPORT_URL || 'https://agency.abect.com').replace(/\/$/, '')
const APPLY = process.argv.includes('--apply')
const LOCALES = ['uk', 'en'] as const
/** Колекція → її поле з текстом (Lexical) */
const TARGETS = { portfolio: 'content', services: 'detailedDescription' } as const

type Locale = (typeof LOCALES)[number]
type Json = Record<string, unknown>
type Change = { from: string; to: string }

/** Пошта клієнтів і решта тексту не змінюються — лише ці адреси */
const RULES: Array<[RegExp, string]> = [
	[/\bsupport@abect\.com\b/gi, 'agency@abect.com'],
	[/@abect_manager\b/gi, '@dayana_melay'],
	[/\bt\.me\/abect_manager\b/gi, 't.me/dayana_melay'],
	// abect.com без піддомену й не в пошті
	[/(?<![\w.@-])(?:www\.)?abect\.com\b/gi, 'agency.abect.com']
]

function replaceText(text: string): string {
	return RULES.reduce((acc, [pattern, to]) => acc.replace(pattern, to), text)
}

function replaceUrl(url: string, locale: Locale): string {
	const next = replaceText(url)
	// Посилання з EN-тексту — одразу на EN-версію сайту
	if (next === url || locale !== 'en') return next
	return next.replace(/^https?:\/\/agency\.abect\.com\/?/i, 'https://agency.abect.com/en/').replace(/\/$/, '')
}

// Рекурсивно по Lexical: текст вузлів (text) і адреси посилань (fields.url)
function walk(node: unknown, locale: Locale, changes: Change[]): unknown {
	if (Array.isArray(node)) return node.map((child) => walk(child, locale, changes))
	if (!node || typeof node !== 'object') return node
	const copy: Json = {}
	for (const [key, value] of Object.entries(node)) {
		if (typeof value === 'string' && (key === 'text' || key === 'url')) {
			const next = key === 'url' ? replaceUrl(value, locale) : replaceText(value)
			if (next !== value) changes.push({ from: value, to: next })
			copy[key] = next
		} else {
			copy[key] = walk(value, locale, changes)
		}
	}
	return copy
}

function ask(question: string, hidden = false): Promise<string> {
	return new Promise((resolve) => {
		const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY })
		rl.question(question, (answer) => {
			rl.close()
			if (hidden) process.stdout.write('\n')
			resolve(answer)
		})
		// Пароль не показуємо під час введення
		if (hidden) (rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {}
	})
}

let token = ''
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
	const response = await fetch(`${BASE}${path}`, {
		...init,
		headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `JWT ${token}` } : {}) }
	})
	const body = await response.json().catch(() => ({}))
	if (!response.ok) throw new Error(`${init.method || 'GET'} ${path} → ${response.status}: ${JSON.stringify(body).slice(0, 300)}`)
	return body as T
}

type Update = { collection: string; id: string; slug: string; locale: Locale; field: string; before: unknown; after: unknown; changes: Change[] }

async function findUpdates(): Promise<Update[]> {
	const updates: Update[] = []
	for (const [collection, field] of Object.entries(TARGETS)) {
		const { docs } = await api<{ docs: Json[] }>(`/api/${collection}?limit=500&depth=0&locale=all`)
		for (const doc of docs) {
			for (const locale of LOCALES) {
				const before = (doc[field] as Partial<Record<Locale, unknown>> | undefined)?.[locale]
				if (!before) continue
				const changes: Change[] = []
				const after = walk(before, locale, changes)
				if (changes.length) updates.push({ collection, id: String(doc.id), slug: String(doc.slug), locale, field, before, after, changes })
			}
		}
	}
	return updates
}

async function main() {
	console.log(`Сервер: ${BASE}\nРежим: ${APPLY ? 'ЗАСТОСУВАННЯ' : 'лише план, нічого не змінюється'}\n`)
	if (APPLY) {
		const email = process.env.IMPORT_EMAIL || (await ask('Email адмінки: '))
		const password = process.env.IMPORT_PASSWORD || (await ask('Пароль (не показується): ', true))
		const login = await api<{ token: string }>('/api/users/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) })
		token = login.token
	}

	const updates = await findUpdates()
	for (const { collection, slug, locale, changes } of updates) {
		console.log(`■ ${collection}/${slug} (${locale})`)
		for (const { from, to } of changes) console.log(`   ${from}  →  ${to}`)
	}
	const total = updates.reduce((sum, { changes }) => sum + changes.length, 0)
	if (!total) return console.log('Старих контактів немає — замінювати нічого.')
	if (!APPLY) return console.log(`\nУсього замін: ${total}. Застосувати: npm run cms:contacts:apply`)

	mkdirSync('backups', { recursive: true })
	const backup = `backups/cms-contacts-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
	writeFileSync(backup, JSON.stringify(updates.map(({ collection, id, slug, locale, field, before }) => ({ collection, id, slug, locale, field, before })), null, 2))
	console.log(`\nКопія текстів до змін: ${backup}`)

	for (const { collection, id, slug, locale, field, after } of updates) {
		await api(`/api/${collection}/${id}?locale=${locale}&depth=0`, { method: 'PATCH', body: JSON.stringify({ [field]: after }) })
		console.log(`✓ ${collection}/${slug} (${locale})`)
	}

	const left = await findUpdates()
	if (left.length) throw new Error(`Після збереження старі контакти лишились: ${left.map((item) => `${item.slug} (${item.locale})`).join(', ')}`)
	console.log(`\nГотово: ${total} замін, старих контактів не лишилось.`)
}

main().catch((error) => {
	console.error(`\n✗ ${(error as Error).message}`)
	process.exit(1)
})
