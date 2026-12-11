package br.gov.pb.cge.konnix.api.message.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record MessageWindowResponse(List<MessageResponse> messages, boolean hasOlder, boolean hasNewer,
                                    Cursor olderCursor, Cursor newerCursor) {
    public record Cursor(Instant date, UUID id) {}
}
