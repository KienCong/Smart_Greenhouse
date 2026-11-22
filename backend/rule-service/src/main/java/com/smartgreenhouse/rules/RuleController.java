package com.smartgreenhouse.rules;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/automation/rules")
@CrossOrigin(origins = "*")
public class RuleController {
    public record Toggle(@NotNull Boolean enabled) {}

    private final RuleService rules;

    public RuleController(RuleService rules) {
        this.rules = rules;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Rule create(@Valid @RequestBody RuleDefinition definition) {
        return rules.create(definition);
    }

    @GetMapping("/{id}")
    public Rule get(@PathVariable String id) {
        return rules.get(id);
    }

    @PutMapping("/{id}")
    public Rule update(@PathVariable String id, @Valid @RequestBody RuleDefinition definition) {
        return rules.update(id, definition);
    }

    @PatchMapping("/{id}/enabled")
    public Rule setEnabled(@PathVariable String id, @Valid @RequestBody Toggle toggle) {
        return rules.setEnabled(id, toggle.enabled());
    }
}
