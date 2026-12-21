import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react'
import { api, ApiError, formatDay, formatFullTimestamp, formatTime, formatUploadSize, roomAvatarPath, userAvatarPath } from '../../api'
import type { FavoriteMessage, Message, PresenceStatus, PublicProfile, Room, RoomFile, RoomMember, User } from '../../api'
import { filterMentionMembers } from '../../utils/mentions'
import { detectLanguage, formatHtml, formatJson } from '../../CodeBlock'
import { isAudioFile as isAudioFileLike } from '../../utils/attachmentKind'
import { copyText, resolvePaste } from '../../utils/clipboard'
import { clearRoomDraft, readRoomDraft, saveRoomDraft } from '../../utils/drafts'
import { attachmentBlobCache } from '../../utils/attachmentCache'
import {
  classifyGrowth,
  isNearBottom,
  NEAR_BOTTOM_THRESHOLD_PX,
  shouldShowScrollToBottom,
} from '../../utils/messageScroll'
import type { GrowthSource } from '../../utils/messageScroll'
import type { DmPartner, PendingUploadItem, TypingUser } from '../../types'
import { getRoomIcon, ROOM_ICON, roomDisplayName, roomSubtitle } from '../../utils/room'
import { isMobilePlatform } from '../../utils/pwa'
import {
  IconArrowLeft,
  IconClip,
  IconCode,
  IconHeart,
  IconPencil,
  IconPin,
  IconPlus,
  IconSearch,
  IconSend,
  IconStop,
  IconAudioWave,
  IconTrash,
  NoEntryIcon,
  PersonIcon,
} from '../icons'
import { ForwardMessageModal } from '../modals/ForwardMessageModal'
import { ImageEditorModal } from '../modals/ImageEditorModal'
import { MediaCarouselModal } from '../modals/MediaCarouselModal'
import { AddMembersModal, MembersModal, RemoveMembersModal } from '../modals/MembersModal'
import { CreatePollModal } from '../modals/PollModals'
import { ReadReceiptsModal } from '../modals/ReadReceiptsModal'
import { RespondToReportModal } from '../modals/ReportIssueModal'
import { RoomEditModal } from '../modals/RoomEditModal'
import { AudioRecordButton, useAudioRecorder } from './AudioRecordButton'
import { AvatarImage, initials } from './AvatarImage'
import { ComposerActionBox, ComposerEditingAttachments, ComposerPendingAttachments } from './ComposerActionBox'
import { EmojiButton } from './EmojiButton'
import { MessageRow } from './MessageRow'
import { RoomFavoritesPanel } from './RoomFavoritesPanel'
import { RoomFilesPanel } from './RoomFilesPanel'
import { formatRecordingTime, formatTypingText, TypingDots } from './TypingIndicator'
import { RoomInfoCard, UserProfileCard } from './UserProfileCard'
import { resolveQuotedOriginName } from '../../utils/privateReply'
import { extractRoomMedia } from '../../utils/mediaCarousel'
import { groupMessagesByDay } from '../../utils/messageOrder'
import { shouldLoadPreviousOnScroll } from '../../utils/messageNavigation'

const SEARCH_DEBOUNCE_MS = 400
const DRAFT_SAVE_DEBOUNCE_MS = 400
const LOAD_PREVIOUS_SCROLL_THRESHOLD = 96
const POPOVER_MARGIN = 12
const POPOVER_WIDTH = 560
/** Altura desejada pelos cards: avatar + dados + lista rolável de salas em comum. */
const PROFILE_CARD_BUDGET = 560
const ROOM_INFO_CARD_BUDGET = 420

/**
 * Ancora um card flutuante logo abaixo do elemento clicado, mantendo-o inteiro
 * dentro da área visível: em telas estreitas centraliza e no desktop trava o
 * `top` para que sobre espaço suficiente, limitando o `left` à largura da janela.
 */
function popoverAnchor(target: EventTarget | null, budget: number) {
  const rect = (target as HTMLElement | null)?.getBoundingClientRect()
  const anchor = rect ?? { bottom: 24 + POPOVER_MARGIN, left: POPOVER_MARGIN }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const safeTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0
  const width = Math.min(POPOVER_WIDTH, vw - POPOVER_MARGIN * 2)
  const minTop = POPOVER_MARGIN + safeTop
  if (vw <= 760) {
    return { top: Math.max(minTop, Math.min(anchor.bottom + 8, 24 + safeTop)), left: Math.round((vw - width) / 2) }
  }
  const maxTop = Math.max(minTop, vh - Math.min(budget, vh - POPOVER_MARGIN * 2) - POPOVER_MARGIN)
  return {
    top: Math.min(maxTop, Math.max(minTop, anchor.bottom + 8)),
    left: Math.min(vw - width - POPOVER_MARGIN, Math.max(POPOVER_MARGIN, anchor.left)),
  }
}

export interface RoomViewProps {
  room: Room
  rooms: Room[]
  messages: Message[]
  loading: boolean
  forceScrollRequest: number
  hasMore: boolean
  loadMore: () => Promise<boolean>
  hasNewer: boolean
  loadNewer: () => Promise<boolean>
  loadLatest: () => Promise<boolean>
  composing: boolean
  online: boolean
  me: User
  myAvatarVersion: string
  avatarVersions: Record<string, string>
  typingUsers?: Record<string, TypingUser>
  onTyping?: (isTyping: boolean) => void
  onBack: () => void
  onSend: (content: string, parentMessageId?: string, attachments?: File[]) => Promise<boolean>
  onInitialPositioned: () => void
  onDelete: (msg: Message) => void
  onMessageUpdated: (message: Message) => void
  onReaction: (message: Message, emoji: string) => void
  onStartDm: (userId: string, partner?: Omit<DmPartner, 'userId'>) => void
  notify: (text: string, anchor?: 'content' | 'modal') => void
  readReceiptsEnabled: boolean
  transcriptionEnabled: boolean
  onSearchResult: (messageId: string) => Promise<boolean>
  onPollUpdated: (message: Message) => void
  onRoomUpdated: (room: Room) => void
  onOpenRoom: (roomId: string) => void
  onMarkUnread?: (roomId: string) => void
  pendingUploads?: PendingUploadItem[]
  onRetryUpload?: (tempId: string) => void
  onCancelUpload?: (tempId: string) => void
  initialTargetMessageId?: string | null
  onClearTargetMessageId?: () => void
  favoriteUpdate?: { roomId: string; messageId: string; favorite: boolean; timestamp: number } | null
  initialQuotedMessage?: Message | null
  onClearInitialQuotedMessage?: () => void
  onReplyPrivate?: (message: Message, originRoom: Room) => void
  onJumpToRoomMessage?: (roomId: string, messageId: string) => void
}

export function RoomView({
  room,
  rooms,
  messages,
  loading,
  forceScrollRequest,
  hasMore,
  loadMore,
  hasNewer,
  loadNewer,
  loadLatest,
  composing,
  online,
  me,
  myAvatarVersion,
  avatarVersions,
  typingUsers,
  onTyping,
  onBack,
  onSend,
  onInitialPositioned,
  onDelete,
  onMessageUpdated,
  onReaction,
  onStartDm,
  notify,
  readReceiptsEnabled,
  transcriptionEnabled,
  onSearchResult,
  onPollUpdated,
  onRoomUpdated,
  onOpenRoom,
  onMarkUnread,
  pendingUploads = [],
  onRetryUpload,
  onCancelUpload,
  initialTargetMessageId,
  onClearTargetMessageId,
  favoriteUpdate,
  initialQuotedMessage,
  onClearInitialQuotedMessage,
  onReplyPrivate,
  onJumpToRoomMessage,
}: RoomViewProps) {
  const isPendingDm = room.id.startsWith('pending:')
  const typingText = formatTypingText(typingUsers, room.type === 'DIRECT')
  const modalNotify = useCallback((text: string) => notify(text, 'modal'), [notify])
  const lastTypingSentRef = useRef(0)
  const typingTimeoutRef = useRef<number | null>(null)
  const stopTypingTimeoutRef = useRef<number | null>(null)

  const stopTyping = useCallback((immediate: boolean = false) => {
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = null
    }
    if (stopTypingTimeoutRef.current !== null) {
      window.clearTimeout(stopTypingTimeoutRef.current)
      stopTypingTimeoutRef.current = null
    }
    lastTypingSentRef.current = 0
    if (immediate) {
      onTyping?.(false)
    } else {
      stopTypingTimeoutRef.current = window.setTimeout(() => {
        onTyping?.(false)
      }, 1500)
    }
  }, [onTyping])

  const notifyTyping = useCallback(() => {
    if (stopTypingTimeoutRef.current !== null) {
      window.clearTimeout(stopTypingTimeoutRef.current)
      stopTypingTimeoutRef.current = null
    }
    const now = Date.now()
    if (now - lastTypingSentRef.current > 1800) {
      lastTypingSentRef.current = now
      onTyping?.(true)
    }
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current)
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      stopTyping(false)
    }, 4000)
  }, [onTyping, stopTyping])

  useEffect(() => {
    return () => {
      stopTyping(true)
    }
  }, [room.id, stopTyping])

  const [draft, setDraft] = useState('')
  const [composerExpanded, setComposerExpanded] = useState(false)
  const [pendingAttachments, setPendingAttachments] = useState<File[]>([])
  const [pendingAttachmentUrls, setPendingAttachmentUrls] = useState<string[]>([])
  const [editingImageState, setEditingImageState] = useState<{ file: File } | null>(null)
  const latestDraftRef = useRef(draft)
  const latestAttachmentsRef = useRef(pendingAttachments)
  const draftRoomRef = useRef(room.id)
  const draftUserRef = useRef(me.id)
  const editingDraftRef = useRef(false)
  const hydratedDraftScopeRef = useRef<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [editingMessage, setEditingMessage] = useState<Message | null>(null)
  const [readMessageId, setReadMessageId] = useState<string | null>(null)
  const [quotedMessage, setQuotedMessage] = useState<Message | null>(null)
  const [selectedForwardIds, setSelectedForwardIds] = useState<Set<string>>(() => new Set())
  const [forwardBatch, setForwardBatch] = useState<Message[] | null>(null)
  const [respondMessage, setRespondMessage] = useState<Message | null>(null)
  const [pinnedActionId, setPinnedActionId] = useState<string | null>(null)
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null)
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [profileCommonRooms, setProfileCommonRooms] = useState<Room[]>([])
  const [profileCommonRoomsLoading, setProfileCommonRoomsLoading] = useState(false)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profilePosition, setProfilePosition] = useState({ top: 80, left: 24 })
  const [roomInfoOpen, setRoomInfoOpen] = useState(false)
  const [roomInfoPosition, setRoomInfoPosition] = useState({ top: 80, left: 24 })
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([])
  const [mention, setMention] = useState<{ start: number; end: number; query: string } | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [codeBlock, setCodeBlock] = useState<{ start: number; end: number; text: string } | null>(null)
  const [pollOpen, setPollOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Message[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchedQuery, setSearchedQuery] = useState<string | null>(null)
  const searchTimeoutRef = useRef<number | null>(null)
  const searchRequestIdRef = useRef(0)
  const isSearchLoadingRef = useRef(false)
  const inFlightSearchQueryRef = useRef<string | null>(null)
  const [filesOpen, setFilesOpen] = useState(false)
  const [roomFiles, setRoomFiles] = useState<RoomFile[]>([])
  const [filesLoading, setFilesLoading] = useState(false)
  const [filesError, setFilesError] = useState<string | null>(null)
  const [filesQuery, setFilesQuery] = useState('')
  const [filesType, setFilesType] = useState('ALL')
  const [carouselMediaId, setCarouselMediaId] = useState<string | null>(null)
  const roomMediaItems = useMemo(() => extractRoomMedia(roomFiles, messages), [roomFiles, messages])
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const [favoriteMessageIds, setFavoriteMessageIds] = useState<Set<string>>(new Set())
  const [favorites, setFavorites] = useState<FavoriteMessage[]>([])
  const [favoritesLoading, setFavoritesLoading] = useState(false)
  const [favoritesError, setFavoritesError] = useState<string | null>(null)
  const [favoritesQuery, setFavoritesQuery] = useState('')
  const messageListRef = useRef<HTMLDivElement>(null)
  const pendingOlderScrollRef = useRef<{ oldScrollHeight: number; oldScrollTop: number } | null>(null)
  const navigationTargetRef = useRef<string | null>(null)
  const touchStartYRef = useRef<number | null>(null)
  const scrollToBottomOnLoadRef = useRef(true)
  const forceScrollToBottomRef = useRef(false)
  const wasNearBottomRef = useRef(true)
  const [loadingPrevious, setLoadingPrevious] = useState(false)
  const loadingPreviousRef = useRef(false)
  const loadPreviousRequestRef = useRef(0)
  const [audioResetKey, setAudioResetKey] = useState(0)
  const [audioMode, setAudioMode] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [conversationReady, setConversationReady] = useState(false)
  const [showScrollToBottom, setShowScrollToBottom] = useState(false)
  const [dragDepth, setDragDepth] = useState(0)
  const isDragActive = dragDepth > 0
  const fileInputRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const roomHeaderMenuRef = useRef<HTMLDivElement>(null)
  const [roomHeaderMenuOpen, setRoomHeaderMenuOpen] = useState(false)
  const readOnlyAccount = me.accountStatus === 'READ_ONLY'
  const isRoomOwner =
    room.type !== 'DIRECT' &&
    roomMembers.some((member) => member.userId === me.id && member.active && member.role === 'OWNER')
  const isAdmin = me.roles.includes('ADMIN')
  const muted = readOnlyAccount || (room.readOnly && !isAdmin && !isRoomOwner) || !online
  const emptyCodeBlock = /^```\s*\n\s*\n?\s*```$/.test(draft.trim())
  // Em edição, uma mensagem com anexo pode ser salva sem legenda, já que o
  // arquivo continua na mensagem.
  const editingAttachments = editingMessage?.attachments ?? (editingMessage?.attachment ? [editingMessage.attachment] : [])
  const canSubmit = (!!draft.trim() || pendingAttachments.length > 0 || editingAttachments.length > 0) && !emptyCodeBlock
  const isBugReportsRoom = room.name === 'bug-reports'
  const canWriteInRoom = !readOnlyAccount && (!room.readOnly || isAdmin || isRoomOwner)
  const canRespondToReport = isBugReportsRoom && isAdmin
  const canManageRoom = room.type !== 'DIRECT' && (isRoomOwner || isAdmin)
  const isMember = roomMembers.some((member) => member.userId === me.id)

  useEffect(() => {
    const handlePresence = (e: Event) => {
      const detail = (e as CustomEvent<{ userId: string; status: PresenceStatus }>).detail
      if (detail?.userId) {
        setProfile((current) =>
          current && current.id === detail.userId ? { ...current, presenceStatus: detail.status } : current,
        )
      }
    }
    window.addEventListener('konnix:presence', handlePresence)
    return () => window.removeEventListener('konnix:presence', handlePresence)
  }, [])

  useEffect(() => {
    if (!roomHeaderMenuOpen) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (roomHeaderMenuRef.current && !roomHeaderMenuRef.current.contains(e.target as Node)) {
        setRoomHeaderMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [roomHeaderMenuOpen])

  const onRecordingChange = useCallback((recording: boolean, elapsedSeconds: number) => {
    setAudioMode(recording)
    setRecordingSeconds(recording ? elapsedSeconds : 0)
  }, [])

  const addPendingAttachments = useCallback(
    (files: File[], openEditor = true) => {
      if (files.length === 0 || editingMessage) return
      const maxUploadBytes = api.getMaxUploadBytes()
      const validFiles: File[] = []
      for (const file of files) {
        if (file.size > maxUploadBytes) {
          notify(
            `O arquivo "${file.name}" (${formatUploadSize(file.size)}) excede o limite máximo permitido de ${formatUploadSize(maxUploadBytes)}`,
          )
        } else {
          validFiles.push(file)
        }
      }
      if (validFiles.length === 0) return

      const imageFile = openEditor ? validFiles.find((f) => f.type.startsWith('image/')) : null

      setPendingAttachments((current) => {
        const next = [...current]
        for (const file of validFiles) {
          if (next.length >= 10) break
          if (
            !next.some(
              (item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified,
            )
          ) {
            next.push(file)
          }
        }
        return next
      })

      if (imageFile) {
        setEditingImageState((current) => current || { file: imageFile })
      }
    },
    [editingMessage, notify],
  )

  const handleEditorClose = useCallback(() => {
    setEditingImageState(null)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  const handleEditorSaveDraft = useCallback((editedFile: File) => {
    setPendingAttachments((current) => {
      const original = editingImageState?.file
      if (!original) return [...current, editedFile]
      const index = current.findIndex(
        (f) => f === original || (f.name === original.name && f.size === original.size),
      )
      if (index >= 0) {
        const next = [...current]
        next[index] = editedFile
        return next
      }
      return [...current, editedFile]
    })
    setEditingImageState(null)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [editingImageState])

  const handleEditorSend = useCallback(
    async (editedFile: File, caption: string) => {
      stopTyping(true)
      if (muted) return
      forceScrollToBottomRef.current = true
      const original = editingImageState?.file
      const quoted = quotedMessage

      setPendingAttachments((current) => {
        if (!original) return current
        return current.filter(
          (f) => !(f === original || (f.name === original.name && f.size === original.size)),
        )
      })
      setDraft('')
      setQuotedMessage(null)
      setEditingImageState(null)

      const sent = await onSend(caption, quoted?.id, [editedFile])
      if (!sent) {
        forceScrollToBottomRef.current = false
        setDraft(caption)
        setQuotedMessage(quoted)
        setPendingAttachments((current) => [...current, editedFile])
      } else {
        void clearRoomDraft(me.id, room.id)
      }
    },
    [editingImageState, muted, onSend, quotedMessage, stopTyping, me.id, room.id],
  )

  const audioRecorder = useAudioRecorder({
    resetKey: audioResetKey,
    onRecordingChange,
    onDone: (file) => {
      addPendingAttachments([file])
      setAudioMode(false)
    },
    onError: notify,
  })

  useEffect(() => {
    setAudioResetKey((key) => key + 1)
  }, [room.id])

  useEffect(() => {
    const urls = pendingAttachments.map((file) => URL.createObjectURL(file))
    setPendingAttachmentUrls(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [pendingAttachments])

  useEffect(() => {
    if (room.type === 'DIRECT') {
      setRoomMembers([])
      return
    }
    let active = true
    api
      .members(room.id)
      .then((members) => {
        if (active) setRoomMembers(members)
      })
      .catch(() => {
        if (active) setRoomMembers([])
      })
    return () => {
      active = false
    }
  }, [room.id, room.type])

  const mentionOpen = mention !== null
  useEffect(() => {
    if (!mentionOpen || room.type === 'DIRECT') return
    let active = true
    void api.members(room.id).then((members) => {
      if (active) setRoomMembers(members)
    }).catch(() => undefined)
    return () => { active = false }
  }, [mentionOpen, room.id, room.type])

  const validMentionUsernames = useMemo(() => {
    const set = new Set<string>()
    if (me && me.accountStatus !== 'DISABLED' && me.username) {
      set.add(me.username.toLowerCase())
    }
    if (room.type === 'DIRECT') {
      if (room.directPartner && room.directPartner.accountStatus !== 'DISABLED' && room.directPartner.username) {
        set.add(room.directPartner.username.toLowerCase())
      }
    } else {
      for (const member of roomMembers) {
        if (member.active && member.accountStatus !== 'DISABLED' && member.username) {
          set.add(member.username.toLowerCase())
        }
      }
    }
    return set
  }, [room, roomMembers, me])

  const mentionOptions = useMemo(() => {
    if (!mention) return []
    const query = mention.query.toLowerCase()
    if (room.type === 'DIRECT') {
      if (
        room.directPartner &&
        room.directPartner.accountStatus !== 'DISABLED' &&
        room.directPartner.userId !== me.id
      ) {
        const partnerName = `${room.directPartner.username} ${room.directPartner.name}`.toLowerCase()
        if (partnerName.includes(query)) {
          return [
            {
              id: room.directPartner.userId,
              userId: room.directPartner.userId,
              username: room.directPartner.username,
              name: room.directPartner.name,
              role: 'MEMBER',
              joinedAt: '',
              active: true,
              accountStatus: room.directPartner.accountStatus,
            },
          ]
        }
      }
      return []
    }
    return filterMentionMembers(roomMembers, me.id, query)
  }, [mention, room, roomMembers, me.id])

  useLayoutEffect(() => {
    scrollToBottomOnLoadRef.current = true
    forceScrollToBottomRef.current = false
    wasNearBottomRef.current = true
    pendingOlderScrollRef.current = null
    navigationTargetRef.current = null
    loadPreviousRequestRef.current += 1
    loadingPreviousRef.current = false
    setLoadingPrevious(false)
    setConversationReady(false)
    setShowScrollToBottom(false)
  }, [room.id])

  useEffect(() => {
    // Não expandir teclado ao entrar numa conversa em dispositivos mobile/touch
    const isTouchOrMobile =
      typeof window !== 'undefined' &&
      (isMobilePlatform() ||
        window.matchMedia('(pointer: coarse)').matches ||
        window.matchMedia('(max-width: 768px)').matches)
    if (isTouchOrMobile) return

    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [room.id])

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onViewportChange = () => {
      if (wasNearBottomRef.current && messageListRef.current) {
        messageListRef.current.scrollTop = messageListRef.current.scrollHeight
      }
    }
    vv.addEventListener('resize', onViewportChange)
    vv.addEventListener('scroll', onViewportChange)
    return () => {
      vv.removeEventListener('resize', onViewportChange)
      vv.removeEventListener('scroll', onViewportChange)
    }
  }, [])

  useEffect(() => {
    if (forceScrollRequest > 0) forceScrollToBottomRef.current = true
  }, [forceScrollRequest])

  useLayoutEffect(() => {
    if (loading) return
    const container = messageListRef.current
    if (!container) return

    if (messages.length === 0) {
      if (scrollToBottomOnLoadRef.current) {
        scrollToBottomOnLoadRef.current = false
        setConversationReady(true)
        onInitialPositioned()
      }
      return
    }

    if (navigationTargetRef.current) {
      const target = Array.from(container.querySelectorAll<HTMLElement>('[data-message-id]'))
        .find((element) => element.dataset.messageId === navigationTargetRef.current)
      target?.scrollIntoView({ behavior: 'instant', block: 'center' })
      return
    }

    if (pendingOlderScrollRef.current) {
      const { oldScrollHeight, oldScrollTop } = pendingOlderScrollRef.current
      pendingOlderScrollRef.current = null
      container.scrollTop = container.scrollHeight - oldScrollHeight + oldScrollTop
      setLoadingPrevious(false)
      return
    }

    const scrollToBottom = () => {
      if (container) container.scrollTop = container.scrollHeight
    }

    const observeMediaAndLayout = () => {
      let active = true
      let lastScrollHeight = container.scrollHeight
      const boundMedia = new Set<HTMLElement>()

      const wasAtBottomBeforeGrowth = () => {
        return container.scrollTop + container.clientHeight >= lastScrollHeight - NEAR_BOTTOM_THRESHOLD_PX
      }

      /**
       * Mantém o usuário preso ao fim da conversa quando a lista cresce.
       *
       * `source` decide se o crescimento merece esse acompanhamento: conteúdo
       * novo no fim (`tail`) e crescimento sem origem identificável
       * (`desconhecido`) acompanham; expansão dentro de uma mensagem já existente
       * (`message`, como abrir a transcrição de um áudio) não, para não arrancar o
       * usuário do ponto que ele está lendo.
       */
      const adjustIfNeeded = (source: GrowthSource) => {
        if (!active || !container) return
        const newScrollHeight = container.scrollHeight
        if (
          newScrollHeight > lastScrollHeight &&
          source !== 'message' &&
          wasAtBottomBeforeGrowth()
        ) {
          container.scrollTop = newScrollHeight
          wasNearBottomRef.current = true
        }
        lastScrollHeight = newScrollHeight
      }

      const onMediaLoad = () => adjustIfNeeded('desconhecido')

      const bindMedia = (elements: HTMLElement[]) => {
        elements.forEach((el) => {
          if (!boundMedia.has(el)) {
            boundMedia.add(el)
            el.addEventListener('load', onMediaLoad)
            el.addEventListener('error', onMediaLoad)
            el.addEventListener('loadeddata', onMediaLoad)
          }
        })
      }

      const scanAndBindMedia = () => {
        const elements = Array.from(container.querySelectorAll<HTMLElement>('img, video, audio'))
        bindMedia(elements)
      }

      scanAndBindMedia()

      const mutationObserver =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver((records) => {
              if (!active) return
              scanAndBindMedia()
              adjustIfNeeded(classifyGrowth(records))
            })
          : null
      mutationObserver?.observe(container, { childList: true, subtree: true })

      const resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => adjustIfNeeded('desconhecido'))
          : null
      resizeObserver?.observe(container)
      const content = container.querySelector('.message-list-content')
      if (content) resizeObserver?.observe(content)

      return () => {
        active = false
        mutationObserver?.disconnect()
        resizeObserver?.disconnect()
        boundMedia.forEach((el) => {
          el.removeEventListener('load', onMediaLoad)
          el.removeEventListener('error', onMediaLoad)
          el.removeEventListener('loadeddata', onMediaLoad)
        })
        boundMedia.clear()
      }
    }

    if (scrollToBottomOnLoadRef.current) {
      scrollToBottomOnLoadRef.current = false
      forceScrollToBottomRef.current = false
      wasNearBottomRef.current = true
      scrollToBottom()
      setConversationReady(true)
      onInitialPositioned()
      return observeMediaAndLayout()
    }

    if (forceScrollToBottomRef.current) {
      forceScrollToBottomRef.current = false
      wasNearBottomRef.current = true
      scrollToBottom()
      return observeMediaAndLayout()
    }

    if (wasNearBottomRef.current) {
      scrollToBottom()
      return observeMediaAndLayout()
    }
  }, [loading, messages, room.id, onInitialPositioned])

  useEffect(() => {
    latestDraftRef.current = draft
    latestAttachmentsRef.current = pendingAttachments
    editingDraftRef.current = editingMessage !== null
  }, [draft, pendingAttachments, editingMessage])

  useEffect(() => {
    // Salva o rascunho da conversa que está sendo deixada antes de hidratar a próxima.
    if ((draftRoomRef.current !== room.id || draftUserRef.current !== me.id) && !editingDraftRef.current) {
      void saveRoomDraft(draftUserRef.current, draftRoomRef.current, latestDraftRef.current, latestAttachmentsRef.current)
    }
    draftRoomRef.current = room.id
    draftUserRef.current = me.id
    hydratedDraftScopeRef.current = null
    setDraft('')
    setPendingAttachments([])
    setEditingMessage(null)
    setComposerExpanded(false)
    setQuotedMessage(initialQuotedMessage ?? null)
    setSelectedForwardIds(new Set())
    setForwardBatch(null)
    setPinnedActionId(null)
    setHighlightedMessageId(null)
    setSearchOpen(false)
    setSearchQuery('')
    setSearchResults([])
    setSearchedQuery(null)
    if (searchTimeoutRef.current !== null) {
      window.clearTimeout(searchTimeoutRef.current)
      searchTimeoutRef.current = null
    }
    searchRequestIdRef.current++
    isSearchLoadingRef.current = false
    inFlightSearchQueryRef.current = null
    setFilesOpen(false)
    setRoomFiles([])
    setFilesError(null)
    setFilesQuery('')
    setFilesType('ALL')
    setRoomInfoOpen(false)

    // O rascunho mora em IndexedDB, então a hidratação é assíncrona: só liberamos a
    // persistência depois de aplicar o conteúdo, evitando sobrescrever o rascunho
    // salvo da sala com o estado vazio do compositor.
    let active = true
    readRoomDraft(me.id, room.id).then((stored) => {
      if (!active) return
      hydratedDraftScopeRef.current = `${me.id}::${room.id}`
      setDraft(stored.text)
      setPendingAttachments(stored.attachments)
    })
    return () => {
      active = false
    }
  }, [room.id, me.id])

  useEffect(() => {
    if (editingMessage) return
    if (hydratedDraftScopeRef.current !== `${me.id}::${room.id}`) return
    const timer = window.setTimeout(
      () => void saveRoomDraft(me.id, room.id, draft, pendingAttachments),
      DRAFT_SAVE_DEBOUNCE_MS,
    )
    return () => window.clearTimeout(timer)
  }, [draft, pendingAttachments, room.id, me.id, editingMessage])

  useEffect(() => {
    return () => {
      if (editingDraftRef.current) return
      void saveRoomDraft(me.id, room.id, latestDraftRef.current, latestAttachmentsRef.current)
    }
  }, [me.id, room.id])

  useEffect(() => {
    if (isPendingDm) {
      setFavoriteMessageIds(new Set())
      return
    }
    let active = true
    api
      .getRoomFavoriteMessageIds(room.id)
      .then((ids) => {
        if (active) setFavoriteMessageIds(new Set(ids))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [room.id, isPendingDm])

  const loadFavorites = useCallback(async () => {
    if (isPendingDm) return
    setFavoritesLoading(true)
    setFavoritesError(null)
    try {
      const data = await api.getFavoriteMessages(room.id)
      setFavorites(data)
    } catch (err) {
      setFavoritesError(err instanceof ApiError ? err.message : 'Falha ao carregar favoritas')
    } finally {
      setFavoritesLoading(false)
    }
  }, [room.id, isPendingDm])

  useEffect(() => {
    if (!favoriteUpdate || favoriteUpdate.roomId !== room.id) return
    setFavoriteMessageIds((prev) => {
      const next = new Set(prev)
      if (favoriteUpdate.favorite) {
        next.add(favoriteUpdate.messageId)
      } else {
        next.delete(favoriteUpdate.messageId)
      }
      return next
    })
    if (!favoriteUpdate.favorite) {
      setFavorites((prev) => prev.filter((f) => f.message.id !== favoriteUpdate.messageId))
    } else if (favoritesOpen) {
      void loadFavorites()
    }
  }, [favoriteUpdate, room.id, favoritesOpen, loadFavorites])

  // Purgar anexos de mensagens apagadas de roomFiles e do cache de blobs em memória
  useEffect(() => {
    const deletedAttIds = new Set<string>()
    for (const msg of messages) {
      if (msg.deletedAt) {
        const list = msg.attachments ?? (msg.attachment ? [msg.attachment] : [])
        for (const att of list) {
          if (att?.id) deletedAttIds.add(att.id)
        }
      }
    }
    if (deletedAttIds.size > 0) {
      setRoomFiles((prev) => {
        const next = prev.filter((file) => !deletedAttIds.has(file.id))
        return next.length === prev.length ? prev : next
      })
      for (const id of deletedAttIds) {
        attachmentBlobCache.delete(id)
      }
    }
  }, [messages])

  const loadRoomFiles = useCallback(async () => {
    setFilesLoading(true)
    setFilesError(null)
    try {
      setRoomFiles(await api.roomFiles(room.id))
    } catch (error) {
      setRoomFiles([])
      setFilesError(error instanceof ApiError ? error.message : 'Não foi possível carregar os arquivos da conversa')
    } finally {
      setFilesLoading(false)
    }
  }, [room.id])

  const handleOpenMedia = useCallback(
    (mediaId: string) => {
      setCarouselMediaId(mediaId)
      void loadRoomFiles()
    },
    [loadRoomFiles],
  )

  const toggleFiles = () => {
    setFilesOpen((open) => {
      const next = !open
      if (next) {
        setFavoritesOpen(false)
        void loadRoomFiles()
      }
      return next
    })
  }

  const toggleFavorites = () => {
    setFavoritesOpen((open) => {
      const next = !open
      if (next) {
        setFilesOpen(false)
        setSearchOpen(false)
        void loadFavorites()
      }
      return next
    })
  }

  const handleToggleFavorite = useCallback(
    async (msg: Message) => {
      const isFav = favoriteMessageIds.has(msg.id)
      setFavoriteMessageIds((prev) => {
        const next = new Set(prev)
        if (isFav) {
          next.delete(msg.id)
        } else {
          next.add(msg.id)
        }
        return next
      })
      try {
        if (isFav) {
          await api.removeMessageFavorite(msg.id)
          setFavorites((prev) => prev.filter((f) => f.message.id !== msg.id))
          notify('Mensagem removida dos favoritos')
        } else {
          await api.toggleMessageFavorite(msg.id)
          notify('Mensagem adicionada aos favoritos')
          if (favoritesOpen) {
            void loadFavorites()
          }
        }
      } catch (err) {
        setFavoriteMessageIds((prev) => {
          const next = new Set(prev)
          if (isFav) {
            next.add(msg.id)
          } else {
            next.delete(msg.id)
          }
          return next
        })
        notify(err instanceof ApiError ? err.message : 'Erro ao atualizar favorito')
      }
    },
    [favoriteMessageIds, notify, favoritesOpen, loadFavorites],
  )

  const handleRemoveFavoriteFromPanel = useCallback(
    async (messageId: string) => {
      setFavoriteMessageIds((prev) => {
        const next = new Set(prev)
        next.delete(messageId)
        return next
      })
      setFavorites((prev) => prev.filter((f) => f.message.id !== messageId))
      try {
        await api.removeMessageFavorite(messageId)
        notify('Mensagem removida dos favoritos')
      } catch (err) {
        notify(err instanceof ApiError ? err.message : 'Erro ao remover favorito')
        void loadFavorites()
      }
    },
    [notify, loadFavorites],
  )

  useEffect(() => {
    if (searchOpen) requestAnimationFrame(() => searchInputRef.current?.focus())
  }, [searchOpen])

  const jumpToMessage = useCallback(async (messageId: string) => {
    if (!await onSearchResult(messageId)) return
    navigationTargetRef.current = messageId
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const element = Array.from(messageListRef.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [])
      .find((item) => item.dataset.messageId === messageId)
    if (!element) return
    navigationTargetRef.current = messageId
    pendingOlderScrollRef.current = null
    wasNearBottomRef.current = false
    element.scrollIntoView({ behavior: 'instant', block: 'center' })
    setHighlightedMessageId(messageId)
    window.setTimeout(() => setHighlightedMessageId(null), 2200)
  }, [onSearchResult])

  useEffect(() => {
    if (!initialTargetMessageId || !conversationReady) return
    jumpToMessage(initialTargetMessageId)
    onClearTargetMessageId?.()
  }, [initialTargetMessageId, conversationReady, jumpToMessage, onClearTargetMessageId])

  const executeSearch = useCallback(
    async (rawQuery: string) => {
      if (searchTimeoutRef.current !== null) {
        window.clearTimeout(searchTimeoutRef.current)
        searchTimeoutRef.current = null
      }
      const query = rawQuery.trim()
      if (!query) {
        setSearchResults([])
        setSearchedQuery(null)
        isSearchLoadingRef.current = false
        setSearchLoading(false)
        inFlightSearchQueryRef.current = null
        return
      }
      if (isSearchLoadingRef.current && inFlightSearchQueryRef.current === query) {
        return
      }
      const requestId = ++searchRequestIdRef.current
      inFlightSearchQueryRef.current = query
      isSearchLoadingRef.current = true
      setSearchLoading(true)
      try {
        const results = await api.searchMessages(room.id, query)
        if (searchRequestIdRef.current === requestId) {
          setSearchResults(results)
          setSearchedQuery(query)
        }
      } catch {
        if (searchRequestIdRef.current === requestId) {
          notify('Não foi possível pesquisar nesta conversa')
          setSearchResults([])
          setSearchedQuery(query)
        }
      } finally {
        if (searchRequestIdRef.current === requestId) {
          inFlightSearchQueryRef.current = null
          isSearchLoadingRef.current = false
          setSearchLoading(false)
        }
      }
    },
    [room.id, notify],
  )

  useEffect(() => {
    if (!searchOpen) {
      if (searchTimeoutRef.current !== null) {
        window.clearTimeout(searchTimeoutRef.current)
        searchTimeoutRef.current = null
      }
      return
    }

    const query = searchQuery.trim()
    if (!query) {
      if (searchTimeoutRef.current !== null) {
        window.clearTimeout(searchTimeoutRef.current)
        searchTimeoutRef.current = null
      }
      setSearchResults([])
      setSearchedQuery(null)
      isSearchLoadingRef.current = false
      setSearchLoading(false)
      inFlightSearchQueryRef.current = null
      return
    }

    if (searchTimeoutRef.current !== null) {
      window.clearTimeout(searchTimeoutRef.current)
    }

    searchTimeoutRef.current = window.setTimeout(() => {
      searchTimeoutRef.current = null
      void executeSearch(query)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      if (searchTimeoutRef.current !== null) {
        window.clearTimeout(searchTimeoutRef.current)
        searchTimeoutRef.current = null
      }
    }
  }, [searchQuery, searchOpen, executeSearch])

  const searchConversation = useCallback(() => {
    void executeSearch(searchQuery)
  }, [executeSearch, searchQuery])

  const openSearchResult = (result: Message) => {
    pendingOlderScrollRef.current = null
    wasNearBottomRef.current = false
    setSearchOpen(false)
    setSearchResults([])
    setSearchedQuery(null)
    requestAnimationFrame(() => requestAnimationFrame(() => jumpToMessage(result.id)))
  }

  const canManagePin = room.type !== 'DIRECT' && (isRoomOwner || me.roles.includes('ADMIN'))

  const handlePin = useCallback(async (message: Message) => {
    try {
      const updated = await api.pinMessage(room.id, message.id)
      onRoomUpdated(updated)
      notify('Mensagem fixada')
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Não foi possível fixar a mensagem')
    }
  }, [room.id, onRoomUpdated, notify])

  const handleUnpin = useCallback(async () => {
    try {
      const updated = await api.unpinMessage(room.id)
      onRoomUpdated(updated)
      notify('Mensagem desafixada')
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Não foi possível desafixar a mensagem')
    }
  }, [room.id, onRoomUpdated, notify])

  const handleJumpToPinned = () => {
    if (!room.pinnedMessage) return
    const msg = room.pinnedMessage
    pendingOlderScrollRef.current = null
    wasNearBottomRef.current = false
    requestAnimationFrame(() => requestAnimationFrame(() => jumpToMessage(msg.id)))
  }

  const grouped = useMemo(() => {
    return groupMessagesByDay(messages, formatDay)
  }, [messages])

  const selectedForwardMessages = useMemo(() => {
    if (readOnlyAccount || selectedForwardIds.size === 0) return []
    return grouped.flatMap(({ items }) => items.filter((message) =>
      selectedForwardIds.has(message.id) && !message.deletedAt && message.messageType !== 'SYSTEM',
    ))
  }, [grouped, selectedForwardIds, readOnlyAccount])

  const hasDragFiles = (e: ReactDragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

  const handleDragEnter = (e: ReactDragEvent) => {
    if (!hasDragFiles(e)) return
    e.preventDefault()
    setDragDepth((depth) => depth + 1)
  }

  const handleDragOver = (e: ReactDragEvent) => {
    if (hasDragFiles(e)) e.preventDefault()
  }

  const handleDragLeave = (e: ReactDragEvent) => {
    if (!hasDragFiles(e)) return
    setDragDepth((depth) => Math.max(0, depth - 1))
  }

  const handleDrop = (e: ReactDragEvent) => {
    setDragDepth(0)
    if (!hasDragFiles(e)) return
    e.preventDefault()
    addPendingAttachments(Array.from(e.dataTransfer?.files ?? []).slice(0, 10))
  }

  const submit = async () => {
    stopTyping(true)
    if (muted || composing) return
    if (editingMessage) {
      if (!canSubmit) return
      try {
        const updated = await api.updateMessage(editingMessage.id, draft.trim())
        onMessageUpdated(updated)
        setEditingMessage(null)
        setDraft('')
        setComposerExpanded(false)
        requestAnimationFrame(() => inputRef.current?.focus())
      } catch (error) {
        notify(error instanceof ApiError ? error.message : 'Não foi possível editar a mensagem')
      }
      return
    }
    if (!draft.trim() && pendingAttachments.length === 0) return
    const sendingAttachments = pendingAttachments.length > 0
    forceScrollToBottomRef.current = true
    const content = draft
    const attachmentList = pendingAttachments
    const quoted = quotedMessage
    setDraft('')
    setPendingAttachments([])
    setCodeBlock(null)
    setQuotedMessage(null)
    setComposerExpanded(false)
    const sent = await onSend(content, quoted?.id, attachmentList)
    if (!sent) {
      forceScrollToBottomRef.current = false
      setDraft(content)
      setPendingAttachments(attachmentList)
      setQuotedMessage(quoted)
    } else {
      void clearRoomDraft(me.id, room.id)
      if (sendingAttachments) {
        forceScrollToBottomRef.current = true
      }
    }
  }

  const startEditing = useCallback((message: Message) => {
    setEditingMessage(message)
    setDraft(message.content)
    setPendingAttachments([])
    setCodeBlock(null)
    setQuotedMessage(null)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  const cancelEditing = () => {
    stopTyping()
    setEditingMessage(null)
    setDraft('')
    setComposerExpanded(false)
    setCodeBlock(null)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const showProfile = useCallback(async (userId: string, event?: ReactMouseEvent) => {
    if (event) setProfilePosition(popoverAnchor(event.currentTarget, PROFILE_CARD_BUDGET))
    setProfileLoading(true)
    setProfileCommonRoomsLoading(true)
    const currentRoomIsCommon =
      room.type !== 'DIRECT' && roomMembers.some((member) => member.userId === userId && member.active)
    setProfileCommonRooms(currentRoomIsCommon ? [room] : [])
    const [profileResult, commonRoomsResult] = await Promise.allSettled([
      api.userProfile(userId),
      api.commonRooms(userId),
    ])
    if (profileResult.status === 'fulfilled') setProfile(profileResult.value)
    else {
      setProfile(null)
      notify('Não foi possível carregar o perfil')
    }
    setProfileLoading(false)
    if (commonRoomsResult.status === 'fulfilled') {
      const roomsById = new Map(commonRoomsResult.value.map((commonRoom) => [commonRoom.id, commonRoom]))
      if (currentRoomIsCommon) roomsById.set(room.id, room)
      setProfileCommonRooms([...roomsById.values()])
    }
    setProfileCommonRoomsLoading(false)
  }, [room, roomMembers, notify])

  const showRoomInfo = (event: ReactMouseEvent) => {
    setRoomInfoPosition(popoverAnchor(event.currentTarget, ROOM_INFO_CARD_BUDGET))
    setProfile(null)
    void api.members(room.id).then(setRoomMembers).catch(() => undefined)
    setRoomInfoOpen(true)
  }

  const updateDraft = (value: string, cursor: number | null = null) => {
    setDraft(value)
    if (value.trim().length > 0) {
      notifyTyping()
    } else {
      stopTyping()
      setComposerExpanded(false)
      setCodeBlock(null)
    }
    if (room.type === 'DIRECT') {
      setMention(null)
      return
    }
    if (cursor === null) return
    const beforeCursor = value.slice(0, cursor)
    const match = beforeCursor.match(/(^|\s)@([a-zA-Z0-9._-]*)$/)
    if (!match) {
      setMention(null)
      return
    }
    setMention({ start: cursor - match[2].length - 1, end: cursor, query: match[2] })
    setMentionIndex(0)
  }

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    const max = codeBlock ? 420 : composerExpanded ? 280 : 140
    const lineCap = draft.includes('\n') ? max : Math.max(max, 360)
    el.style.height = `${Math.min(el.scrollHeight, lineCap)}px`
  }, [draft, composerExpanded, codeBlock, room.id])

  const chooseMention = (member: RoomMember) => {
    if (!mention) return
    const replacement = `@${member.username} `
    const next = draft.slice(0, mention.start) + replacement + draft.slice(mention.end)
    setDraft(next)
    setMention(null)
    requestAnimationFrame(() => {
      const position = mention.start + replacement.length
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(position, position)
    })
  }

  const insertText = (text: string) => {
    const el = inputRef.current
    const start = el?.selectionStart ?? draft.length
    const end = el?.selectionEnd ?? start
    const next = draft.slice(0, start) + text + draft.slice(end)
    setDraft(next)
    requestAnimationFrame(() => {
      el?.focus()
      const pos = start + text.length
      el?.setSelectionRange(pos, pos)
    })
  }

  const toggleCode = () => {
    if (codeBlock && draft.slice(codeBlock.start, codeBlock.end) === codeBlock.text) {
      setDraft(draft.slice(0, codeBlock.start) + draft.slice(codeBlock.end))
      setCodeBlock(null)
      inputRef.current?.focus()
      return
    }
    const el = inputRef.current
    const start = el?.selectionStart ?? draft.length
    const sel = el?.selectionEnd ?? start
    const selected = draft.slice(start, sel)

    let content = selected
    let langTag = ''

    if (selected.trim().length > 0) {
      const detected = detectLanguage(selected)
      if (detected.lang === 'markup') {
        content = formatHtml(selected)
        langTag = 'html'
      } else if (detected.lang === 'json') {
        content = formatJson(selected)
        langTag = 'json'
      } else if (detected.lang !== 'plaintext') {
        langTag = detected.lang === 'javascript' ? 'js' : detected.lang === 'typescript' ? 'ts' : detected.lang
      }
    }

    const block = '```' + (langTag ? langTag + '\n' : '\n') + (content || ' ') + '\n```'
    const next = draft.slice(0, start) + block + draft.slice(sel)
    setDraft(next)
    setCodeBlock({ start, end: start + block.length, text: block })
    requestAnimationFrame(() => {
      el?.focus()
      const pos = start + 3 + (langTag ? langTag.length + 1 : 1)
      el?.setSelectionRange(pos, pos + (content || ' ').length)
    })
  }

  const clearDraft = () => {
    setDraft('')
    void clearRoomDraft(me.id, room.id)
    setPendingAttachments([])
    setEditingMessage(null)
    setComposerExpanded(false)
    setCodeBlock(null)
    setQuotedMessage(null)
    setAudioMode(false)
    setAudioResetKey((key) => key + 1)
    audioRecorder.stop()
    inputRef.current?.focus()
  }

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboard = e.clipboardData
    if (!clipboard) return

    const itemFiles = Array.from(clipboard.items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null)
    const action = resolvePaste({
      plainText: clipboard.getData('text/plain'),
      files: itemFiles.length > 0 ? itemFiles : Array.from(clipboard.files),
    })

    if (action.type === 'files') {
      e.preventDefault()
      addPendingAttachments(action.files)
    }
  }

  const visibleFiles = roomFiles.filter((file) => {
    const queryMatches =
      !filesQuery.trim() || file.originalName.toLowerCase().includes(filesQuery.trim().toLowerCase())
    if (filesType === 'IMAGES') return queryMatches && file.mimeType?.startsWith('image/')
    if (filesType === 'DOCUMENTS') {
      return (
        queryMatches &&
        (file.mimeType?.includes('pdf') ||
          file.mimeType?.includes('document') ||
          file.mimeType?.includes('word') ||
          /\.(pdf|docx?|odt|rtf|txt)$/i.test(file.originalName))
      )
    }
    if (filesType === 'AUDIO') return queryMatches && file.mimeType?.startsWith('audio/')
    if (filesType === 'VIDEO') return queryMatches && file.mimeType?.startsWith('video/')
    return queryMatches
  })

  // Stabilized callbacks for memoized MessageRow
  const handleQuote = useCallback((m: Message) => {
    setQuotedMessage(m)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [])

  const handleForward = useCallback((m: Message) => {
    setSelectedForwardIds((ids) => ids.has(m.id) ? ids : new Set(ids).add(m.id))
  }, [])

  const toggleForward = useCallback((message: Message) => {
    setSelectedForwardIds((ids) => {
      const next = new Set(ids)
      if (next.has(message.id)) next.delete(message.id)
      else next.add(message.id)
      return next
    })
  }, [])

  const handleCopyMessage = useCallback(
    (m: Message) => {
      const attachments = m.attachments ?? (m.attachment ? [m.attachment] : [])
      // Anexo sem legenda tem o nome do arquivo no lugar do texto; nesse caso o
      // nome do arquivo é o que o usuário espera levar junto.
      const text = m.content.trim() || attachments.map((item) => item.originalName).join('\n')
      if (!text) return
      void copyText(text).then((copied) =>
        notify(copied ? 'Mensagem copiada' : 'Não foi possível copiar a mensagem'),
      )
    },
    [notify],
  )

  const handlePinAction = useCallback((msgId: string, pinned: boolean) => {
    setPinnedActionId(pinned ? msgId : null)
  }, [])

  const handleShowReads = useCallback((msgId: string) => {
    setReadMessageId(msgId)
  }, [])

  const handleReplyPrivate = useCallback(
    (msg: Message) => {
      onReplyPrivate?.(msg, room)
    },
    [onReplyPrivate, room],
  )

  const handleJumpToQuoted = useCallback(
    (messageId: string, originRoomId?: string | null) => {
      if (originRoomId && originRoomId !== room.id && onJumpToRoomMessage) {
        onJumpToRoomMessage(originRoomId, messageId)
      } else {
        jumpToMessage(messageId)
      }
    },
    [room.id, onJumpToRoomMessage, jumpToMessage],
  )

  useEffect(() => {
    if (!initialQuotedMessage) return
    setQuotedMessage(initialQuotedMessage)
    onClearInitialQuotedMessage?.()
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [initialQuotedMessage, onClearInitialQuotedMessage])

  const handleRespond = useCallback((m: Message) => {
    setRespondMessage(m)
  }, [])

  const handleReactionMessage = useCallback(
    (message: Message, emoji: string) => {
      onReaction(message, emoji)
    },
    [onReaction],
  )

  const handleVotePoll = useCallback(
    (message: Message, optionId: string) => {
      if (message.poll && onPollUpdated) {
        api.votePoll(message.poll.id, optionId)
          .then(onPollUpdated)
          .catch(() => notify('Não foi possível registrar o voto'))
      }
    },
    [onPollUpdated, notify],
  )

  const handleTogglePin = useCallback(
    (m: Message) => {
      if (room.pinnedMessage?.id === m.id) {
        void handleUnpin()
      } else {
        void handlePin(m)
      }
    },
    [room.pinnedMessage?.id, handleUnpin, handlePin],
  )

  const loadPrevious = useCallback(async () => {
    if (!conversationReady || !hasMore || loadingPreviousRef.current) return false

    const container = messageListRef.current
    if (!container) return false

    const requestId = ++loadPreviousRequestRef.current
    loadingPreviousRef.current = true
    setLoadingPrevious(true)
    pendingOlderScrollRef.current = {
      oldScrollHeight: container.scrollHeight,
      oldScrollTop: container.scrollTop,
    }

    try {
      const loaded = await loadMore()
      if (requestId !== loadPreviousRequestRef.current) return false
      if (!loaded) pendingOlderScrollRef.current = null
      return loaded
    } finally {
      if (requestId === loadPreviousRequestRef.current) {
        loadingPreviousRef.current = false
        setLoadingPrevious(false)
      }
    }
  }, [conversationReady, hasMore, loadMore])

  return (
    <div
      className={`room-view ${filesOpen ? 'files-open' : ''} ${favoritesOpen ? 'favorites-open' : ''} ${isDragActive ? 'room-drag-active' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className={`room-header ${searchOpen ? 'room-header-search-mode' : ''}`}>
        {searchOpen ? (
          <div className="room-header-search-bar">
            <button
              type="button"
              className="icon-btn room-search-back"
              onClick={() => {
                setSearchOpen(false)
                setSearchResults([])
                setSearchedQuery(null)
              }}
              aria-label="Fechar pesquisa"
            >
              <IconArrowLeft size={20} />
            </button>
            <div className="room-search-input-wrap">
              <span className="room-search-icon">
                <IconSearch size={15} />
              </span>
              <input
                ref={searchInputRef}
                className="room-search-input"
                value={searchQuery}
                placeholder="Pesquisar nesta conversa…"
                aria-label="Pesquisar nesta conversa"
                autoFocus
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    searchConversation()
                  }
                  if (event.key === 'Escape') {
                    setSearchOpen(false)
                    setSearchResults([])
                    setSearchedQuery(null)
                  }
                }}
              />
              {searchQuery.trim().length > 0 && (
                <button
                  type="button"
                  className="search-clear room-search-clear"
                  onClick={() => {
                    setSearchQuery('')
                    setSearchResults([])
                    setSearchedQuery(null)
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Limpar busca"
                >
                  ×
                </button>
              )}
            </div>
            <button
              type="button"
              className="icon-btn room-search-submit"
              onClick={searchConversation}
              disabled={searchLoading}
              aria-label="Pesquisar"
            >
              ⌕
            </button>
            {searchResults.length > 0 && (
              <div className="room-search-results">
                {searchResults.map((result) => (
                  <button type="button" key={result.id} onClick={() => openSearchResult(result)}>
                    <strong>{result.username}</strong>
                    <span>{result.content || result.attachment?.originalName || 'Anexo'}</span>
                    <small>{formatFullTimestamp(result.createdAt)}</small>
                  </button>
                ))}
              </div>
            )}
            {searchQuery.trim() &&
              !searchLoading &&
              searchedQuery === searchQuery.trim() &&
              searchResults.length === 0 && (
                <div className="room-search-results room-search-empty">Nenhuma mensagem encontrada.</div>
              )}
          </div>
        ) : (
          <>
            <button className="room-back icon-btn" onClick={onBack} aria-label="Voltar à lista">
              ‹
            </button>
            {room.type === 'DIRECT' ? (
              <button
                type="button"
                className="direct-header-contact"
                onClick={(event) => room.directPartner && void showProfile(room.directPartner.userId, event)}
              >
                <span className="room-header-avatar-wrap">
                  <AvatarImage
                    path={room.directPartner ? userAvatarPath(room.directPartner.userId) : null}
                    className="room-header-avatar"
                    fallback={<div className="room-header-icon">{ROOM_ICON.DIRECT}</div>}
                    alt={roomDisplayName(room)}
                  />
                  {room.directPartner && (
                    <span
                      className={`direct-presence-dot presence-${room.directPartner.presenceStatus}`}
                      aria-label={`Status: ${room.directPartner.presenceStatus}`}
                    />
                  )}
                </span>
                <div className="room-header-text">
                  <h2>{roomDisplayName(room)}</h2>
                  {typingText ? (
                    <span className="room-type typing-active">
                      {typingText}
                      <TypingDots />
                    </span>
                  ) : (
                    <span className="room-type">{roomSubtitle(room)}</span>
                  )}
                </div>
              </button>
            ) : (
              <button
                type="button"
                className="room-header-room-contact"
                onClick={showRoomInfo}
                aria-label={`Informações de ${roomDisplayName(room)}`}
              >
                <AvatarImage
                  path={`${roomAvatarPath(room.id)}?v=${encodeURIComponent(room.updatedAt)}`}
                  className="room-header-avatar"
                  fallback={<div className="room-header-icon">{getRoomIcon(room)}</div>}
                  alt={roomDisplayName(room)}
                />
                <div className="room-header-text">
                  <h2>{roomDisplayName(room)}</h2>
                  {typingText ? (
                    <span className="room-type typing-active">
                      {typingText}
                      <TypingDots />
                    </span>
                  ) : (
                    <span className="room-type">{roomSubtitle(room)}</span>
                  )}
                </div>
              </button>
            )}
            {room.readOnly && <span className="chip-chip">Somente leitura</span>}
            <div className="room-header-actions">
              <div className="room-header-desktop-actions">
                {canManageRoom && (
                  <>
                    <button
                      className="icon-btn header-edit"
                      onClick={() => setEditOpen(true)}
                      title={`Editar ${room.type === 'CHANNEL' ? 'canal' : 'grupo'}`}
                      aria-label={`Editar ${room.type === 'CHANNEL' ? 'canal' : 'grupo'}`}
                    >
                      <IconPencil size={18} />
                    </button>
                    <button
                      className="icon-btn header-add"
                      onClick={() => setAddOpen(true)}
                      title="Adicionar membros"
                      aria-label="Adicionar membros"
                    >
                      <PersonIcon size={20} />
                    </button>
                    <button
                      className="icon-btn header-remove"
                      onClick={() => setRemoveOpen(true)}
                      title="Remover membros"
                      aria-label="Remover membros"
                    >
                      <NoEntryIcon size={24} />
                    </button>
                  </>
                )}
                {room.type !== 'DIRECT' && !canManageRoom && isMember && (
                  <button
                    className="icon-btn header-add"
                    onClick={() => setMembersOpen(true)}
                    title="Ver membros"
                    aria-label="Ver membros"
                  >
                    <PersonIcon size={20} />
                  </button>
                )}
                <button
                  type="button"
                  className={`icon-btn favorite-room-trigger ${room.favorite ? 'active' : ''}`}
                  disabled={isPendingDm}
                  onClick={
                    isPendingDm
                      ? undefined
                      : () =>
                          void api
                            .toggleRoomFavorite(room.id)
                            .then((updated) =>
                              onRoomUpdated({
                                ...room,
                                favorite: updated.favorite,
                                directPartner: updated.directPartner ?? room.directPartner,
                              }),
                            )
                            .catch(() => notify('Não foi possível atualizar o favorito'))
                  }
                  title={room.favorite ? 'Remover dos favoritos' : 'Favoritar sala'}
                  aria-label={room.favorite ? 'Remover dos favoritos' : 'Favoritar sala'}
                  aria-pressed={room.favorite}
                >
                  {room.favorite ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  className="icon-btn room-files-trigger"
                  disabled={isPendingDm}
                  onClick={isPendingDm ? undefined : toggleFiles}
                  title="Arquivos da conversa"
                  aria-label="Arquivos da conversa"
                  aria-pressed={filesOpen}
                >
                  <IconClip size={18} />
                </button>
                <button
                  type="button"
                  className={`icon-btn room-favorites-trigger ${favoritesOpen ? 'active' : ''}`}
                  disabled={isPendingDm}
                  onClick={isPendingDm ? undefined : toggleFavorites}
                  title="Mensagens favoritas"
                  aria-label="Mensagens favoritas"
                  aria-pressed={favoritesOpen}
                >
                  <IconHeart size={18} filled={favoritesOpen} />
                </button>
              </div>

              <button
                type="button"
                className="icon-btn room-search-trigger"
                disabled={isPendingDm}
                onClick={
                  isPendingDm
                    ? undefined
                    : () => {
                        setSearchOpen(true)
                        requestAnimationFrame(() => searchInputRef.current?.focus())
                      }
                }
                title="Pesquisar na conversa"
                aria-label="Pesquisar na conversa"
              >
                <IconSearch size={17} />
              </button>

              <div className="room-header-mobile-menu" ref={roomHeaderMenuRef}>
                <button
                  type="button"
                  className={`icon-btn room-header-plus-btn ${roomHeaderMenuOpen ? 'active' : ''}`}
                  disabled={isPendingDm}
                  onClick={() => setRoomHeaderMenuOpen((v) => !v)}
                  title="Mais opções"
                  aria-label="Mais opções"
                  aria-expanded={roomHeaderMenuOpen}
                >
                  <IconPlus size={18} />
                </button>
                {roomHeaderMenuOpen && (
                  <div className="room-header-dropdown">
                    {canManageRoom && (
                      <button
                        className="room-header-dropdown-item"
                        onClick={() => {
                          setRoomHeaderMenuOpen(false)
                          setEditOpen(true)
                        }}
                      >
                        <IconPencil size={16} />
                        <span>Editar {room.type === 'CHANNEL' ? 'canal' : 'grupo'}</span>
                      </button>
                    )}
                    {canManageRoom && (
                      <button
                        className="room-header-dropdown-item"
                        onClick={() => {
                          setRoomHeaderMenuOpen(false)
                          setAddOpen(true)
                        }}
                      >
                        <PersonIcon size={16} />
                        <span>Adicionar membros</span>
                      </button>
                    )}
                    {canManageRoom && (
                      <button
                        className="room-header-dropdown-item"
                        onClick={() => {
                          setRoomHeaderMenuOpen(false)
                          setRemoveOpen(true)
                        }}
                      >
                        <NoEntryIcon size={18} />
                        <span>Remover membros</span>
                      </button>
                    )}
                    {room.type !== 'DIRECT' && !canManageRoom && isMember && (
                      <button
                        className="room-header-dropdown-item"
                        onClick={() => {
                          setRoomHeaderMenuOpen(false)
                          setMembersOpen(true)
                        }}
                      >
                        <PersonIcon size={16} />
                        <span>Ver membros</span>
                      </button>
                    )}
                    <button
                      className="room-header-dropdown-item"
                      disabled={isPendingDm}
                      onClick={() => {
                        setRoomHeaderMenuOpen(false)
                        void api
                          .toggleRoomFavorite(room.id)
                          .then((updated) =>
                            onRoomUpdated({
                              ...room,
                              favorite: updated.favorite,
                              directPartner: updated.directPartner ?? room.directPartner,
                            }),
                          )
                          .catch(() => notify('Não foi possível atualizar o favorito'))
                      }}
                    >
                      <span aria-hidden="true" style={{ fontSize: '1rem' }}>
                        {room.favorite ? '★' : '☆'}
                      </span>
                      <span>{room.favorite ? 'Remover dos favoritos' : 'Favoritar sala'}</span>
                    </button>
                    <button
                      className="room-header-dropdown-item"
                      disabled={isPendingDm}
                      onClick={() => {
                        if (isPendingDm) return
                        setRoomHeaderMenuOpen(false)
                        toggleFiles()
                      }}
                    >
                      <IconClip size={16} />
                      <span>Arquivos da conversa</span>
                    </button>
                    <button
                      className="room-header-dropdown-item"
                      disabled={isPendingDm}
                      onClick={() => {
                        if (isPendingDm) return
                        setRoomHeaderMenuOpen(false)
                        toggleFavorites()
                      }}
                    >
                      <IconHeart size={16} />
                      <span>Mensagens favoritas</span>
                    </button>
                    <button
                      className="room-header-dropdown-item"
                      disabled={isPendingDm}
                      onClick={() => {
                        if (isPendingDm) return
                        setRoomHeaderMenuOpen(false)
                        onMarkUnread?.(room.id)
                      }}
                    >
                      <span aria-hidden="true" style={{ fontSize: '1rem' }}>✉</span>
                      <span>Marcar como não lida</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {room.pinnedMessage && !room.pinnedMessage.deletedAt && (
        <div className="pinned-message-banner" role="region" aria-label="Mensagem fixada">
          <button
            type="button"
            className="pinned-message-content"
            onClick={handleJumpToPinned}
            title="Ir para a mensagem fixada"
          >
            <span className="pinned-icon" aria-hidden="true">
              <IconPin size={15} />
            </span>
            <div className="pinned-text-wrap">
              <span className="pinned-label">
                Mensagem fixada {room.pinnedMessage.username ? `• ${room.pinnedMessage.username}` : ''}
              </span>
              <span className="pinned-snippet">
                {room.pinnedMessage.content
                  ? room.pinnedMessage.content.replace(/\s+/g, ' ').trim()
                  : room.pinnedMessage.attachment
                  ? room.pinnedMessage.attachment.originalName || 'Anexo'
                  : room.pinnedMessage.poll
                  ? `📊 Enquete: ${room.pinnedMessage.poll.question}`
                  : 'Mensagem fixada'}
              </span>
            </div>
          </button>
          {canManagePin && (
            <button
              type="button"
              className="pinned-unpin-btn"
              onClick={(e) => {
                e.stopPropagation()
                void handleUnpin()
              }}
              title="Desafixar mensagem"
              aria-label="Desafixar mensagem"
            >
              ×
            </button>
          )}
        </div>
      )}

      {selectedForwardMessages.length > 0 && (
        <div className="forward-selection-bar" role="group" aria-label="Seleção para encaminhar">
          <strong role="status">
            {selectedForwardMessages.length === 1 ? '1 mensagem selecionada' : `${selectedForwardMessages.length} mensagens selecionadas`}
          </strong>
          <button type="button" className="btn-primary" onClick={() => setForwardBatch(selectedForwardMessages)}>
            Encaminhar
          </button>
          <button type="button" className="btn-ghost" onClick={() => setSelectedForwardIds(new Set())}>
            Cancelar
          </button>
        </div>
      )}

      <div
        className={`message-list ${conversationReady ? '' : 'message-list-initializing'}`}
        data-message-list
        ref={messageListRef}
        onWheel={(event) => {
          navigationTargetRef.current = null
          if (event.deltaY < 0 && event.currentTarget.scrollTop <= LOAD_PREVIOUS_SCROLL_THRESHOLD) void loadPrevious()
        }}
        onTouchStart={(event) => { navigationTargetRef.current = null; touchStartYRef.current = event.touches[0]?.clientY ?? null }}
        onTouchMove={(event) => {
          const y = event.touches[0]?.clientY
          if (y !== undefined && touchStartYRef.current !== null && y > touchStartYRef.current && event.currentTarget.scrollTop <= LOAD_PREVIOUS_SCROLL_THRESHOLD) void loadPrevious()
        }}
        onPointerDown={() => { navigationTargetRef.current = null }}
        onKeyDown={() => { navigationTargetRef.current = null }}
        onScroll={(event) => {
          const container = event.currentTarget
          if (!conversationReady || scrollToBottomOnLoadRef.current) {
            wasNearBottomRef.current = true
            return
          }
          const nearBottom = isNearBottom({
            scrollTop: container.scrollTop,
            scrollHeight: container.scrollHeight,
            clientHeight: container.clientHeight,
          })
          setShowScrollToBottom((visible) => hasNewer || shouldShowScrollToBottom(container, visible))
          if (hasNewer && nearBottom && !navigationTargetRef.current) { wasNearBottomRef.current = false; void loadNewer() }
          wasNearBottomRef.current = !hasNewer && !navigationTargetRef.current && nearBottom
          if (shouldLoadPreviousOnScroll(navigationTargetRef.current, container.scrollTop, LOAD_PREVIOUS_SCROLL_THRESHOLD)) {
            void loadPrevious()
          }
        }}
      >
        <div className="message-list-content">
          {loading && <div className="loading-row">Carregando…</div>}
          {hasMore && (
            <button
              className="btn-link"
              disabled={loadingPrevious}
              onClick={(event) => {
                event.currentTarget.blur()
                void loadPrevious()
              }}
            >
              {loadingPrevious ? 'Carregando mensagens anteriores…' : 'Carregar mensagens anteriores'}
            </button>
          )}
          {grouped.map((g) => (
            <div key={g.day} className="day-group">
              <div className="day-divider">
                <span>{g.day}</span>
              </div>
              {g.items.map((m) => (
                <MessageRow
                  key={m.id}
                  msg={m}
                  isMine={m.userId === me.id}
                  currentUsername={me.username}
                  currentUserId={me.id}
                  myAvatarVersion={myAvatarVersion}
                  avatarVersions={avatarVersions}
                  canWrite={!readOnlyAccount}
                  onDelete={onDelete}
                  onEdit={startEditing}
                  onShowProfile={showProfile}
                  onQuote={handleQuote}
                  onCopy={handleCopyMessage}
                  selectionMode={!readOnlyAccount && selectedForwardIds.size > 0}
                  forwardSelected={selectedForwardIds.has(m.id)}
                  onToggleForward={toggleForward}
                  onForward={handleForward}
                  onRespond={canRespondToReport ? handleRespond : undefined}
                  onReaction={handleReactionMessage}
                  actionPinned={pinnedActionId === m.id}
                  onPinAction={handlePinAction}
                  highlighted={highlightedMessageId === m.id}
                  onJumpToQuoted={handleJumpToQuoted}
                  readReceiptsEnabled={readReceiptsEnabled}
                  transcriptionEnabled={transcriptionEnabled}
                  onShowReads={handleShowReads}
                  onVotePoll={handleVotePoll}
                  canPin={canManagePin}
                  isPinned={room.pinnedMessage?.id === m.id}
                  onTogglePin={handleTogglePin}
                  validMentionUsernames={validMentionUsernames}
                  isFavorite={favoriteMessageIds.has(m.id)}
                  onToggleFavorite={handleToggleFavorite}
                  roomType={room.type}
                  onReplyPrivate={room.type !== 'DIRECT' && onReplyPrivate ? handleReplyPrivate : undefined}
                  onOpenMedia={handleOpenMedia}
                />
              ))}
            </div>
          ))}
          {pendingUploads.map((upload) => {
            const isAudioFile = isAudioFileLike(upload.file)
            const isImageFile = upload.file.type.startsWith('image/')
            const icon = isAudioFile ? '🎵' : isImageFile ? '🖼' : '📎'
            return (
              <div
                key={upload.tempId}
                className={`message mine message-uploading ${upload.status === 'error' ? 'message-upload-failed' : ''}`}
              >
                <div className="message-avatar-button" aria-hidden="true">
                  <AvatarImage
                    path={`${userAvatarPath(me.id)}?v=${encodeURIComponent(myAvatarVersion)}`}
                    className="msg-avatar"
                    fallback={<span className="msg-avatar">{initials(me.username)}</span>}
                    alt={me.username}
                  />
                </div>
                <div className="message-body">
                  <div className="message-meta">
                    <span className="message-time" title={formatFullTimestamp(upload.createdAt)}>{formatTime(upload.createdAt)}</span>
                    <span className="message-author-wrap">
                      <span className="message-author">{me.username}</span>
                    </span>
                    <span className="upload-status-pill">
                      {upload.status === 'error'
                        ? '⚠ Falha no envio'
                        : upload.status === 'processing'
                        ? 'Processando…'
                        : `Enviando ${upload.progress}%`}
                    </span>
                  </div>
                  <div className={`attachment attachment-upload-box ${upload.status === 'error' ? 'attachment-error' : ''}`}>
                    <span className={`attachment-icon ${isAudioFile ? 'audio' : 'generic'}`}>
                      {isAudioFile ? <IconAudioWave size={18} /> : icon}
                    </span>
                    <span className="attachment-body">
                      <strong>{isAudioFile ? 'Mensagem de voz' : upload.file.name}</strong>
                      {upload.status !== 'error' ? (
                        <>
                          <small>
                            {upload.status === 'processing'
                              ? `100% (${formatUploadSize(upload.totalBytes)}) • Finalizando no servidor…`
                              : `${upload.progress}% • ${formatUploadSize(upload.loadedBytes)} de ${formatUploadSize(upload.totalBytes)}`}
                          </small>
                          <div
                            className="upload-progress-track"
                            role="progressbar"
                            aria-valuenow={upload.progress}
                            aria-valuemin={0}
                            aria-valuemax={100}
                          >
                            <div
                              className={`upload-progress-fill ${upload.status === 'processing' ? 'processing' : ''}`}
                              style={{ width: `${Math.max(4, upload.progress)}%` }}
                            />
                          </div>
                          <div className="upload-actions-row">
                            <button
                              type="button"
                              className="attachment-cancel-btn"
                              onClick={() => onCancelUpload?.(upload.tempId)}
                            >
                              Cancelar envio
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <small className="attachment-errmsg">
                            {upload.errorMessage || 'Não foi possível concluir o envio deste arquivo.'}
                          </small>
                          <div className="upload-actions-row">
                            <button
                              type="button"
                              className="attachment-retry"
                              onClick={() => onRetryUpload?.(upload.tempId)}
                            >
                              🔄 Tentar novamente
                            </button>
                            <button
                              type="button"
                              className="attachment-cancel-btn"
                              onClick={() => onCancelUpload?.(upload.tempId)}
                            >
                              ✕ Remover
                            </button>
                          </div>
                        </>
                      )}
                    </span>
                  </div>
                  {upload.content && <div className="message-content">{upload.content}</div>}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {conversationReady && (showScrollToBottom || hasNewer) && (
        <div className="scroll-to-bottom-anchor">
          <button
            type="button"
            className="scroll-to-bottom-btn"
            aria-label="Ir para a mensagem mais recente"
            title="Ir para a mensagem mais recente"
            onClick={() => {
              navigationTargetRef.current = null
              pendingOlderScrollRef.current = null
              wasNearBottomRef.current = true
              if (hasNewer) {
                void loadLatest().then((loaded) => { if (loaded) { forceScrollToBottomRef.current = true; requestAnimationFrame(() => { if (messageListRef.current) messageListRef.current.scrollTop = messageListRef.current.scrollHeight }) } })
              } else if (messageListRef.current) messageListRef.current.scrollTop = messageListRef.current.scrollHeight
              setShowScrollToBottom(false)
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v16M5 13l7 7 7-7" />
            </svg>
          </button>
        </div>
      )}

      {canWriteInRoom ? (
        <div className={`composer ${readOnlyAccount ? 'account-read-only' : ''}`} data-composer>
          {readOnlyAccount && (
            <div className="account-read-only-message">
              <strong>Modo somente leitura</strong>
              <span>Você pode consultar esta conversa, mas não enviar mensagens.</span>
            </div>
          )}
          {editingMessage ? (
            <ComposerEditingAttachments attachments={editingAttachments} />
          ) : (
            <ComposerPendingAttachments
              files={pendingAttachments}
              urls={pendingAttachmentUrls}
              onRemove={(index) => setPendingAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}
              onEdit={(index) => setEditingImageState({ file: pendingAttachments[index] })}
            />
          )}
          {quotedMessage && (
            <div className="quote-preview">
              <div>
                <div className="quote-preview-header">
                  <strong>Respondendo a {quotedMessage.username || 'usuário'}</strong>
                  {resolveQuotedOriginName(quotedMessage, room.id, rooms) && (
                    <span className="quote-preview-origin">
                      em {resolveQuotedOriginName(quotedMessage, room.id, rooms)}
                    </span>
                  )}
                </div>
                <span>{quotedMessage.content || 'Anexo'}</span>
              </div>
              <button type="button" onClick={() => setQuotedMessage(null)} aria-label="Desvincular citação">
                ×
              </button>
            </div>
          )}
          {audioMode && (
            <div className="audio-recording-bar" role="status" aria-live="polite">
              <span className="audio-recording-label">
                <span className="audio-recording-indicator" aria-hidden="true" />
                Gravando áudio
              </span>
              <time className="audio-recording-time" dateTime={`PT${recordingSeconds}S`}>
                {formatRecordingTime(recordingSeconds)}
              </time>
              <button type="button" className="audio-recording-stop" onClick={audioRecorder.stop}>
                <IconStop size={15} /> <span>Parar</span>
              </button>
            </div>
          )}
          {typingText && (
            <div className="typing-indicator-bar" role="status" aria-live="polite">
              <TypingDots />
              <span>{typingText}</span>
            </div>
          )}
          <div className="composer-top">
            <EmojiButton disabled={muted} onPick={insertText} />
            <input
              ref={fileInputRef}
              type="file"
              className="file-input"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []).slice(0, 10)
                if (files.length > 0) {
                  addPendingAttachments(files)
                }
                e.target.value = ''
              }}
            />
            <textarea
              ref={inputRef}
              className={`composer-input ${composerExpanded ? 'composer-input-expanded' : ''} ${codeBlock ? 'composer-input-code' : ''} ${draft.includes('\n') ? 'composer-input-multiline' : ''}`}
              value={draft}
              onChange={(e) => updateDraft(e.target.value, e.target.selectionStart)}
              onKeyDown={(e) => {
                if (mention && mentionOptions.length > 0 && e.key === 'ArrowDown') {
                  e.preventDefault()
                  setMentionIndex((index) => (index + 1) % mentionOptions.length)
                  return
                }
                if (mention && mentionOptions.length > 0 && e.key === 'ArrowUp') {
                  e.preventDefault()
                  setMentionIndex((index) => (index - 1 + mentionOptions.length) % mentionOptions.length)
                  return
                }
                if (mention && mentionOptions.length > 0 && e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  chooseMention(mentionOptions[mentionIndex])
                  return
                }
                if (mention && e.key === 'Escape') {
                  e.preventDefault()
                  setMention(null)
                  return
                }
                if (e.key === 'Tab') {
                  e.preventDefault()
                  const el = inputRef.current
                  if (!el) return
                  const start = el.selectionStart
                  const end = el.selectionEnd
                  const val = draft

                  if (start !== end && val.slice(start, end).includes('\n')) {
                    const lineStart = val.lastIndexOf('\n', start - 1) + 1
                    const lineEnd = val.indexOf('\n', end) === -1 ? val.length : val.indexOf('\n', end)
                    const selectedText = val.slice(lineStart, lineEnd)
                    const lines = selectedText.split('\n')

                    if (e.shiftKey) {
                      const newLines = lines.map((l) => (l.startsWith('  ') ? l.slice(2) : l.startsWith(' ') ? l.slice(1) : l))
                      const newBlock = newLines.join('\n')
                      const next = val.slice(0, lineStart) + newBlock + val.slice(lineEnd)
                      updateDraft(next, start)
                      requestAnimationFrame(() => {
                        el.setSelectionRange(lineStart, lineStart + newBlock.length)
                      })
                    } else {
                      const newLines = lines.map((l) => '  ' + l)
                      const newBlock = newLines.join('\n')
                      const next = val.slice(0, lineStart) + newBlock + val.slice(lineEnd)
                      updateDraft(next, start + 2)
                      requestAnimationFrame(() => {
                        el.setSelectionRange(lineStart, lineStart + newBlock.length)
                      })
                    }
                  } else {
                    if (e.shiftKey) {
                      const lineStart = val.lastIndexOf('\n', start - 1) + 1
                      const beforeInLine = val.slice(lineStart, start)
                      if (beforeInLine.endsWith('  ')) {
                        const next = val.slice(0, start - 2) + val.slice(start)
                        updateDraft(next, start - 2)
                        requestAnimationFrame(() => {
                          el.setSelectionRange(start - 2, start - 2)
                        })
                      } else if (beforeInLine.endsWith(' ')) {
                        const next = val.slice(0, start - 1) + val.slice(start)
                        updateDraft(next, start - 1)
                        requestAnimationFrame(() => {
                          el.setSelectionRange(start - 1, start - 1)
                        })
                      }
                    } else {
                      const indent = '  '
                      const next = val.slice(0, start) + indent + val.slice(end)
                      updateDraft(next, start + indent.length)
                      requestAnimationFrame(() => {
                        el.setSelectionRange(start + indent.length, start + indent.length)
                      })
                    }
                  }
                  return
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  submit()
                } else if (e.key === 'Enter' && e.shiftKey) {
                  setComposerExpanded(true)
                  const el = inputRef.current
                  if (el) {
                    const start = el.selectionStart
                    const end = el.selectionEnd
                    const lineStart = draft.lastIndexOf('\n', start - 1) + 1
                    const currentLine = draft.slice(lineStart, start)
                    const indentMatch = currentLine.match(/^[ \t]+/)
                    if (indentMatch && indentMatch[0].length > 0) {
                      e.preventDefault()
                      const indent = indentMatch[0]
                      const next = draft.slice(0, start) + '\n' + indent + draft.slice(end)
                      updateDraft(next, start + 1 + indent.length)
                      requestAnimationFrame(() => {
                        el.setSelectionRange(start + 1 + indent.length, start + 1 + indent.length)
                      })
                    }
                  }
                }
              }}
              onFocus={() => {
                if (typeof window !== 'undefined') {
                  window.scrollTo(0, 0)
                  requestAnimationFrame(() => window.scrollTo(0, 0))
                  setTimeout(() => window.scrollTo(0, 0), 100)
                  setTimeout(() => window.scrollTo(0, 0), 300)
                }
                if (wasNearBottomRef.current && messageListRef.current) {
                  const list = messageListRef.current
                  requestAnimationFrame(() => {
                    list.scrollTop = list.scrollHeight
                  })
                  setTimeout(() => {
                    list.scrollTop = list.scrollHeight
                  }, 150)
                  setTimeout(() => {
                    list.scrollTop = list.scrollHeight
                  }, 350)
                }
              }}
              onPaste={handlePaste}
              placeholder={muted ? 'Sem conexão — envio desabilitado' : 'Escreva sua mensagem…'}
              disabled={muted}
              maxLength={10000}
              rows={1}
            />
            {mention && mentionOptions.length > 0 && (
              <div className="mention-menu" role="listbox" aria-label="Membros mencionáveis">
                {mentionOptions.map((member, index) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === mentionIndex}
                    className={`mention-option ${index === mentionIndex ? 'selected' : ''}`}
                    key={member.userId}
                    onMouseEnter={() => setMentionIndex(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => chooseMention(member)}
                  >
                    <AvatarImage
                      path={`${userAvatarPath(member.userId)}${
                        avatarVersions?.[member.userId]
                          ? `?v=${encodeURIComponent(avatarVersions[member.userId])}`
                          : member.joinedAt
                          ? `?v=${encodeURIComponent(member.joinedAt)}`
                          : ''
                      }`}
                      className="mini-avatar"
                      fallback={<span className="mini-avatar">{initials(member.name || member.username)}</span>}
                      alt={member.name || member.username}
                    />
                    <span className="picker-item-text">
                      <strong>{member.name || member.username}</strong>
                      <small>@{member.username}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            <ComposerActionBox
              roomType={room.type}
              readOnlyAccount={readOnlyAccount}
              roomReadOnly={room.readOnly}
              muted={muted}
              clearDisabled={muted || (!draft && pendingAttachments.length === 0 && !audioMode)}
              editing={Boolean(editingMessage)}
              recordingAudio={audioRecorder.recording}
              onAttach={() => fileInputRef.current?.click()}
              onRecordAudio={audioRecorder.toggle}
              onCode={toggleCode}
              onPoll={() => setPollOpen(true)}
              onClear={clearDraft}
              onCancelEdit={cancelEditing}
            />
            <button className="btn-primary send-btn" onClick={submit} disabled={muted || composing || !canSubmit}>
              {editingMessage ? <IconPencil size={15} /> : <IconSend size={15} />}
              <span>{editingMessage ? 'Editar' : 'Enviar'}</span>
            </button>
          </div>
          <div className="composer-actions">
            <button
              type="button"
              className={`composer-action ${codeBlock ? 'on' : ''}`}
              onClick={toggleCode}
              disabled={muted}
              title={codeBlock ? 'Remover bloco de código' : 'Inserir bloco de código'}
            >
              <IconCode size={15} />
              <span>Código</span>
            </button>
            <button
              type="button"
              className="composer-action"
              onClick={() => fileInputRef.current?.click()}
              disabled={muted || Boolean(editingMessage)}
              title="Anexar arquivo"
            >
              <IconClip size={15} />
              <span>Anexar</span>
            </button>
            <AudioRecordButton
              recording={audioRecorder.recording}
              disabled={muted || Boolean(editingMessage)}
              onClick={audioRecorder.toggle}
            />
            {(room.type === 'PRIVATE_GROUP' || room.type === 'PUBLIC_GROUP' || room.type === 'CHANNEL') &&
              canWriteInRoom && (
                <button
                  type="button"
                  className="composer-action poll-action"
                  onClick={() => setPollOpen(true)}
                  title="Criar enquete"
                >
                  <span aria-hidden="true">▣</span>
                  <span>Enquete</span>
                </button>
              )}
            <button
              type="button"
              className="composer-action clear-draft"
              onClick={clearDraft}
              disabled={muted || (!draft && pendingAttachments.length === 0 && !audioMode)}
              title="Limpar mensagem"
            >
              <IconTrash size={15} />
              <span>Limpar</span>
            </button>
            {editingMessage && (
              <button
                type="button"
                className="composer-action clear-draft"
                onClick={cancelEditing}
                disabled={muted}
                title="Cancelar edição"
              >
                Cancelar edição
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="composer account-read-only" data-composer>
          <div className="account-read-only-message">
            <strong>Canal de comunicação</strong>
            <span>Este canal é somente leitura. Apenas usuários com permissão podem enviar mensagens.</span>
          </div>
        </div>
      )}

      {filesOpen && (
        <RoomFilesPanel
          files={visibleFiles}
          loading={filesLoading}
          error={filesError}
          query={filesQuery}
          type={filesType}
          onQueryChange={setFilesQuery}
          onTypeChange={setFilesType}
          onClose={() => setFilesOpen(false)}
          onRetry={() => void loadRoomFiles()}
        />
      )}

      {favoritesOpen && (
        <RoomFavoritesPanel
          favorites={favorites}
          loading={favoritesLoading}
          error={favoritesError}
          query={favoritesQuery}
          onQueryChange={setFavoritesQuery}
          onClose={() => setFavoritesOpen(false)}
          onRetry={() => void loadFavorites()}
          onJumpToMessage={(message) => {
            pendingOlderScrollRef.current = null
            wasNearBottomRef.current = false
            requestAnimationFrame(() => requestAnimationFrame(() => jumpToMessage(message.id)))
          }}
          onRemoveFavorite={handleRemoveFavoriteFromPanel}
        />
      )}

      {addOpen && (
        <AddMembersModal room={room} onClose={() => setAddOpen(false)} notify={modalNotify} />
      )}
      {removeOpen && (
        <RemoveMembersModal room={room} onClose={() => setRemoveOpen(false)} notify={modalNotify} />
      )}
      {membersOpen && <MembersModal room={room} onClose={() => setMembersOpen(false)} />}
      {editOpen && (
        <RoomEditModal
          room={room}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => {
            onRoomUpdated(updated)
            setEditOpen(false)
          }}
          notify={modalNotify}
        />
      )}
      {readMessageId &&
        (() => {
          const readMessage = messages.find((message) => message.id === readMessageId)
          return readMessage ? (
            <ReadReceiptsModal message={readMessage} onClose={() => setReadMessageId(null)} />
          ) : null
        })()}
      {(profileLoading || profile) && (
        <UserProfileCard
          profile={profile}
          loading={profileLoading}
          commonRooms={profileCommonRooms}
          commonRoomsLoading={profileCommonRoomsLoading}
          position={profilePosition}
          onClose={() => setProfile(null)}
          onContact={
            profile
              ? () => {
                  setProfile(null)
                  void onStartDm(profile.id, {
                    username: profile.username,
                    name: profile.name,
                    presenceStatus: profile.presenceStatus,
                  })
                }
              : undefined
          }
          onOpenRoom={(roomId) => {
            setProfile(null)
            void onOpenRoom(roomId)
          }}
        />
      )}
      {roomInfoOpen && room.type !== 'DIRECT' && (
        <RoomInfoCard
          room={room}
          members={roomMembers}
          position={roomInfoPosition}
          onClose={() => setRoomInfoOpen(false)}
        />
      )}
      {forwardBatch && (
        <ForwardMessageModal
          messages={forwardBatch}
          rooms={rooms}
          avatarVersions={avatarVersions}
          currentUserId={me.id}
          onClose={(remaining) => {
            if (remaining) setSelectedForwardIds(new Set(remaining.map((message) => message.id)))
            setForwardBatch(null)
          }}
          notify={modalNotify}
        />
      )}
      {respondMessage && (
        <RespondToReportModal
          message={respondMessage}
          onClose={() => setRespondMessage(null)}
          onResponded={() => setRespondMessage(null)}
          notify={modalNotify}
        />
      )}
      {pollOpen && (
        <CreatePollModal
          roomId={room.id}
          onClose={() => setPollOpen(false)}
          onCreated={(message) => {
            onPollUpdated(message)
            setPollOpen(false)
          }}
          notify={modalNotify}
        />
      )}
      {carouselMediaId && (
        <MediaCarouselModal
          items={roomMediaItems}
          initialMediaId={carouselMediaId}
          onClose={() => setCarouselMediaId(null)}
        />
      )}
      {editingImageState && (
        <ImageEditorModal
          file={editingImageState.file}
          caption={draft}
          onCaptionChange={setDraft}
          onClose={handleEditorClose}
          onSend={handleEditorSend}
          onSaveDraft={handleEditorSaveDraft}
        />
      )}
      {isDragActive && (
        <div className="room-drag-overlay" role="presentation">
          <div className="room-drag-overlay-box">
            <IconClip size={26} />
            <strong>Solte para anexar</strong>
            <span>O arquivo será adicionado ao envio desta conversa</span>
          </div>
        </div>
      )}
    </div>
  )
}
