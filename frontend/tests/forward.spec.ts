import { expect, test } from '@playwright/test'
import type { Page, Route, WebSocketRoute } from '@playwright/test'
import type { Message, Room } from '../src/api'
import { THEME_OPTIONS } from '../src/utils/theme'

const date = '2026-01-02T10:00:00Z'
const user = { id: 'reader', username: 'reader', name: 'Reader', roles: ['USER'], theme: 'DEFAULT', accountStatus: 'ACTIVE', active: true, presenceStatus: 'online' }
const contact = { ...user, id: 'contact', name: 'Contato Teste', username: 'contato' }

function room(id: string, displayName: string, type: Room['type']): Room {
  return { id, name: id, displayName, type, createdAt: date, updatedAt: date, createdBy: user.id, unreadCount: 0, favorite: false, hidden: false, readOnly: false, pinnedMessage: null, lastActivityAt: date, directPartner: null }
}

const source = room('source', 'Origem', 'CHANNEL')
const channel = room('channel', 'Canal Teste', 'CHANNEL')
const group = room('group', 'Grupo Teste', 'PRIVATE_GROUP')
const audio = { id: 'file', originalName: 'gravacao.wav', mimeType: 'audio/wav', size: 46 }

function message(id: string, content: string, extra: Partial<Message> = {}): Message {
  return {
    id, roomId: source.id, userId: 'author', username: 'autor', content, messageType: 'TEXT',
    createdAt: date, updatedAt: date, deletedAt: null, editedAt: null, quotedMessage: null,
    parentMessageId: null, forwardedFromUsername: null, attachment: null, reactions: [], readBy: [], poll: null, roles: [],
    ...extra,
  }
}

const messages = [
  message('A', 'Primeira mensagem'),
  message('B', '', { attachment: audio, attachments: [audio] }),
  message('C', 'Última mensagem https://example.test/guia'),
]

type ForwardCall = { roomId: string; forwardedMessageId: string; content: string }
const row = (page: Page, id: string) => page.locator(`[data-message-id="${id}"]`)
const forwardButton = (page: Page) => page.getByRole('button', { name: 'Encaminhar', exact: true })
const modal = (page: Page) => page.locator('.forward-modal')

async function openChat(page: Page, onSend?: (route: Route, call: ForwardCall) => Promise<void>) {
  const calls: ForwardCall[] = []
  const directRequests: unknown[] = []
  let socket: WebSocketRoute
  await page.routeWebSocket(/\/ws\?/, (route) => { socket = route })
  await page.addInitScript(() => { document.cookie = 'konnix.auth-token=fixture; path=/' })
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const ok = (data: unknown) => route.fulfill({ json: { success: true, data } })
    if (path.endsWith('/auth/me')) return ok(user)
    if (path.endsWith('/rooms')) return ok([source, channel, group])
    if (path.endsWith('/users/directory')) return ok([contact])
    if (path.endsWith('/direct-messages')) {
      directRequests.push(request.postDataJSON())
      return ok(room('direct', contact.name, 'DIRECT'))
    }
    if (path.endsWith('/messages/window')) {
      return ok({ messages: path.includes('/source/') ? [messages[2], messages[0], messages[1]] : [], hasOlder: false, hasNewer: false, olderCursor: null, newerCursor: null })
    }
    if (path.endsWith('/files/file')) {
      return route.fulfill({ contentType: audio.mimeType, body: Buffer.from('UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACA', 'base64') })
    }
    if (path.endsWith('/messages') && request.method() === 'POST') {
      const call: ForwardCall = { roomId: path.split('/').at(-2), ...request.postDataJSON() }
      calls.push(call)
      if (onSend) return onSend(route, call)
      return ok(message('copy', call.content))
    }
    if (path.endsWith('/avatar')) return route.fulfill({ status: 404 })
    return ok([])
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Konnix Chat', exact: true })).toBeVisible()
  const openSidebar = page.getByRole('button', { name: 'Conversar', exact: true })
  if (await openSidebar.isVisible()) await openSidebar.click()
  await page.locator('.room-item').filter({ hasText: source.displayName }).first().click()
  await expect(row(page, 'A')).toBeVisible()
  await expect(row(page, 'A').getByRole('checkbox')).toHaveCount(0)
  return { calls, directRequests, incoming: (msg: Message) => socket.send(JSON.stringify({ type: 'message.created', roomId: source.id, data: msg })) }
}

async function enterSelectionMode(page: Page, id: string) {
  const target = row(page, id)
  await target.hover()
  await target.getByRole('button', { name: 'Mais opções da mensagem' }).click()
  await page.getByRole('menuitem', { name: 'Selecionar mensagem' }).click()
  await expect(target.getByRole('checkbox')).toBeChecked()
}

async function selectBatch(page: Page) {
  await enterSelectionMode(page, 'C')
  await row(page, 'A').click({ position: { x: 8, y: 8 } })
  await row(page, 'B').getByRole('checkbox').check()
  await expect(page.getByText('3 mensagens selecionadas')).toBeVisible()
  await forwardButton(page).click()
}

test('one confirmation sends C, A, B sequentially as A, B, C to one new direct conversation', async ({ page }) => {
  let releaseFirst!: () => void
  const firstResponse = new Promise<void>((resolve) => { releaseFirst = resolve })
  const { calls, directRequests, incoming } = await openChat(page, async (route, call) => {
    if (call.forwardedMessageId === 'A') await firstResponse
    await route.fulfill({ json: { success: true, data: message('copy', call.content) } })
  })
  await selectBatch(page)
  incoming(message('D', 'Chegou durante a escolha'))
  await expect(row(page, 'D')).toHaveCount(1)
  await modal(page).getByRole('button', { name: /Contato Teste/ }).click()
  await modal(page).getByRole('button', { name: 'Enviar' }).dblclick()
  await expect.poll(() => calls.map(call => call.forwardedMessageId)).toEqual(['A'])
  await page.keyboard.press('Escape')
  await expect(modal(page)).toBeVisible()
  releaseFirst()
  await expect(modal(page)).toHaveCount(0)
  expect(directRequests).toEqual([{ userId: contact.id }])
  expect(calls).toEqual(messages.map(msg => ({
    roomId: 'direct', forwardedMessageId: msg.id, content: msg.content || audio.originalName,
  })))
  await expect(forwardButton(page)).toHaveCount(0)
})

for (const destination of [channel, group]) {
  test(`forwards an individual attachment to a ${destination.type} from the existing action`, async ({ page }) => {
    const { calls, directRequests } = await openChat(page)
    const attachment = row(page, 'B')
    await attachment.hover()
    await attachment.getByTitle('Encaminhar mensagem').click()
    await expect(attachment.getByRole('checkbox')).toBeChecked()
    await forwardButton(page).click()
    await modal(page).getByRole('button', { name: new RegExp(destination.displayName) }).click()
    await modal(page).getByRole('button', { name: 'Enviar' }).click()
    await expect(modal(page)).toHaveCount(0)
    expect(directRequests).toEqual([])
    expect(calls).toEqual([{ roomId: destination.id, forwardedMessageId: 'B', content: audio.originalName }])
  })
}

test('closing the picker keeps the selection, and deselection, cancellation and switching rooms clear it', async ({ page }) => {
  const { calls } = await openChat(page)
  await row(page, 'A').click()
  await expect(row(page, 'A').getByRole('checkbox')).toHaveCount(0)
  await enterSelectionMode(page, 'A')
  const checkbox = row(page, 'A').getByRole('checkbox')
  await forwardButton(page).click()
  await modal(page).getByRole('button', { name: 'Cancelar' }).click()
  await expect(checkbox).toBeChecked()
  await checkbox.press('Space')
  await expect(forwardButton(page)).toHaveCount(0)
  await expect(checkbox).toHaveCount(0)
  await enterSelectionMode(page, 'A')
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(checkbox).toHaveCount(0)
  await enterSelectionMode(page, 'A')
  await page.locator('.room-item').filter({ hasText: channel.displayName }).first().click()
  await expect(forwardButton(page)).toHaveCount(0)
  await page.locator('.room-item').filter({ hasText: source.displayName }).first().click()
  await expect(checkbox).toHaveCount(0)
  expect(calls).toEqual([])
})

for (const failure of ['rejection', 'connection loss'] as const) {
  test(`stops on item 2 after ${failure} and preserves the unconfirmed items`, async ({ page }) => {
    const { calls } = await openChat(page, async (route, call) => {
      if (call.forwardedMessageId !== 'B') return route.fulfill({ json: { success: true, data: message('copy', call.content) } })
      if (failure === 'connection loss') return route.abort('connectionreset')
      return route.fulfill({ status: 403, json: { success: false, error: { code: 'FORBIDDEN', message: 'Operação negada' } } })
    })
    await selectBatch(page)
    await modal(page).getByRole('button', { name: /Grupo Teste/ }).click()
    await modal(page).getByRole('button', { name: 'Enviar' }).click()
    const notice = modal(page).getByRole('alert')
    await expect(notice).toContainText(/confirmados: 1 de 3/i)
    if (failure === 'connection loss') {
      await expect(notice).toContainText(/confira a mensagem 2/i)
      await expect(notice).toContainText(/pendentes: #3/i)
    } else {
      await expect(notice).toContainText(/pendentes: #2.*#3/i)
    }
    await modal(page).getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(row(page, 'A').getByRole('checkbox')).not.toBeChecked()
    for (const id of ['B', 'C']) await expect(row(page, id).getByRole('checkbox')).toBeChecked()
    expect(calls.map(call => call.forwardedMessageId)).toEqual(['A', 'B'])
  })
}

test('links, attachment downloads, audio speed and native text selection keep their actions', async ({ page, context }) => {
  await openChat(page)
  await context.route('https://example.test/**', route => route.fulfill({ body: 'Guia' }))
  const popup = page.waitForEvent('popup')
  await row(page, 'C').getByRole('link').click()
  expect((await popup).url()).toBe('https://example.test/guia')
  const attachment = row(page, 'B')
  const download = page.waitForEvent('download')
  await attachment.getByRole('link', { name: 'Baixar' }).click()
  expect((await download).suggestedFilename()).toBe(audio.originalName)
  await attachment.getByRole('button', { name: /Velocidade 1x/ }).click()
  await expect(attachment.getByRole('button', { name: /Velocidade 1.5x/ })).toBeVisible()
  const text = row(page, 'A').locator('.message-content')
  await text.scrollIntoViewIfNeeded()
  const bounds = (await text.boundingBox())!
  await page.mouse.move(bounds.x + 2, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 55, bounds.y + bounds.height / 2, { steps: 8 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBeTruthy()
  await expect(forwardButton(page)).toHaveCount(0)
})

test.describe('touch and visual selection', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, isMobile: true })
  test('a tap toggles the marker and every theme distinguishes the selected message', async ({ page }) => {
    await openChat(page)
    const selected = row(page, 'A')
    await selected.dispatchEvent('contextmenu')
    await selected.getByRole('button', { name: 'Mais opções da mensagem' }).click()
    await page.getByRole('menuitem', { name: 'Selecionar mensagem' }).click()
    await expect(selected.getByRole('checkbox')).toBeChecked()
    const colors = new Set<string>()
    for (const { id } of THEME_OPTIONS) {
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme }, id.toLowerCase().replaceAll('_', '-'))
      const background = await selected.evaluate(el => getComputedStyle(el).backgroundColor)
      const ordinary = await row(page, 'C').evaluate(el => getComputedStyle(el).backgroundColor)
      expect(background, id).not.toBe(ordinary)
      colors.add(background)
    }
    expect(colors.size).toBeGreaterThan(1)
    await selected.tap()
    await expect(selected.getByRole('checkbox')).toHaveCount(0)
  })
})
