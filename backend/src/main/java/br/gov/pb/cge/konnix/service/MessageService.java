package br.gov.pb.cge.konnix.service;

import br.gov.pb.cge.konnix.api.exception.ApiExceptions;
import br.gov.pb.cge.konnix.api.message.dto.CreateMessageRequest;
import br.gov.pb.cge.konnix.api.message.dto.MessageHistoryResponse;
import br.gov.pb.cge.konnix.api.message.dto.MessageWindowResponse;
import br.gov.pb.cge.konnix.api.message.dto.MessageResponse;
import br.gov.pb.cge.konnix.api.message.dto.ReadReceiptResponse;
import br.gov.pb.cge.konnix.api.message.dto.UpdateMessageRequest;
import br.gov.pb.cge.konnix.domain.attachment.Attachment;
import br.gov.pb.cge.konnix.domain.attachment.AttachmentRepository;
import br.gov.pb.cge.konnix.domain.audit.AuditService;
import br.gov.pb.cge.konnix.domain.message.Message;
import br.gov.pb.cge.konnix.domain.message.MessageRepository;
import br.gov.pb.cge.konnix.domain.message.MessageRead;
import br.gov.pb.cge.konnix.domain.message.MessageReadRepository;
import br.gov.pb.cge.konnix.domain.message.MessageReaction;
import br.gov.pb.cge.konnix.domain.message.MessageReactionRepository;
import br.gov.pb.cge.konnix.domain.message.MessageMention;
import br.gov.pb.cge.konnix.domain.message.MessageMentionRepository;
import br.gov.pb.cge.konnix.domain.poll.Poll;
import br.gov.pb.cge.konnix.domain.poll.PollOption;
import br.gov.pb.cge.konnix.domain.poll.PollOptionRepository;
import br.gov.pb.cge.konnix.domain.poll.PollRepository;
import br.gov.pb.cge.konnix.domain.poll.PollVote;
import br.gov.pb.cge.konnix.domain.poll.PollVoteRepository;
import br.gov.pb.cge.konnix.api.message.dto.MessageReactionResponse;
import br.gov.pb.cge.konnix.domain.room.Room;
import br.gov.pb.cge.konnix.domain.room.RoomMember;
import br.gov.pb.cge.konnix.domain.room.RoomMemberRepository;
import br.gov.pb.cge.konnix.api.message.dto.FavoriteMessageResponse;
import br.gov.pb.cge.konnix.domain.message.UserMessageFavorite;
import br.gov.pb.cge.konnix.domain.message.UserMessageFavoriteRepository;
import br.gov.pb.cge.konnix.domain.room.RoomRepository;
import br.gov.pb.cge.konnix.domain.user.User;
import br.gov.pb.cge.konnix.domain.user.UserRepository;
import br.gov.pb.cge.konnix.security.AuthenticatedUser;
import br.gov.pb.cge.konnix.storage.FileStorageService;
import br.gov.pb.cge.konnix.push.PushNotificationService;
import br.gov.pb.cge.konnix.websocket.ChatEventPublisher;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Files;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class MessageService {

    private static final Pattern MENTION_PATTERN = Pattern.compile("@([a-zA-Z0-9._-]+)");

    /** Conversas diretas são 1:1, portanto menções não se aplicam. */
    private static final String TYPE_DIRECT = "DIRECT";

    public static final int DEFAULT_LIMIT = 50;
    public static final int MAX_LIMIT = 200;

    public static final String EVENT_MESSAGE_CREATED = "message.created";
    public static final String EVENT_MESSAGE_UPDATED = "message.updated";
    public static final String EVENT_MESSAGE_DELETED = "message.deleted";

    private final MessageRepository messageRepository;
    private final RoomRepository roomRepository;
    private final RoomMemberRepository roomMemberRepository;
    private final UserRepository userRepository;
    private final AttachmentRepository attachmentRepository;
    private final AuditService auditService;
    private final ChatEventPublisher eventPublisher;
    private final PushNotificationService pushNotificationService;
    private final MessageReadRepository messageReadRepository;
    private final MessageMentionRepository messageMentionRepository;
    private final SystemSettingService systemSettingService;
    private final MessageReactionRepository reactionRepository;
    private final PollRepository pollRepository;
    private final PollOptionRepository pollOptionRepository;
    private final PollVoteRepository pollVoteRepository;
    private final RoomAccessService roomAccessService;
    private final FileStorageService storageService;
    private final UserMessageFavoriteRepository favoriteRepository;

    @Autowired
    public MessageService(MessageRepository messageRepository,
                          RoomRepository roomRepository,
                          RoomMemberRepository roomMemberRepository,
                          UserRepository userRepository,
                          AttachmentRepository attachmentRepository,
                          AuditService auditService,
                          ChatEventPublisher eventPublisher,
                          PushNotificationService pushNotificationService,
                          MessageReadRepository messageReadRepository,
                          MessageMentionRepository messageMentionRepository,
                          SystemSettingService systemSettingService,
                          MessageReactionRepository reactionRepository,
                          PollRepository pollRepository,
                          PollOptionRepository pollOptionRepository,
                          PollVoteRepository pollVoteRepository,
                          RoomAccessService roomAccessService,
                          FileStorageService storageService,
                          UserMessageFavoriteRepository favoriteRepository) {
        this.messageRepository = messageRepository;
        this.roomRepository = roomRepository;
        this.roomMemberRepository = roomMemberRepository;
        this.userRepository = userRepository;
        this.attachmentRepository = attachmentRepository;
        this.auditService = auditService;
        this.eventPublisher = eventPublisher;
        this.pushNotificationService = pushNotificationService;
        this.messageReadRepository = messageReadRepository;
        this.messageMentionRepository = messageMentionRepository;
        this.systemSettingService = systemSettingService;
        this.reactionRepository = reactionRepository;
        this.pollRepository = pollRepository;
        this.pollOptionRepository = pollOptionRepository;
        this.pollVoteRepository = pollVoteRepository;
        this.roomAccessService = roomAccessService;
        this.storageService = storageService;
        this.favoriteRepository = favoriteRepository;
    }

    public MessageService(MessageRepository messageRepository,
                          RoomRepository roomRepository,
                          RoomMemberRepository roomMemberRepository,
                          UserRepository userRepository,
                          AttachmentRepository attachmentRepository,
                          AuditService auditService,
                          ChatEventPublisher eventPublisher,
                          PushNotificationService pushNotificationService,
                          MessageReadRepository messageReadRepository,
                          MessageMentionRepository messageMentionRepository,
                          SystemSettingService systemSettingService,
                          MessageReactionRepository reactionRepository,
                          PollRepository pollRepository,
                          PollOptionRepository pollOptionRepository,
                          PollVoteRepository pollVoteRepository,
                          RoomAccessService roomAccessService,
                          FileStorageService storageService) {
        this(messageRepository, roomRepository, roomMemberRepository, userRepository,
                attachmentRepository, auditService, eventPublisher, pushNotificationService,
                messageReadRepository, messageMentionRepository, systemSettingService,
                reactionRepository, pollRepository, pollOptionRepository, pollVoteRepository,
                roomAccessService, storageService, null);
    }

    @Transactional
    public MessageResponse create(UUID roomId, CreateMessageRequest request, AuthenticatedUser actor, String ipAddress) {
        requireWritable(actor);
        Room room = roomOrThrow(roomId);
        requireMember(room, actor);
        if (!roomAccessService.canWriteToRoom(room, actor.id(), actor.hasRole("ADMIN"))) {
            throw ApiExceptions.roomReadOnly();
        }

        User author = actorUser(actor.id());
        Message message = new Message();
        message.setRoom(room);
        message.setUser(author);
        message.setContent(request.content().trim());
        message.setMessageType("USER");

        if (request.parentMessageId() != null) {
            Message parent = messageRepository.findById(request.parentMessageId())
                    .filter(m -> m.getDeletedAt() == null)
                    .orElseThrow(() -> ApiExceptions.notFound("message/" + request.parentMessageId()));
            validateParentMessage(parent, room, actor);
            message.setParentMessage(parent);
        }
        List<Attachment> forwardedFiles = List.of();
        if (request.forwardedMessageId() != null) {
            Message original = messageRepository.findById(request.forwardedMessageId())
                    .filter(m -> m.getDeletedAt() == null)
                    .orElseThrow(() -> ApiExceptions.notFound("message/" + request.forwardedMessageId()));
            requireMember(original.getRoom(), actor);
            message.setForwardedFromUser(original.getUser());
            forwardedFiles = attachmentRepository.findOriginalsByMessageId(original.getId());
            if (!forwardedFiles.isEmpty()) {
                message.setMessageType("FILE");
                if (isGeneratedCaption(message.getContent(), forwardedFiles.get(0))) {
                    // O upload sem legenda repete o nome do arquivo; evita duplicar o texto na tela.
                    message.setContent("");
                }
            }
        }

        room.setUpdatedAt(Instant.now());
        roomRepository.save(room);
        messageRepository.save(message);
        processMentions(message, room, author);
        if (!forwardedFiles.isEmpty()) {
            copyForwardedFiles(message, forwardedFiles, author, ipAddress);
        }
        auditService.record("MESSAGE_CREATED", author, "message", message.getId().toString(), ipAddress);
        MessageResponse response = responseFor(message, actor.id());
        eventPublisher.publish(roomId, EVENT_MESSAGE_CREATED, response);
        pushNotificationService.notifyNewMessage(roomId, response, displayName(room));
        return response;
    }

    private void validateParentMessage(Message parent, Room currentRoom, AuthenticatedUser actor) {
        Room parentRoom = parent.getRoom();
        if (parentRoom.getId().equals(currentRoom.getId())) {
            return;
        }

        // Citações entre salas diferentes só são permitidas ao responder em particular (conversa direta)
        if (!TYPE_DIRECT.equals(currentRoom.getType())) {
            throw ApiExceptions.parentRoomMismatch();
        }

        // O usuário que está respondendo deve ser membro da sala de origem da mensagem citada
        requireMember(parentRoom, actor);

        // Em grupos privados, o interlocutor da conversa direta também deve ter acesso à sala de origem
        // ou ser o próprio autor da mensagem citada, garantindo zero vazamento de dados.
        if (RoomService.TYPE_PRIVATE_GROUP.equals(parentRoom.getType())) {
            UUID otherUserId = roomMemberRepository.findByRoomId(currentRoom.getId()).stream()
                    .map(rm -> rm.getUser().getId())
                    .filter(uid -> !uid.equals(actor.id()))
                    .findFirst()
                    .orElse(actor.id());

            boolean isPartnerMember = roomMemberRepository
                    .findByRoomIdAndUserId(parentRoom.getId(), otherUserId)
                    .map(RoomMember::isActive)
                    .orElse(false);
            boolean isPartnerAuthor = parent.getUser() != null && parent.getUser().getId().equals(otherUserId);

            if (!isPartnerMember && !isPartnerAuthor) {
                throw ApiExceptions.parentRoomMismatch();
            }
        }
    }

    public void processMentions(Message message, Room room, User author) {
        if (TYPE_DIRECT.equals(room.getType())) {
            return;
        }
        if (message.getContent() == null || message.getContent().isBlank()) {
            return;
        }
        Matcher matcher = MENTION_PATTERN.matcher(message.getContent());
        Set<String> mentionedUsernames = new HashSet<>();
        while (matcher.find()) {
            mentionedUsernames.add(matcher.group(1).toLowerCase(Locale.ROOT));
        }
        if (mentionedUsernames.isEmpty()) {
            return;
        }

        List<RoomMember> activeMembers = roomMemberRepository.findByRoomId(room.getId()).stream()
                .filter(RoomMember::isActive)
                .toList();

        List<MessageMention> mentionsToSave = new ArrayList<>();
        for (RoomMember member : activeMembers) {
            User user = member.getUser();
            if (user == null || user.getId().equals(author.getId())) {
                continue;
            }
            if (user.isDisabled()) {
                continue;
            }
            String status = user.getAccountStatus();
            if (status != null && !status.isBlank() && "DISABLED".equals(status)) {
                continue;
            }
            if (mentionedUsernames.contains(user.getUsername().toLowerCase(Locale.ROOT))) {
                mentionsToSave.add(new MessageMention(message, room, user));
            }
        }

        if (!mentionsToSave.isEmpty()) {
            messageMentionRepository.saveAll(mentionsToSave);
            for (MessageMention mention : mentionsToSave) {
                long unreadCount = messageMentionRepository.countUnreadByRoomId(room.getId(), mention.getUser().getId());
                eventPublisher.publishMentionsUpdated(mention.getUser().getId(), room.getId(), unreadCount);
            }
        }
    }

    /** O texto padrão de um anexo é o próprio nome do arquivo. */
    private static boolean isGeneratedCaption(String content, Attachment source) {
        if (content == null || content.isBlank()) {
            return true;
        }
        String name = source.getOriginalName();
        return name != null && name.equals(content.trim());
    }

    /**
     * Replica os arquivos anexados na mensagem de origem. Cada cópia vira um
     * arquivo próprio, para que apagar a mensagem de origem não afete a cópia.
     */
    private void copyForwardedFiles(Message message, List<Attachment> sources, User author, String ipAddress) {
        List<String> storedPaths = new ArrayList<>();
        try {
            for (Attachment source : sources) {
                byte[] data = Files.readAllBytes(storageService.fileFor(source.getStoragePath()).toPath());
                FileStorageService.StoredFile stored = storageService.store(data);
                storedPaths.add(stored.storagePath());
                Attachment copy = new Attachment();
                copy.setMessage(message);
                copy.setUser(author);
                copy.setOriginalName(source.getOriginalName());
                copy.setStoredName(stored.storedName());
                copy.setMimeType(source.getMimeType());
                copy.setSize(stored.size());
                copy.setStoragePath(stored.storagePath());
                copy.setSha256(stored.sha256());
                attachmentRepository.save(copy);
            }
        } catch (IOException e) {
            storedPaths.forEach(storageService::delete);
            throw ApiExceptions.storageError();
        } catch (RuntimeException e) {
            storedPaths.forEach(storageService::delete);
            throw e;
        }
        auditService.record("MESSAGE_FORWARDED", author, "message", message.getId().toString(), ipAddress);
    }

    @Transactional(readOnly = true)
    public MessageHistoryResponse history(UUID roomId, Integer limit, Instant before, AuthenticatedUser actor) {
        Room room = roomOrThrow(roomId);
        requireMember(room, actor);

        int size = limit == null ? DEFAULT_LIMIT : Math.max(1, Math.min(limit, MAX_LIMIT));
        Pageable pageable = PageRequest.of(0, size + 1, Sort.by(Sort.Direction.DESC, "createdAt", "id"));
        List<Message> page = before != null
                ? messageRepository.findBefore(roomId, before, pageable)
                : messageRepository.findLatest(roomId, pageable);

        boolean hasMore = page.size() > size;
        List<Message> selected = hasMore ? new ArrayList<>(page.subList(0, size)) : new ArrayList<>(page);
        Collections.reverse(selected);

        List<MessageResponse> messages = toResponses(selected, actor.id());
        Instant nextBefore = messages.isEmpty() ? null : messages.get(0).createdAt();
        return new MessageHistoryResponse(messages, hasMore, nextBefore);
    }

    @Transactional(readOnly = true)
    public MessageWindowResponse window(UUID roomId, UUID targetId, Instant date, UUID cursorId,
                                        String direction, AuthenticatedUser actor) {
        Room room = roomOrThrow(roomId);
        requireMember(room, actor);
        List<Message> selected = new ArrayList<>();
        boolean older = false;
        boolean newer = false;
        if (targetId != null) {
            Message target = messageOrThrow(targetId);
            if (!target.getRoom().getId().equals(roomId) || target.getDeletedAt() != null) {
                throw ApiExceptions.notFound("message/" + targetId);
            }
            List<Message> before = messageRepository.findOlder(roomId, target.getCreatedAt(), targetId,
                    PageRequest.of(0, 26, Sort.by(Sort.Direction.DESC, "createdAt", "id")));
            List<Message> after = messageRepository.findNewer(roomId, target.getCreatedAt(), targetId,
                    PageRequest.of(0, 26, Sort.by(Sort.Direction.ASC, "createdAt", "id")));
            older = before.size() > 25;
            newer = after.size() > 25;
            selected.addAll(before.subList(0, Math.min(25, before.size())));
            Collections.reverse(selected);
            selected.add(target);
            selected.addAll(after.subList(0, Math.min(25, after.size())));
        } else {
            boolean forward = "newer".equals(direction);
            if ((date == null) != (cursorId == null) || (direction != null && !direction.equals("older") && !forward)
                    || (direction != null && date == null) || (date != null && direction == null)) {
                throw new br.gov.pb.cge.konnix.api.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_CURSOR", "Cursor inválido");
            }
            Pageable page = PageRequest.of(0, 51, Sort.by(forward ? Sort.Direction.ASC : Sort.Direction.DESC, "createdAt", "id"));
            List<Message> found = date == null ? messageRepository.findLatest(roomId, page)
                    : forward ? messageRepository.findNewer(roomId, date, cursorId, page)
                    : messageRepository.findOlder(roomId, date, cursorId, page);
            boolean more = found.size() > 50;
            selected.addAll(found.subList(0, Math.min(50, found.size())));
            if (!forward) Collections.reverse(selected);
            older = forward ? true : more;
            newer = forward && more;
        }
        var first = selected.isEmpty() ? null : selected.get(0);
        var last = selected.isEmpty() ? null : selected.get(selected.size() - 1);
        return new MessageWindowResponse(toResponses(selected, actor.id()), older, newer,
                first == null ? null : new MessageWindowResponse.Cursor(first.getCreatedAt(), first.getId()),
                last == null ? null : new MessageWindowResponse.Cursor(last.getCreatedAt(), last.getId()));
    }

    @Transactional(readOnly = true)
    public List<MessageResponse> search(UUID roomId, String query, AuthenticatedUser actor) {
        Room room = roomOrThrow(roomId);
        if (room.isHidden() && !actor.hasRole("ADMIN")) {
            throw ApiExceptions.notFound("room/" + roomId);
        }
        requireMember(room, actor);
        String normalized = query == null ? "" : query.trim();
        if (normalized.isBlank()) return List.of();
        List<Message> matches = messageRepository.searchInRoom(roomId, normalized, PageRequest.of(0, 100));
        Collections.reverse(matches);
        return toResponses(matches, actor.id());
    }

    @Transactional
    public void markRoomRead(UUID roomId, AuthenticatedUser actor) {
        Room room = roomOrThrow(roomId);
        requireMember(room, actor);

        roomMemberRepository.findByRoomIdAndUserId(roomId, actor.id())
                .ifPresent(member -> {
                    if (member.isMarkedUnread()) {
                        member.setMarkedUnread(false);
                        roomMemberRepository.save(member);
                        eventPublisher.publishUnreadUpdated(actor.id(), roomId, false);
                    }
                });

        messageMentionRepository.markRoomMentionsAsRead(roomId, actor.id(), Instant.now());
        eventPublisher.publishMentionsUpdated(actor.id(), roomId, 0);

        if (!systemSettingService.readReceiptsEnabled()) {
            return;
        }
        List<Message> unread = messageRepository.findUnreadByRoomId(roomId, actor.id());
        if (unread.isEmpty()) {
            return;
        }
        User user = actorUser(actor.id());
        Instant readAt = Instant.now();
        List<MessageRead> receipts = unread.stream().map(message -> {
            MessageRead read = new MessageRead();
            read.setMessage(message);
            read.setUser(user);
            read.setReadAt(readAt);
            return read;
        }).toList();
        messageReadRepository.saveAll(receipts);
        receipts.forEach(read -> eventPublisher.publishReadReceipt(roomId, read.getMessage().getId(),
                read.getMessage().getUser().getId(), ReadReceiptResponse.from(read)));
    }

    @Transactional
    public MessageReactionResponse toggleReaction(UUID messageId, String emoji, AuthenticatedUser actor) {
        requireWritable(actor);
        Message message = messageOrThrow(messageId);
        requireMember(message.getRoom(), actor);
        if (emoji == null || emoji.isBlank() || emoji.length() > 16) throw ApiExceptions.conflict("REACTION_INVALID", "Emoji inválido");
        var existing = reactionRepository.findByMessageIdAndUserIdAndEmoji(messageId, actor.id(), emoji);
        if (existing.isPresent()) {
            reactionRepository.delete(existing.get());
            MessageReactionResponse removed = new MessageReactionResponse(null, messageId, actor.id(), actor.username(), emoji, null);
            eventPublisher.publishReaction(message.getRoom().getId(), removed, true);
            return removed;
        }
        if (reactionRepository.countDistinctEmojiByMessageId(messageId) >= 5) {
            throw ApiExceptions.conflict("REACTION_LIMIT", "A mensagem já possui cinco emojis diferentes");
        }
        MessageReaction reaction = new MessageReaction();
        reaction.setMessage(message);
        reaction.setUser(actorUser(actor.id()));
        reaction.setEmoji(emoji);
        reactionRepository.save(reaction);
        MessageReactionResponse created = MessageReactionResponse.from(reaction);
        eventPublisher.publishReaction(message.getRoom().getId(), created, false);
        return created;
    }

    @Transactional
    public MessageResponse update(UUID id, UpdateMessageRequest request, AuthenticatedUser actor, String ipAddress) {
        requireWritable(actor);
        Message message = messageOrThrow(id);
        if (!message.getUser().getId().equals(actor.id())) {
            throw ApiExceptions.cannotEditMessage();
        }
        if (message.getForwardedFromUser() != null) {
            throw ApiExceptions.cannotEditMessage();
        }
        String content = request.content() == null ? "" : request.content().trim();
        if (content.isEmpty() && attachmentRepository.findByMessageId(message.getId()).isEmpty()) {
            throw ApiExceptions.messageContentRequired();
        }
        message.setContent(content);
        message.setEditedAt(Instant.now());
        messageRepository.save(message);
        auditService.record("MESSAGE_UPDATED", actorUser(actor.id()), "message", message.getId().toString(), ipAddress);
        MessageResponse response = responseFor(message, actor.id());
        eventPublisher.publish(message.getRoom().getId(), EVENT_MESSAGE_UPDATED, response);
        return response;
    }

    @Transactional
    public MessageResponse delete(UUID id, AuthenticatedUser actor, String ipAddress) {
        requireWritable(actor);
        Message message = messageOrThrow(id);
        boolean ownMessage = message.getUser() != null && message.getUser().getId().equals(actor.id());
        if (!ownMessage && !actor.hasRole("ADMIN")) {
            throw ApiExceptions.cannotDeleteMessage();
        }
        message.setDeletedAt(Instant.now());
        messageRepository.save(message);
        Room room = message.getRoom();
        if (room != null && room.getPinnedMessage() != null && room.getPinnedMessage().getId().equals(id)) {
            room.setPinnedMessage(null);
            roomRepository.save(room);
            eventPublisher.publishPinnedMessage(room.getId(), null);
        }
        auditService.record("MESSAGE_DELETED", actorUser(actor.id()), "message", message.getId().toString(), ipAddress);
        MessageResponse response = responseFor(message, actor.id());
        eventPublisher.publish(message.getRoom().getId(), EVENT_MESSAGE_DELETED, response);
        return response;
    }

    @Transactional
    public MessageResponse createSystem(UUID roomId, String content, User actor) {
        Room room = roomOrThrow(roomId);
        Message message = new Message();
        message.setRoom(room);
        message.setUser(actor);
        message.setContent(content);
        message.setMessageType("SYSTEM");
        room.setUpdatedAt(Instant.now());
        roomRepository.save(room);
        messageRepository.save(message);
        MessageResponse response = responseFor(message, actor.getId());
        eventPublisher.publish(roomId, EVENT_MESSAGE_CREATED, response);
        return response;
    }

    private Room roomOrThrow(UUID id) {
        return roomRepository.findById(id)
                .orElseThrow(() -> ApiExceptions.notFound("room/" + id));
    }

    private String displayName(Room room) {
        if (room.getDisplayName() != null && !room.getDisplayName().isBlank()) {
            return room.getDisplayName();
        }
        return room.getName() == null ? "Sala" : room.getName();
    }

    private Message messageOrThrow(UUID id) {
        return messageRepository.findById(id)
                .filter(m -> m.getDeletedAt() == null)
                .orElseThrow(() -> ApiExceptions.notFound("message/" + id));
    }

    private void requireMember(Room room, AuthenticatedUser actor) {
        if (!roomMemberRepository.existsByRoomIdAndUserId(room.getId(), actor.id())) {
            throw ApiExceptions.notRoomMember();
        }
    }

    private User actorUser(UUID actorId) {
        return userRepository.findById(actorId).orElse(null);
    }

    private void requireWritable(AuthenticatedUser actor) {
        User user = actorUser(actor.id());
        if (user != null && user.isReadOnly()) {
            throw ApiExceptions.accountReadOnly();
        }
    }

    public MessageResponse responseFor(Message message, UUID actorId) {
        List<Attachment> attachments = attachmentRepository.findAllByMessageIdIn(List.of(message.getId()));
        List<MessageReactionResponse> reactions = reactionRepository.findByMessageIdIn(List.of(message.getId())).stream()
                .map(MessageReactionResponse::from)
                .toList();
        boolean enabled = systemSettingService.readReceiptsEnabled();
        List<ReadReceiptResponse> readBy = enabled && message.getUser() != null && message.getUser().getId().equals(actorId)
                ? messageReadRepository.findByMessageIdIn(List.of(message.getId())).stream()
                        .map(ReadReceiptResponse::from)
                        .toList()
                : List.of();
        List<String> roles = List.of();
        if (message.getUser() != null) {
            String roomMemberRole = roomMemberRepository
                    .findByRoomIdAndUserId(message.getRoom().getId(), message.getUser().getId())
                    .map(rm -> rm.getRole())
                    .orElse("MEMBER");
            boolean isGlobalAdmin = message.getUser().getRoles().stream()
                    .anyMatch(r -> "ADMIN".equalsIgnoreCase(r.getName()));
            roles = MessageResponse.buildRoles(roomMemberRole, isGlobalAdmin);
        }
        return MessageResponse.fromAttachments(message, attachments, readBy, reactions, pollFor(message, actorId), roles);
    }

    public Map<UUID, MessageResponse> responsesForMessages(List<Message> messages, UUID actorId) {
        if (messages == null || messages.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = messages.stream().map(Message::getId).toList();
        Map<UUID, List<Attachment>> attachmentsByMessage = attachmentRepository.findAllByMessageIdIn(ids).stream()
                .collect(Collectors.groupingBy(a -> a.getMessage().getId()));
        Map<UUID, List<ReadReceiptResponse>> readsByMessage = messageReadRepository.findByMessageIdIn(ids).stream()
                .collect(Collectors.groupingBy(read -> read.getMessage().getId(),
                        Collectors.mapping(ReadReceiptResponse::from, Collectors.toList())));
        Map<UUID, List<MessageReactionResponse>> reactionsByMessage = reactionRepository.findByMessageIdIn(ids).stream()
                .collect(Collectors.groupingBy(reaction -> reaction.getMessage().getId(),
                        Collectors.mapping(MessageReactionResponse::from, Collectors.toList())));
        boolean enabled = systemSettingService.readReceiptsEnabled();

        List<UUID> roomIds = messages.stream().map(m -> m.getRoom().getId()).distinct().toList();
        List<RoomMember> allMembers = roomMemberRepository.findByRoomIdIn(roomIds);
        Map<UUID, Long> memberCountByRoom = allMembers.stream()
                .filter(rm -> {
                    var u = rm.getUser();
                    if (u == null) return false;
                    if (u.isDisabled()) return false;
                    String s = u.getAccountStatus();
                    if (s != null && !s.isBlank() && "DISABLED".equals(s)) return false;
                    return true;
                })
                .collect(Collectors.groupingBy(rm -> rm.getRoom().getId(), Collectors.counting()));
        Map<String, String> roleByRoomAndUser = allMembers.stream()
                .collect(Collectors.toMap(
                        rm -> rm.getRoom().getId() + "_" + rm.getUser().getId(),
                        RoomMember::getRole,
                        (a, b) -> a
                ));

        Map<UUID, MessageResponse.PollData> pollsByMessageId = new HashMap<>();
        List<Poll> polls = pollRepository.findByMessageIdIn(ids);
        if (!polls.isEmpty()) {
            List<UUID> pollIds = polls.stream().map(Poll::getId).toList();
            Map<UUID, List<PollOption>> optionsByPoll = pollOptionRepository.findByPollIdInOrderByPositionAsc(pollIds).stream()
                    .collect(Collectors.groupingBy(opt -> opt.getPoll().getId()));
            Map<UUID, List<PollVote>> votesByPoll = pollVoteRepository.findByPollIdIn(pollIds).stream()
                    .collect(Collectors.groupingBy(vote -> vote.getPoll().getId()));

            for (Poll poll : polls) {
                List<PollOption> options = optionsByPoll.getOrDefault(poll.getId(), List.of());
                List<PollVote> votes = votesByPoll.getOrDefault(poll.getId(), List.of());
                int totalMembers = memberCountByRoom.getOrDefault(poll.getMessage().getRoom().getId(), 0L).intValue();
                int totalVoters = (int) votes.stream().map(vote -> vote.getUser().getId()).distinct().count();
                MessageResponse.PollData pollData = new MessageResponse.PollData(
                        poll.getId(),
                        poll.getQuestion(),
                        poll.isAllowMultiple(),
                        totalMembers,
                        totalVoters,
                        options.stream().map(option -> new MessageResponse.PollOptionData(
                                option.getId(),
                                option.getLabel(),
                                votes.stream().filter(vote -> vote.getOption().getId().equals(option.getId())).count(),
                                votes.stream().anyMatch(vote -> vote.getOption().getId().equals(option.getId())
                                        && actorId != null && vote.getUser().getId().equals(actorId)),
                                votes.stream().filter(vote -> vote.getOption().getId().equals(option.getId()))
                                        .map(vote -> new MessageResponse.PollVoterData(
                                                vote.getUser().getId(),
                                                vote.getUser().getUsername(),
                                                vote.getUser().getName(),
                                                vote.getCreatedAt()))
                                        .toList()
                        )).toList()
                );
                pollsByMessageId.put(poll.getMessage().getId(), pollData);
            }
        }

        Map<UUID, MessageResponse> result = new HashMap<>();
        for (Message m : messages) {
            List<String> roles = List.of();
            if (m.getUser() != null) {
                String key = m.getRoom().getId() + "_" + m.getUser().getId();
                String roomMemberRole = roleByRoomAndUser.getOrDefault(key, "MEMBER");
                boolean isGlobalAdmin = m.getUser().getRoles().stream()
                        .anyMatch(r -> "ADMIN".equalsIgnoreCase(r.getName()));
                roles = MessageResponse.buildRoles(roomMemberRole, isGlobalAdmin);
            }
            result.put(m.getId(), MessageResponse.fromAttachments(
                    m,
                    attachmentsByMessage.get(m.getId()),
                    enabled && m.getUser() != null && m.getUser().getId().equals(actorId)
                            ? readsByMessage.getOrDefault(m.getId(), List.of()) : List.of(),
                    reactionsByMessage.getOrDefault(m.getId(), List.of()),
                    pollsByMessageId.get(m.getId()),
                    roles
            ));
        }
        return result;
    }

    private List<MessageResponse> toResponses(List<Message> messages, UUID actorId) {
        if (messages.isEmpty()) {
            return List.of();
        }
        List<UUID> ids = messages.stream().map(Message::getId).toList();
        Map<UUID, List<Attachment>> attachmentsByMessage = attachmentRepository.findAllByMessageIdIn(ids).stream()
                .collect(Collectors.groupingBy(a -> a.getMessage().getId()));
        Map<UUID, List<ReadReceiptResponse>> readsByMessage = messageReadRepository.findByMessageIdIn(ids).stream()
                .collect(Collectors.groupingBy(read -> read.getMessage().getId(),
                        Collectors.mapping(ReadReceiptResponse::from, Collectors.toList())));
        Map<UUID, List<MessageReactionResponse>> reactionsByMessage = reactionRepository.findByMessageIdIn(ids).stream()
                .collect(Collectors.groupingBy(reaction -> reaction.getMessage().getId(),
                        Collectors.mapping(MessageReactionResponse::from, Collectors.toList())));
        boolean enabled = systemSettingService.readReceiptsEnabled();

        // Batch-load room members for all message authors to compute roles
        UUID roomId = messages.get(0).getRoom().getId();
        List<UUID> authorIds = messages.stream()
                .filter(m -> m.getUser() != null)
                .map(m -> m.getUser().getId())
                .distinct()
                .toList();
        Map<UUID, String> memberRoleByUserId = roomMemberRepository
                .findByRoomIdAndUserIdIn(roomId, authorIds)
                .stream()
                .collect(Collectors.toMap(rm -> rm.getUser().getId(), rm -> rm.getRole(), (a, b) -> a));

        return messages.stream().map(m -> {
            List<String> roles = List.of();
            if (m.getUser() != null) {
                String roomMemberRole = memberRoleByUserId.getOrDefault(m.getUser().getId(), "MEMBER");
                boolean isGlobalAdmin = m.getUser().getRoles().stream()
                        .anyMatch(r -> "ADMIN".equalsIgnoreCase(r.getName()));
                roles = MessageResponse.buildRoles(roomMemberRole, isGlobalAdmin);
            }
            return MessageResponse.fromAttachments(m, attachmentsByMessage.get(m.getId()),
                enabled && m.getUser() != null && m.getUser().getId().equals(actorId)
                        ? readsByMessage.getOrDefault(m.getId(), List.of()) : List.of(),
                reactionsByMessage.getOrDefault(m.getId(), List.of()), pollFor(m, actorId), roles);
        }).toList();
    }

    private MessageResponse.PollData pollFor(Message message, UUID actorId) {
        Poll poll = pollRepository.findByMessageId(message.getId()).orElse(null);
        if (poll == null) return null;
        List<PollOption> options = pollOptionRepository.findByPollIdInOrderByPositionAsc(List.of(poll.getId()));
        List<PollVote> votes = pollVoteRepository.findByPollIdIn(List.of(poll.getId()));
        int totalMembers = (int) roomMemberRepository.findByRoomId(message.getRoom().getId()).stream()
                .filter(m -> {
                    var u = m.getUser();
                    if (u == null) return false;
                    if (u.isDisabled()) return false;
                    String s = u.getAccountStatus();
                    if (s != null && !s.isBlank() && "DISABLED".equals(s)) return false;
                    return true;
                })
                .count();
        int totalVoters = (int) votes.stream().map(vote -> vote.getUser().getId()).distinct().count();
        return new MessageResponse.PollData(poll.getId(), poll.getQuestion(), poll.isAllowMultiple(), totalMembers, totalVoters, options.stream()
                .map(option -> new MessageResponse.PollOptionData(option.getId(), option.getLabel(),
                        votes.stream().filter(vote -> vote.getOption().getId().equals(option.getId())).count(),
                        votes.stream().anyMatch(vote -> vote.getOption().getId().equals(option.getId())
                                && actorId != null && vote.getUser().getId().equals(actorId)),
                        votes.stream().filter(vote -> vote.getOption().getId().equals(option.getId()))
                                .map(vote -> new MessageResponse.PollVoterData(vote.getUser().getId(), vote.getUser().getUsername(), vote.getUser().getName(), vote.getCreatedAt()))
                                .toList()))
                .toList());
    }

    @Transactional
    public boolean toggleFavorite(UUID messageId, AuthenticatedUser actor) {
        requireWritable(actor);
        Message message = messageRepository.findById(messageId)
                .filter(m -> m.getDeletedAt() == null)
                .orElseThrow(() -> ApiExceptions.notFound("message/" + messageId));
        Room room = message.getRoom();
        requireMember(room, actor);

        var existing = favoriteRepository.findByUserIdAndMessageId(actor.id(), messageId);
        boolean isFavoriteNow;
        if (existing.isPresent()) {
            favoriteRepository.delete(existing.get());
            isFavoriteNow = false;
        } else {
            User user = actorUser(actor.id());
            favoriteRepository.save(new UserMessageFavorite(user, message));
            isFavoriteNow = true;
        }

        eventPublisher.publishMessageFavoriteUpdated(actor.id(), room.getId(), messageId, isFavoriteNow);
        return isFavoriteNow;
    }

    @Transactional
    public boolean removeFavorite(UUID messageId, AuthenticatedUser actor) {
        requireWritable(actor);
        Message message = messageRepository.findById(messageId)
                .filter(m -> m.getDeletedAt() == null)
                .orElseThrow(() -> ApiExceptions.notFound("message/" + messageId));
        Room room = message.getRoom();
        requireMember(room, actor);

        int deleted = favoriteRepository.deleteByUserIdAndMessageId(actor.id(), messageId);
        if (deleted > 0) {
            eventPublisher.publishMessageFavoriteUpdated(actor.id(), room.getId(), messageId, false);
        }
        return false;
    }

    @Transactional(readOnly = true)
    public List<UUID> getFavoriteMessageIds(UUID roomId, AuthenticatedUser actor) {
        Room room = roomOrThrow(roomId);
        requireMember(room, actor);
        return favoriteRepository.findFavoriteMessageIdsByUserIdAndRoomId(actor.id(), roomId);
    }

    @Transactional(readOnly = true)
    public List<FavoriteMessageResponse> getFavorites(UUID roomId, AuthenticatedUser actor) {
        if (roomId != null) {
            Room room = roomOrThrow(roomId);
            requireMember(room, actor);
        }
        List<UserMessageFavorite> favorites = favoriteRepository.findFavoritesByUserId(actor.id(), roomId);
        if (favorites.isEmpty()) {
            return List.of();
        }

        List<Message> messages = favorites.stream().map(UserMessageFavorite::getMessage).toList();
        Map<UUID, MessageResponse> responseByMessageId = toResponsesMultiRoom(messages, actor.id()).stream()
                .collect(Collectors.toMap(MessageResponse::id, m -> m, (a, b) -> a));

        return favorites.stream()
                .map(f -> {
                    Message m = f.getMessage();
                    Room r = m.getRoom();
                    MessageResponse msgResponse = responseByMessageId.get(m.getId());
                    if (msgResponse == null) return null;
                    return new FavoriteMessageResponse(
                            f.getId(),
                            f.getCreatedAt(),
                            r.getId(),
                            r.getName(),
                            r.getType(),
                            msgResponse
                    );
                })
                .filter(Objects::nonNull)
                .toList();
    }

    private List<MessageResponse> toResponsesMultiRoom(List<Message> messages, UUID actorId) {
        if (messages.isEmpty()) return List.of();
        Map<UUID, List<Message>> byRoom = messages.stream()
                .collect(Collectors.groupingBy(m -> m.getRoom().getId()));
        Map<UUID, MessageResponse> mapped = new HashMap<>();
        for (List<Message> roomMessages : byRoom.values()) {
            List<MessageResponse> responses = toResponses(roomMessages, actorId);
            for (MessageResponse res : responses) {
                mapped.put(res.id(), res);
            }
        }
        return messages.stream().map(m -> mapped.get(m.getId())).filter(Objects::nonNull).toList();
    }

    @Transactional(readOnly = true)
    public List<ReadReceiptResponse> getMessageReaders(UUID messageId, AuthenticatedUser actor) {
        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> ApiExceptions.notFound("Mensagem não encontrada"));
        requireMember(message.getRoom(), actor);
        if (!systemSettingService.readReceiptsEnabled()) {
            return List.of();
        }
        return messageReadRepository.findByMessageIdWithUser(messageId).stream()
                .map(ReadReceiptResponse::from)
                .toList();
    }
}
