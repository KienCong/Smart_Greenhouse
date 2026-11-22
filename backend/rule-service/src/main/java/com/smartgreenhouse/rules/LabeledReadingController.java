package com.smartgreenhouse.rules;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Date;
import java.util.Map;

@RestController
@RequestMapping("/internal/labeled-readings")
public class LabeledReadingController {
    public record Reading(
            @JsonProperty("_id") @NotBlank @Pattern(regexp = "[a-fA-F0-9]{24}") String id,
            @JsonProperty("field_id") @NotBlank @Pattern(regexp = "[a-fA-F0-9]{24}") String fieldId,
            @JsonProperty("measured_at") @NotNull Instant measuredAt,
            @NotNull Map<String, Object> raw,
            Map<String, Object> quality) {}

    private final RuleWorker worker;

    public LabeledReadingController(RuleWorker worker) {
        this.worker = worker;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void receive(@Valid @RequestBody Reading event) {
        worker.accept(new Document("_id", new ObjectId(event.id()))
                .append("field_id", new ObjectId(event.fieldId()))
                .append("measured_at", Date.from(event.measuredAt()))
                .append("raw", new Document(event.raw()))
                .append("quality", event.quality() == null ? null : new Document(event.quality())));
    }
}
