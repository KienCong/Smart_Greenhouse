package com.smartgreenhouse.automation.repository;

import com.smartgreenhouse.automation.model.deviceCommand;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface DeviceCommandRepository
        extends MongoRepository<deviceCommand, String> {
}
