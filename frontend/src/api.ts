import { shouldDispatchUnauthorized } from './utils/authEvents.ts'

export type AccountStatus = 'ACTIVE' | 'READ_ONLY' | 'DISABLED'

export type BatchUserCreateResult = {
  total: number
  created: number
  errors: { index: number; username: string; code: string; message: string }[]
}

export type User = {
  id: string
  username: string
  name: string
  email: string
  active: boolean
  accountStatus: AccountStatus
  userType: string
  presenceStatus: PresenceStatus
  theme: Theme
  passwordMigrationRequired: boolean
  passwordChangeRequired: boolean
  roles: string[]
  createdAt: string
  updatedAt: string
}

export type PublicProfile = { id: string; username: string; name: string; email: string | null; presenceStatus: PresenceStatus }

export type PresenceStatus = 'online' | 'away' | 'busy' | 'offline' | 'mission' | 'vacation'
export type Theme = 'DEFAULT' | 'DARK' | 'BLACK_GRAY' | 'PINK' | 'GREEN' | 'RED' | 'GREEN_BLACK' | 'PINK_BLACK' | 'RED_BLACK' | 'DEFAULT_STRONG' | 'GREEN_STRONG' | 'PINK_STRONG' | 'RED_STRONG'

export type Room = {
  id: string
  name: string
  displayName: string
  type: 'CHANNEL' | 'PRIVATE_GROUP' | 'PUBLIC_GROUP' | 'DIRECT'
  createdBy: string | null
  readOnly: boolean
  hidden: boolean
  createdAt: string
  updatedAt: string
  lastActivityAt: string | null
  unreadCount: number
  favorite: boolean
  directPartner: { userId: string; username: string; name: string; email: string | null; accountStatus: AccountStatus; presenceStatus: PresenceStatus } | null
  pinnedMessage: Message | null
  markedUnread?: boolean
  unreadMentionsCount?: number
}

export type DirectoryUser = {
  id: string
  username: string
  name: string
  email?: string | null
  active: boolean
  accountStatus: AccountStatus
  presenceStatus?: PresenceStatus
}

export type RoomMember = {
  id: string
  userId: string
  username: string
  name: string
  role: string
  joinedAt: string
  active: boolean
  accountStatus?: string
}

export type Attachment = {
  id: string
  originalName: string
  mimeType: string
  size: number
}

export type RoomFile = Attachment & {
  createdAt: string
  userId: string
  username: string
  name: string | null
}

export type Message = {
  id: string
  roomId: string
  userId: string | null
  username: string
  content: string
  messageType: string
  parentMessageId: string | null
  attachment: Attachment | null
  attachments?: Attachment[]
  createdAt: string
  updatedAt: string
  editedAt: string | null
  deletedAt: string | null
  readBy: ReadReceipt[]
  quotedMessage: {
    id: string
    username: string
    content: string | null
    originRoomId?: string | null
    originRoomName?: string | null
  } | null
  reactions: MessageReaction[]
  forwardedFromUsername: string | null
  poll: Poll | null
  roles: string[]
  originRoomId?: string | null
  originRoomName?: string | null
}

export type Poll = {
  id: string
  question: string
  allowMultiple: boolean
  totalMembers: number
  totalVoters: number
  options: { id: string; label: string; votes: number; selected: boolean; voters: { userId: string; username: string; name: string; votedAt: string | null }[] }[]
}

export type MessageReaction = { id: string | null; messageId: string; userId: string; username: string; emoji: string; createdAt: string | null }

export type ReadReceipt = {
  userId: string
  username: string
  name: string
  readAt: string
}

export type ReadReceiptEvent = ReadReceipt & { messageId: string; roomId: string }

export type MessageCursor = { date: string; id: string }
export type MessageWindow = { messages: Message[]; hasOlder: boolean; hasNewer: boolean; olderCursor: MessageCursor | null; newerCursor: MessageCursor | null }

export type MessageHistory = {
  messages: Message[]
  hasMore: boolean
  nextBefore: string | null
}

export type FavoriteMessage = {
  favoriteId: string
  favoritedAt: string
  roomId: string
  roomName: string
  roomType: string
  message: Message
}

export type AdminPage<T> = {
  items: T[]
  page: number
  size: number
  totalItems: number
  totalPages: number
}

export type AuditEntry = {
  id: string
  userId: string | null
  username: string | null
  name: string | null
  action: string
  resource: string | null
  resourceId: string | null
  ipAddress: string | null
  createdAt: string
}

export type AuditOptions = {
  users: { id: string; username: string; name: string | null }[]
  actions: string[]
  resources: string[]
}

export type MonitoringMetrics = {
  totalFiles: number
  totalFileBytes: number
  totalMessages: number
  totalUsers: number
  activeUsers: number
  readOnlyUsers: number
  disabledUsers: number
  totalGroups: number
  totalChannels: number
  dailyLogins: number
  activeSessions: number
  totalAuditEvents: number
  databaseSizeBytes: number
  activity: { day: string; messages: number; activeUsers: number }[]
}

export type MessageTimeSeriesPeriod = 'DAYS_7' | 'DAYS_30' | 'DAYS_90' | 'MONTHS_12' | 'YEARS'

export type MessageTimeSeriesPoint = {
  dateKey: string
  label: string
  messages: number
  activeUsers: number
}

export type MessageTimeSeriesResponse = {
  granularity: 'day' | 'month' | 'year'
  period: MessageTimeSeriesPeriod
  totalMessages: number
  totalActiveUsers: number
  averageMessages: number
  peakMessages: number
  peakPeriodLabel: string
  points: MessageTimeSeriesPoint[]
}

export type AttachmentTimeSeriesResponse = {
  granularity: 'day' | 'month' | 'year'
  period: MessageTimeSeriesPeriod
  totalAttachments: number
  averageAttachments: number
  peakAttachments: number
  peakPeriodLabel: string
  points: { dateKey: string; label: string; attachments: number }[]
}

export type EngagementInsights = {
  period: MessageTimeSeriesPeriod
  totalActiveUsers: number
  totalAbsentUsers: number
  themeUsage: { theme: Theme; users: number }[]
  topUsers: { userId: string; username: string; name: string | null; messages: number }[]
  absentUsers: { id: string; username: string; name: string | null; email: string | null; presenceStatus: PresenceStatus; theme: Theme }[]
}

export type AppSettings = { name: string; maxUploadBytes: number }
export type ServerInfo = { product: string; version: string; serverName: string; maxUploadBytes?: number; audioTranscriptionEnabled?: boolean }
export type ApiTokenMetadata = { id: string; tokenPreview: string; username: string; createdBy: string | null; createdAt: string; expiresAt: string; revoked: boolean }

export const DEFAULT_MAX_UPLOAD_BYTES = 62914560
let cachedMaxUploadBytes: number = DEFAULT_MAX_UPLOAD_BYTES
let cachedAudioTranscriptionEnabled = false
const audioTranscriptionSubscribers = new Set<(enabled: boolean) => void>()

export function formatUploadSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / Math.pow(1024, idx)
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

const configuredApiUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ? import.meta.env.VITE_API_URL.trim() : undefined
let activeServerBaseUrl: string | null = null
const API_BASE: string = configuredApiUrl
  ? configuredApiUrl.replace(/\/$/, '')
  : (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '')

let token: string | null = null
let authTokenKey = 'konnix.auth-token'
const isDesktopRuntime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
// Web e PWA: cookie persistente (sobrevive a reload e ao fechamento do app).
// Desktop: localStorage por servidor (também persistente entre execuções).
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

function readStoredToken(key: string): string | null {
  if (isDesktopRuntime) return localStorage.getItem(key)
  const value = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${key}=`))
    ?.split('=')
    .slice(1)
    .join('=')
  return value ? decodeURIComponent(value) : null
}

function writeStoredToken(key: string, value: string): void {
  if (isDesktopRuntime) {
    localStorage.setItem(key, value)
    return
  }
  document.cookie = `${key}=${encodeURIComponent(value)}; Max-Age=${AUTH_COOKIE_MAX_AGE}; Path=/; SameSite=Lax`
}

function clearStoredToken(key: string): void {
  if (isDesktopRuntime) {
    localStorage.removeItem(key)
    return
  }
  document.cookie = `${key}=; Max-Age=0; Path=/; SameSite=Lax`
}

export function setActiveServer(baseUrl: string | null, serverId?: string): void {
  activeServerBaseUrl = baseUrl ? baseUrl.replace(/\/$/, '') : null
  authTokenKey = serverId ? `konnix.auth-token.${serverId}` : 'konnix.auth-token'
  token = null
}

function apiBase(): string {
  return activeServerBaseUrl ?? API_BASE
}

export function setAuthToken(next: string | null): void {
  token = next
  if (next) writeStoredToken(authTokenKey, next)
  else clearStoredToken(authTokenKey)
}

export function getAuthToken(): string | null {
  if (token) return token
  token = readStoredToken(authTokenKey)
  return token
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, options: RequestInit = {}, bearerToken?: string): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  }
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }
  const activeToken = bearerToken ?? getAuthToken()
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`
  }
  const timeoutMs = options.body instanceof FormData ? 120_000 : 15_000
  const signal = options.signal ?? (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(timeoutMs) : undefined)
  try {
    const res = await fetch(`${apiBase()}${path}`, { ...options, headers, signal })
    const text = await res.text()
    let body: unknown = null
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = null
      }
    }
    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        if (shouldDispatchUnauthorized(path)) {
          window.dispatchEvent(new CustomEvent('konnix:auth-unauthorized'))
        }
      }
      const err = (body as { error?: { code?: string; message?: string } })?.error
      throw new ApiError(res.status, err?.code ?? 'REQUEST_FAILED', err?.message ?? `Erro ${res.status}`)
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('konnix:network-activity'))
    }
    return (body as { data: T }).data
  } catch (err) {
    if (err instanceof ApiError) throw err
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'A resposta demorou mais que o esperado')
    }
    throw err
  }
}

async function requestWithBearer<T>(rawToken: string, path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options, rawToken)
}

export function validateBearerToken(rawToken: string) {
  return requestWithBearer<User>(rawToken, '/api/v1/auth/me')
}

export function revokeBearerToken(rawToken: string) {
  return requestWithBearer<void>(rawToken, '/api/v1/auth/logout', { method: 'POST' })
}

async function fetchBlob(path: string): Promise<Blob> {
  const headers: Record<string, string> = {}
  const activeToken = getAuthToken()
  if (activeToken) headers.Authorization = `Bearer ${activeToken}`
  const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(60_000) : undefined
  try {
    const res = await fetch(`${apiBase()}${path}`, { headers, signal })
    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('konnix:auth-unauthorized'))
      }
      let message = `Erro ${res.status}`
      try {
        const body = (await res.json()) as { error?: { message?: string } }
        message = body.error?.message ?? message
      } catch {
        /* mantém mensagem padrão */
      }
      throw new ApiError(res.status, 'FETCH_FAILED', message)
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('konnix:network-activity'))
    }
    return res.blob()
  } catch (err) {
    if (err instanceof ApiError) throw err
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'Download de anexo expirou o tempo limite')
    }
    throw err
  }
}

export const api = {
  login(username: string, password: string) {
    return request<{ token: string; user: User }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
  },
  logout(token?: string) {
    return request<void>('/api/v1/auth/logout', { method: 'POST' }, token)
  },
  me() {
    return request<User>('/api/v1/auth/me')
  },
  userProfile(userId: string) {
    return request<PublicProfile>(`/api/v1/profiles/users/${userId}`)
  },
  commonRooms(userId: string) {
    return request<Room[]>(`/api/v1/profiles/users/${userId}/common-rooms`)
  },
  updatePresence(status: PresenceStatus) {
    return request<User>('/api/v1/auth/presence', {
      method: 'POST',
      body: JSON.stringify({ status }),
    })
  },
  updateOwnTheme(theme: Theme) {
    return request<User>('/api/v1/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    })
  },
  changeRequiredPassword(newPassword: string, confirmPassword: string) {
    return request<User>('/api/v1/auth/change-required-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword, confirmPassword }),
    })
  },
  rooms() {
    return request<Room[]>('/api/v1/rooms')
  },
  users() {
    return request<User[]>('/api/v1/users')
  },
  createUser(input: { username: string; name: string; email: string; password: string }) {
    return request<User>('/api/v1/users', { method: 'POST', body: JSON.stringify(input) })
  },
  createUsersBatch(users: { username: string; name: string; email?: string; password: string }[], roles?: string[]) {
    return request<BatchUserCreateResult>('/api/v1/admin/users/batch', {
      method: 'POST', body: JSON.stringify({ users, roles: roles ?? ['USER'] }),
    })
  },
  adminUsers(q = '', page = 0, size = 25) {
    const params = new URLSearchParams({ page: String(page), size: String(size) })
    if (q.trim()) params.set('q', q.trim())
    return request<AdminPage<User>>(`/api/v1/admin/users?${params}`)
  },
  adminUpdateRoles(userId: string, roles: string[]) {
    return request<User>(`/api/v1/admin/users/${userId}/roles`, {
      method: 'PATCH', body: JSON.stringify({ roles }),
    })
  },
  requestAdminProfile(userId: string, name: string, email: string, password?: string) {
    return request<User>(`/api/v1/users/${userId}`, {
      method: 'PATCH', body: JSON.stringify({ name, email, ...(password ? { password } : {}) }),
    })
  },
  updateOwnProfile(name: string, email: string) {
    return request<User>('/api/v1/auth/profile', {
      method: 'PATCH', body: JSON.stringify({ name, email }),
    })
  },
  reportIssue(content: string, files?: File[]) {
    const form = new FormData()
    form.append('content', content)
    if (files) {
      files.forEach((file) => form.append('files', file))
    }
    return request<{ message: string }>('/api/v1/support/report', {
      method: 'POST',
      body: form,
    })
  },
  respondToReport(messageId: string, content: string, files?: File[]) {
    const form = new FormData()
    form.append('messageId', messageId)
    form.append('content', content)
    if (files) {
      files.forEach((file) => form.append('files', file))
    }
    return request<Message>('/api/v1/support/respond', {
      method: 'POST',
      body: form,
    })
  },
  uploadUserAvatar(userId: string, file: File) {
    const form = new FormData()
    form.append('file', file)
    return request<User>(`/api/v1/users/${userId}/avatar`, { method: 'PUT', body: form })
  },
  updateOwnAvatar(file: File) {
    const form = new FormData()
    form.append('file', file)
    return request<User>('/api/v1/auth/avatar', { method: 'PUT', body: form })
  },
  uploadRoomAvatar(roomId: string, file: File) {
    const form = new FormData()
    form.append('file', file)
    return request<Room>(`/api/v1/rooms/${roomId}/avatar`, { method: 'PUT', body: form })
  },
  updateRoom(roomId: string, name: string) {
    return request<Room>(`/api/v1/rooms/${roomId}`, {
      method: 'PATCH', body: JSON.stringify({ name }),
    })
  },
  adminActivate(userId: string) {
    return request<User>(`/api/v1/admin/users/${userId}/activate`, { method: 'POST' })
  },
  adminDeactivate(userId: string) {
    return request<User>(`/api/v1/admin/users/${userId}/deactivate`, { method: 'POST' })
  },
  adminUpdateAccountStatus(userId: string, status: AccountStatus) {
    return request<User>(`/api/v1/admin/users/${userId}/status`, {
      method: 'PATCH', body: JSON.stringify({ status }),
    })
  },
  adminRooms() {
    return request<Room[]>('/api/v1/admin/rooms')
  },
  adminUpdateRoom(roomId: string, input: { name?: string; displayName?: string; readOnly?: boolean; hidden?: boolean }) {
    return request<Room>(`/api/v1/admin/rooms/${roomId}`, { method: 'PATCH', body: JSON.stringify(input) })
  },
  toggleRoomFavorite(roomId: string) {
    return request<Room>(`/api/v1/rooms/${roomId}/favorite`, { method: 'POST' })
  },
  adminMembers(roomId: string) {
    return request<RoomMember[]>(`/api/v1/admin/rooms/${roomId}/members`)
  },
  adminAddMember(roomId: string, userId: string) {
    return request<RoomMember>(`/api/v1/admin/rooms/${roomId}/members`, {
      method: 'POST', body: JSON.stringify({ userId }),
    })
  },
  adminRemoveMember(roomId: string, userId: string) {
    return request<void>(`/api/v1/admin/rooms/${roomId}/members/${userId}`, { method: 'DELETE' })
  },
  adminUpdateMemberRole(roomId: string, userId: string, role: string) {
    return request<RoomMember>(`/api/v1/admin/rooms/${roomId}/members/${userId}`, {
      method: 'PATCH', body: JSON.stringify({ userId, role }),
    })
  },
  adminApiTokens() {
    return request<ApiTokenMetadata[]>('/api/v1/admin/api-tokens')
  },
  adminCreateApiToken(username: string, password: string, expirationDate: string) {
    return request<{ token: string; metadata: ApiTokenMetadata }>('/api/v1/admin/api-tokens', {
      method: 'POST', body: JSON.stringify({ username, password, expirationDate }),
    })
  },
  adminRevokeApiToken(id: string) {
    return request<void>(`/api/v1/admin/api-tokens/${id}`, { method: 'DELETE' })
  },
  adminAudit(filters: { user?: string; action?: string; resource?: string; from?: string; to?: string }, page = 0, size = 25) {
    const params = new URLSearchParams({ page: String(page), size: String(size) })
    Object.entries(filters).forEach(([key, value]) => { if (value?.trim()) params.set(key, value.trim()) })
    return request<AdminPage<AuditEntry>>(`/api/v1/admin/audit?${params}`)
  },
  adminAuditOptions() {
    return request<AuditOptions>('/api/v1/admin/audit/options')
  },
  adminMonitoringMetrics(days: number = 7) {
    return request<MonitoringMetrics>(`/api/v1/admin/monitoring/metrics?days=${days}`)
  },
  adminMessageTimeSeries(period: MessageTimeSeriesPeriod = 'DAYS_7') {
    return request<MessageTimeSeriesResponse>(`/api/v1/admin/monitoring/messages-timeseries?period=${period}`)
  },
  adminAttachmentTimeSeries(period: MessageTimeSeriesPeriod = 'DAYS_7') {
    return request<AttachmentTimeSeriesResponse>(`/api/v1/admin/monitoring/attachments-timeseries?period=${period}`)
  },
  adminEngagementInsights(period: MessageTimeSeriesPeriod = 'DAYS_7') {
    return request<EngagementInsights>(`/api/v1/admin/monitoring/engagement?period=${period}`)
  },
  getMaxUploadBytes() {
    return cachedMaxUploadBytes
  },
  setMaxUploadBytes(bytes: number) {
    if (Number.isFinite(bytes) && bytes > 0) {
      cachedMaxUploadBytes = bytes
    }
  },
  getAudioTranscriptionEnabled() {
    return cachedAudioTranscriptionEnabled
  },
  setAudioTranscriptionEnabled(enabled: boolean) {
    cachedAudioTranscriptionEnabled = enabled
    audioTranscriptionSubscribers.forEach((cb) => cb(enabled))
  },
  subscribeAudioTranscription(callback: (enabled: boolean) => void) {
    audioTranscriptionSubscribers.add(callback)
    callback(cachedAudioTranscriptionEnabled)
    return () => {
      audioTranscriptionSubscribers.delete(callback)
    }
  },
  async serverInfo() {
    const info = await request<ServerInfo>('/api/public/server-info')
    if (typeof info.maxUploadBytes === 'number' && info.maxUploadBytes > 0) {
      cachedMaxUploadBytes = info.maxUploadBytes
    }
    if (typeof info.audioTranscriptionEnabled === 'boolean') {
      api.setAudioTranscriptionEnabled(info.audioTranscriptionEnabled)
    }
    return info
  },
  async adminSettings() {
    const settings = await request<AppSettings>('/api/v1/admin/settings')
    if (typeof settings.maxUploadBytes === 'number' && settings.maxUploadBytes > 0) {
      cachedMaxUploadBytes = settings.maxUploadBytes
    }
    return settings
  },
  async adminUpdateSettings(input: AppSettings) {
    const settings = await request<AppSettings>('/api/v1/admin/settings', { method: 'PUT', body: JSON.stringify(input) })
    if (typeof settings.maxUploadBytes === 'number' && settings.maxUploadBytes > 0) {
      cachedMaxUploadBytes = settings.maxUploadBytes
    }
    return settings
  },
  userDirectory(q?: string) {
    const url = q && q.trim() ? `/api/v1/users/directory?q=${encodeURIComponent(q.trim())}` : '/api/v1/users/directory'
    return request<DirectoryUser[]>(url)
  },
  addMember(roomId: string, userId: string, role?: string) {
    return request<RoomMember>(`/api/v1/rooms/${roomId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId, role }),
    })
  },
  updateMemberRole(roomId: string, userId: string, role: string) {
    return request<RoomMember>(`/api/v1/rooms/${roomId}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ userId, role }),
    })
  },
  room(id: string) {
    return request<Room>(`/api/v1/rooms/${id}`)
  },
  createRoom(name: string, displayName: string, type: string) {
    return request<Room>('/api/v1/rooms', {
      method: 'POST',
      body: JSON.stringify({ name, displayName: displayName || undefined, type }),
    })
  },
  pinMessage(roomId: string, messageId: string) {
    return request<Room>(`/api/v1/rooms/${roomId}/pin/${messageId}`, {
      method: 'POST',
    })
  },
  unpinMessage(roomId: string) {
    return request<Room>(`/api/v1/rooms/${roomId}/pin`, {
      method: 'DELETE',
    })
  },
  createDm(userId: string) {
    return request<Room>('/api/v1/direct-messages', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    })
  },
  members(roomId: string) {
    return request<RoomMember[]>(`/api/v1/rooms/${roomId}/members`)
  },
  removeMember(roomId: string, userId: string) {
    return request<void>(`/api/v1/rooms/${roomId}/members/${userId}`, { method: 'DELETE' })
  },
  messages(roomId: string, limit = 50, before?: string) {
    const q = new URLSearchParams({ limit: String(limit) })
    if (before) q.set('before', before)
    return request<MessageHistory>(`/api/v1/rooms/${roomId}/messages?${q}`)
  },
  messageWindow(roomId: string, options: { targetId?: string; cursor?: MessageCursor; direction?: 'older' | 'newer' } = {}) {
    const q = new URLSearchParams()
    if (options.targetId) q.set('targetId', options.targetId)
    if (options.cursor) { q.set('date', options.cursor.date); q.set('cursorId', options.cursor.id) }
    if (options.direction) q.set('direction', options.direction)
    return request<MessageWindow>(`/api/v1/rooms/${roomId}/messages/window?${q}`)
  },
  searchMessages(roomId: string, query: string) {
    return request<Message[]>(`/api/v1/rooms/${roomId}/messages/search?q=${encodeURIComponent(query)}`)
  },
  toggleMessageFavorite(messageId: string) {
    return request<{ favorite: boolean }>(`/api/v1/messages/${messageId}/favorite`, { method: 'POST' })
  },
  removeMessageFavorite(messageId: string) {
    return request<{ favorite: boolean }>(`/api/v1/messages/${messageId}/favorite`, { method: 'DELETE' })
  },
  getRoomFavoriteMessageIds(roomId: string) {
    return request<string[]>(`/api/v1/rooms/${roomId}/messages/favorite-ids`)
  },
  getFavoriteMessages(roomId?: string) {
    const q = roomId ? `?roomId=${encodeURIComponent(roomId)}` : ''
    return request<FavoriteMessage[]>(`/api/v1/messages/favorites${q}`)
  },
  messageReaders(messageId: string) {
    return request<ReadReceipt[]>(`/api/v1/messages/${messageId}/readers`)
  },
  roomFiles(roomId: string) {
    return request<RoomFile[]>(`/api/v1/rooms/${roomId}/files`)
  },
  markRoomRead(roomId: string) {
    return request<void>(`/api/v1/rooms/${roomId}/read`, { method: 'POST' })
  },
  markRoomUnread(roomId: string) {
    return request<Room>(`/api/v1/rooms/${roomId}/unread`, { method: 'POST' })
  },
  readReceiptSetting() {
    return request<{ enabled: boolean }>('/api/v1/settings/read-receipts')
  },
  setReadReceiptSetting(enabled: boolean) {
    return request<{ enabled: boolean }>('/api/v1/settings/read-receipts', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    })
  },
  audioTranscriptionSetting() {
    return request<{ enabled: boolean }>('/api/v1/settings/audio-transcription').then((res) => {
      api.setAudioTranscriptionEnabled(res.enabled)
      return res
    })
  },
  setAudioTranscriptionSetting(enabled: boolean) {
    return request<{ enabled: boolean }>('/api/v1/settings/audio-transcription', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }).then((res) => {
      api.setAudioTranscriptionEnabled(res.enabled)
      return res
    })
  },
  transcriptionSetting() {
    return this.audioTranscriptionSetting()
  },
  setTranscriptionSetting(enabled: boolean) {
    return this.setAudioTranscriptionSetting(enabled)
  },
  sendMessage(roomId: string, content: string, parentMessageId?: string, forwardedMessageId?: string) {
    return request<Message>(`/api/v1/rooms/${roomId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, ...(parentMessageId ? { parentMessageId } : {}), ...(forwardedMessageId ? { forwardedMessageId } : {}) }),
    })
  },
  createPoll(roomId: string, input: { question: string; options: string[]; allowMultiple: boolean }) {
    return request<Message>(`/api/v1/rooms/${roomId}/polls`, { method: 'POST', body: JSON.stringify(input) })
  },
  votePoll(pollId: string, optionId: string) {
    return request<Message>(`/api/v1/polls/${pollId}/votes`, { method: 'POST', body: JSON.stringify({ optionId }) })
  },
  toggleReaction(messageId: string, emoji: string) {
    return request<MessageReaction>(`/api/v1/messages/${messageId}/reactions`, {
      method: 'POST', body: JSON.stringify({ emoji }),
    })
  },
  deleteMessage(messageId: string) {
    return request<Message>(`/api/v1/messages/${messageId}`, { method: 'DELETE' })
  },
  updateMessage(messageId: string, content: string) {
    return request<Message>(`/api/v1/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    })
  },
  uploadFile(
    roomId: string,
    file: File,
    content?: string,
    options?: {
      onProgress?: (loaded: number, total: number, percent: number) => void
      signal?: AbortSignal
    },
  ): Promise<Message> {
    const form = new FormData()
    form.append('file', file)
    if (content?.trim()) form.append('content', content.trim())

    return new Promise<Message>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${apiBase()}/api/v1/rooms/${roomId}/files`, true)

      const activeToken = getAuthToken()
      if (activeToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${activeToken}`)
      }

      if (options?.signal) {
        if (options.signal.aborted) {
          reject(new ApiError(0, 'UPLOAD_ABORTED', 'Envio cancelado'))
          return
        }
        options.signal.addEventListener(
          'abort',
          () => {
            xhr.abort()
          },
          { once: true },
        )
      }

      xhr.upload.onprogress = (event) => {
        const total = event.lengthComputable && event.total > 0 ? event.total : file.size
        const loaded = Math.min(event.loaded, total)
        const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0
        options?.onProgress?.(loaded, total, percent)
      }

      xhr.onload = () => {
        let body: { data?: Message; error?: { code?: string; message?: string } } | null = null
        if (xhr.responseText) {
          try {
            body = JSON.parse(xhr.responseText)
          } catch {
            body = null
          }
        }
        if (xhr.status >= 200 && xhr.status < 300 && body?.data) {
          resolve(body.data)
          return
        }
        const err = body?.error
        const fallbackMsg =
          xhr.status === 413
            ? 'Arquivo excede o limite de tamanho permitido'
            : `Falha ao enviar arquivo (Erro ${xhr.status || 'de rede'})`
        reject(new ApiError(xhr.status, err?.code ?? 'REQUEST_FAILED', err?.message ?? fallbackMsg))
      }

      xhr.onerror = () => {
        reject(new ApiError(0, 'NETWORK_ERROR', 'Falha na conexão durante o envio do arquivo'))
      }

      xhr.ontimeout = () => {
        reject(new ApiError(0, 'TIMEOUT', 'Tempo limite esgotado durante o envio do arquivo'))
      }

      xhr.onabort = () => {
        reject(new ApiError(0, 'UPLOAD_ABORTED', 'Envio cancelado'))
      }

      xhr.send(form)
    })
  },
  async downloadFile(fileId: string): Promise<Blob> {
    const maxRetries = 3
    const delays = [300, 700, 1500]
    let lastError: unknown
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fetchBlob(`/api/v1/files/${fileId}`)
      } catch (err) {
        lastError = err
        const isTransient = err instanceof ApiError && (err.status === 404 || err.status >= 500)
        if (attempt < maxRetries && isTransient) {
          await new Promise((resolve) => setTimeout(resolve, delays[attempt] ?? 1000))
          continue
        }
        throw err
      }
    }
    throw lastError
  },
  async fetchBlob(path: string): Promise<Blob> {
    return fetchBlob(path)
  },
  pushPublicKey() {
    return request<{ publicKey: string }>('/api/v1/push/public-key')
  },
  pushSubscribe(subscription: { endpoint: string; p256dh: string; auth: string }) {
    return request<{ id: string; endpoint: string; createdAt: string }>('/api/v1/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(subscription),
    })
  },
  pushUnsubscribe(endpoint: string, token?: string) {
    return request<void>('/api/v1/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }, token)
  },
}

export function wsUrl(): string {
  const base = apiBase().replace(/^http/, 'ws')
  return `${base}/ws?token=${encodeURIComponent(getAuthToken() ?? '')}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const

export function formatWeekday(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : (WEEKDAYS[d.getDay()] ?? '')
}

export function formatDay(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  if (sameDay) return `hoje, ${dateStr}`
  const weekday = WEEKDAYS[d.getDay()]
  return `${weekday}, ${dateStr}`
}

export function formatFullTimestamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const weekday = WEEKDAYS[d.getDay()]
  const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const timeStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  return `${weekday}, ${dateStr} às ${timeStr}`
}

export function userAvatarPath(userId: string): string {
  return `/api/v1/users/${userId}/avatar`
}

export function roomAvatarPath(roomId: string): string {
  return `/api/v1/rooms/${roomId}/avatar`
}
