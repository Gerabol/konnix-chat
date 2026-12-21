import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, formatFullTimestamp } from '../../api'
import type { DirectoryUser, Message, Room } from '../../api'
import { getForwardCandidates } from '../../utils/forward'
import type { ForwardCandidate } from '../../utils/forward'
import { AvatarImage } from '../chat/AvatarImage'

export interface ForwardMessageModalProps {
  messages: Message[]
  rooms: Room[]
  avatarVersions?: Record<string, string>
  currentUserId?: string
  onClose: (remaining?: Message[]) => void
  notify: (text: string) => void
}

export function ForwardMessageModal({
  messages,
  rooms,
  avatarVersions,
  currentUserId,
  onClose,
  notify,
}: ForwardMessageModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [failure, setFailure] = useState<{
    confirmed: number
    uncertain: boolean
    destinationFailed: boolean
  } | null>(null)
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const [users, setUsers] = useState<DirectoryUser[]>([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState<ForwardCandidate | null>(null)

  useEffect(() => {
    api.userDirectory().then(setUsers).catch(() => setUsers([]))
  }, [])

  const candidates = useMemo(() => {
    return getForwardCandidates({
      rooms,
      users,
      currentUserId,
      avatarVersions,
      query,
    })
  }, [rooms, users, currentUserId, avatarVersions, query])

  const close = () => {
    if (submitting.current) return
    onClose(failure ? messages.slice(failure.confirmed) : undefined)
  }

  const forward = async (destination: ForwardCandidate) => {
    if (submitting.current || failure) return
    submitting.current = true
    setBusy(true)
    let confirmed = 0
    let roomId = destination.targetRoomId
    try {
      roomId ??= (await api.createDm(destination.targetUserId!)).id
      for (const message of messages) {
        if (!dialogRef.current) return
        // O servidor copia os anexos a partir do ID da mensagem original.
        const attachment = message.attachment ?? message.attachments?.[0]
        const content = message.content || attachment?.originalName || 'Mensagem encaminhada'
        const receipt = await api.sendMessage(roomId, content, undefined, message.id)
        if (!receipt?.id) throw new Error('Confirmação ausente')
        confirmed++
      }
    } catch (error) {
      const uncertain = !!roomId && (!(error instanceof ApiError) || error.status === 408 || error.status >= 500)
      setFailure({ confirmed, uncertain, destinationFailed: !roomId })
      submitting.current = false
      setBusy(false)
      return
    }
    if (!dialogRef.current) return
    const sent = messages.length === 1 ? 'Mensagem encaminhada' : `${messages.length} mensagens encaminhadas`
    notify(`${sent} para ${destination.name}`)
    onClose([])
  }

  const firstPendingIndex = failure ? failure.confirmed + (failure.uncertain ? 1 : 0) : 0
  return (
    <dialog
      ref={dialogRef}
      className="admin-modal-overlay forward-dialog"
      aria-labelledby="forward-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="admin-modal forward-modal">
        <div className="modal-head">
          <h3 id="forward-title">{messages.length === 1 ? 'Encaminhar mensagem' : `Encaminhar ${messages.length} mensagens`}</h3>
          <button className="modal-close" onClick={close} disabled={busy} aria-label="Fechar">
            ×
          </button>
        </div>
        {failure ? (
          <div className="modal-fields" role="alert">
            <p>{failure.destinationFailed ? 'Falha ao abrir o destino.' : 'Encaminhamento interrompido.'} Envios confirmados: {failure.confirmed} de {messages.length}.</p>
            {failure.uncertain && (
              <p>Confira a mensagem {failure.confirmed + 1} ({formatFullTimestamp(messages[failure.confirmed].createdAt)}) no destino antes de reenviá-la. O envio pode ter sido concluído.</p>
            )}
            {messages.length > firstPendingIndex && (
              <p>Pendentes: {messages.slice(firstPendingIndex).map((message, index) =>
                `#${firstPendingIndex + index + 1} (${formatFullTimestamp(message.createdAt)})`,
              ).join(', ')}.</p>
            )}
          </div>
        ) : (
          <>
            <input
              autoComplete="off"
              className="input"
              disabled={busy}
              placeholder="Pesquisar pessoa, grupo ou canal"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setSelected(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && selected && !busy) {
                  event.preventDefault()
                  void forward(selected)
                }
              }}
              autoFocus
            />
            <div className="forward-list">
              {candidates.length === 0 ? (
                <div className="forward-empty">Nenhum resultado encontrado</div>
              ) : (
                candidates.map((destination) => {
                  const isSelected = selected?.key === destination.key
                  return (
                    <button
                      type="button"
                      className={`forward-user${isSelected ? ' selected' : ''}`}
                      disabled={busy}
                      key={destination.key}
                      onClick={() => setSelected(destination)}
                      onDoubleClick={() => void forward(destination)}
                      aria-pressed={isSelected}
                    >
                      <span className="forward-avatar-wrap">
                        <AvatarImage
                          path={destination.avatarPath}
                          className="forward-avatar-img"
                          fallback={
                            destination.iconType === 'user' ? (
                              <span className="forward-user-fallback" aria-hidden="true">
                                {destination.iconText}
                              </span>
                            ) : (
                              <span
                                className={`forward-room-fallback room-icon ${destination.iconType}`}
                                aria-hidden="true"
                              >
                                {destination.iconText}
                              </span>
                            )
                          }
                          alt={destination.name}
                        />
                      </span>
                      <div className="forward-user-info">
                        <strong>{destination.name}</strong>
                        <small>{destination.subtitle}</small>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </>
        )}
        <div className="modal-actions">
          <button className="btn-ghost" onClick={close} disabled={busy}>
            {failure ? 'Voltar à seleção' : 'Cancelar'}
          </button>
          {!failure && (
            <button
              className="btn-primary"
              disabled={busy || !selected}
              onClick={() => selected && void forward(selected)}
            >
              {busy ? 'Enviando…' : 'Enviar'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}
