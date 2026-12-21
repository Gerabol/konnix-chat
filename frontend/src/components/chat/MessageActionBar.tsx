import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EmojiSelection } from '../../types'
import { IconCheckSquare, IconCopy, IconDotsVertical, IconEye, IconHeart, IconPin, IconReplyPrivate, IconTrash } from '../icons'
import { LazyEmojiPicker } from './LazyEmojiPicker'

export function MessageActionBar({
  pinned,
  onPin,
  onQuote,
  onCopy,
  onDelete,
  onForward,
  onEdit,
  onEmoji,
  onRespond,
  canPin,
  isPinned,
  onTogglePin,
  isFavorite,
  onToggleFavorite,
  onViewReads,
  onReplyPrivate,
  onSelectMessage,
}: {
  pinned: boolean
  onPin: (pinned: boolean) => void
  onQuote: () => void
  onCopy?: () => void
  onDelete?: () => void
  onForward: () => void
  onEdit?: () => void
  onEmoji: (emoji: string) => void
  onRespond?: () => void
  canPin?: boolean
  isPinned?: boolean
  onTogglePin?: () => void
  isFavorite?: boolean
  onToggleFavorite?: () => void
  onViewReads?: () => void
  onReplyPrivate?: () => void
  onSelectMessage?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [morePos, setMorePos] = useState<{ left: number; top: number } | null>(null)

  useEffect(() => {
    if (!pinned) {
      setOpen(false)
      setMoreOpen(false)
    }
  }, [pinned])

  useEffect(() => {
    if (!pinned) return
    const handle = (e: MouseEvent) => {
      const target = e.target as Node
      const inEmoji = ref.current?.contains(target) || menuRef.current?.contains(target)
      const inMore = moreBtnRef.current?.contains(target) || moreMenuRef.current?.contains(target)
      if (!inEmoji && !inMore) {
        onPin(false)
        setOpen(false)
        setMoreOpen(false)
      }
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [pinned, onPin])

  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false)
        onPin(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [moreOpen, onPin])

  useEffect(() => {
    if (!open || !btnRef.current) {
      setPos(null)
      return
    }
    const update = () => {
      if (!btnRef.current) return
      const r = btnRef.current.getBoundingClientRect()
      const pickerH = 420
      const pickerW = 352
      let top = r.top
      if (top + pickerH > window.innerHeight) {
        top = Math.max(8, r.bottom - pickerH)
      }
      let left = r.right + 8
      if (left + pickerW > window.innerWidth) {
        left = Math.max(8, r.left - pickerW)
      }
      setPos({ left, top })
    }
    update()
    const onScroll = () => update()
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!moreOpen) {
      setMorePos(null)
      return
    }
    const update = () => {
      const button = moreBtnRef.current
      const menu = moreMenuRef.current
      if (!button || !menu) return
      const r = button.getBoundingClientRect()
      const menuW = menu.offsetWidth
      const menuH = menu.offsetHeight
      const gap = 4
      const margin = 8

      let top = r.bottom + gap
      if (top + menuH > window.innerHeight - margin) {
        top = r.top - menuH - gap
      }
      top = Math.max(margin, Math.min(top, window.innerHeight - menuH - margin))

      let left = r.right - menuW
      left = Math.max(margin, Math.min(left, window.innerWidth - menuW - margin))

      setMorePos({ left, top })
    }
    update()
    const onScroll = () => update()
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [moreOpen])

  const hasMoreOptions = Boolean(onViewReads || onReplyPrivate || onToggleFavorite || onCopy || onSelectMessage || onDelete)

  return (
    <div className="message-actions" ref={ref}>
      <div className="message-emoji-action">
        <button
          ref={btnRef}
          type="button"
          title="Reagir à mensagem"
          aria-label="Reagir à mensagem"
          aria-expanded={open}
          onClick={() => {
            onPin(true)
            setOpen((value) => !value)
          }}
        >
          😊
        </button>
        {open &&
          pos &&
          createPortal(
            <div
              ref={menuRef}
              className="message-emoji-menu message-emoji-menu-portal"
              style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 10000 }}
            >
              <LazyEmojiPicker
                onEmojiSelect={(emoji: EmojiSelection) => {
                  if (emoji.native) onEmoji(emoji.native)
                  setOpen(false)
                  setPos(null)
                  onPin(false)
                }}
                previewPosition="none"
                skinTonePosition="none"
              />
            </div>,
            document.body,
          )}
      </div>
      {canPin && onTogglePin && (
        <button
          type="button"
          className={`message-action-pin ${isPinned ? 'active' : ''}`}
          title={isPinned ? 'Desafixar mensagem' : 'Fixar mensagem'}
          aria-label={isPinned ? 'Desafixar mensagem' : 'Fixar mensagem'}
          onClick={() => {
            onPin(false)
            onTogglePin()
          }}
        >
          <IconPin />
        </button>
      )}
      {onRespond && (
        <button
          type="button"
          className="message-action-respond"
          title="Responder ao usuário"
          onClick={() => {
            onPin(false)
            onRespond()
          }}
        >
          🗪
        </button>
      )}
      {onEdit && (
        <button
          type="button"
          title="Editar mensagem"
          onClick={() => {
            onPin(false)
            onEdit()
          }}
        >
          ✎
        </button>
      )}
      <button
        type="button"
        className="message-action-quote"
        title="Citar mensagem"
        onClick={() => {
          onPin(false)
          onQuote()
        }}
      >
        ❝
      </button>
      <button
        type="button"
        title="Encaminhar mensagem"
        onClick={() => {
          onPin(false)
          onForward()
        }}
      >
        ➜
      </button>
      {hasMoreOptions && (
        <button
          ref={moreBtnRef}
          type="button"
          className={`message-action-more ${moreOpen ? 'active' : ''}`}
          title="Mais opções"
          aria-label="Mais opções da mensagem"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          onClick={() => {
            setOpen(false)
            setMoreOpen((prev) => {
              const next = !prev
              onPin(next)
              return next
            })
          }}
        >
          <IconDotsVertical size={16} />
        </button>
      )}
      {moreOpen &&
        createPortal(
          <div
            ref={moreMenuRef}
            className="message-more-menu message-more-menu-portal"
            role="menu"
            style={{
              position: 'fixed',
              left: morePos?.left ?? 0,
              top: morePos?.top ?? 0,
              zIndex: 10000,
              visibility: morePos ? 'visible' : 'hidden',
            }}
          >
            {onViewReads && (
              <button
                type="button"
                className="message-more-menu-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  onPin(false)
                  onViewReads()
                }}
              >
                <span className="message-more-menu-icon">
                  <IconEye size={16} />
                </span>
                <span>Visualizar leitura</span>
              </button>
            )}
            {onReplyPrivate && (
              <button
                type="button"
                className="message-more-menu-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  onPin(false)
                  onReplyPrivate()
                }}
              >
                <span className="message-more-menu-icon">
                  <IconReplyPrivate size={16} />
                </span>
                <span>Responder em particular</span>
              </button>
            )}
            {onToggleFavorite && (
              <button
                type="button"
                className="message-more-menu-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  onPin(false)
                  onToggleFavorite()
                }}
              >
                <span className="message-more-menu-icon">
                  <IconHeart size={16} filled={isFavorite} />
                </span>
                <span>{isFavorite ? 'Desfavoritar mensagem' : 'Favoritar mensagem'}</span>
              </button>
            )}
            {onCopy && (
              <button
                type="button"
                className="message-more-menu-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  onPin(false)
                  onCopy()
                }}
              >
                <span className="message-more-menu-icon">
                  <IconCopy size={16} />
                </span>
                <span>Copiar mensagem</span>
              </button>
            )}
            {onSelectMessage && (
              <button
                type="button"
                className="message-more-menu-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  onPin(false)
                  onSelectMessage()
                }}
              >
                <span className="message-more-menu-icon">
                  <IconCheckSquare size={16} />
                </span>
                <span>Selecionar mensagem</span>
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="message-more-menu-item message-more-delete-mobile"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false)
                  onPin(false)
                  onDelete()
                }}
              >
                <span className="message-more-menu-icon">
                  <IconTrash size={16} />
                </span>
                <span>Excluir mensagem</span>
              </button>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
