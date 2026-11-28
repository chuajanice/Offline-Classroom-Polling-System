-- Device registry (Phase 7). Additive only: creates one new table and changes nothing existing.

-- CreateTable
CREATE TABLE `registered_devices` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `device_identifier` VARCHAR(64) NOT NULL,
    `label` VARCHAR(120) NOT NULL,
    `owner_type` VARCHAR(10) NOT NULL,
    `instructor_id` INTEGER NULL,
    `student_reference` VARCHAR(40) NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    `verified_at` DATETIME(0) NOT NULL,
    `verified_by` INTEGER NOT NULL,
    `registered_by` INTEGER NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `registered_devices_device_identifier_key`(`device_identifier`),
    INDEX `registered_devices_owner_type_status_idx`(`owner_type`, `status`),
    INDEX `registered_devices_instructor_id_idx`(`instructor_id`),
    INDEX `registered_devices_student_reference_idx`(`student_reference`),
    INDEX `registered_devices_registered_by_idx`(`registered_by`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `registered_devices` ADD CONSTRAINT `registered_devices_instructor_id_fkey` FOREIGN KEY (`instructor_id`) REFERENCES `instructors`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `registered_devices` ADD CONSTRAINT `registered_devices_registered_by_fkey` FOREIGN KEY (`registered_by`) REFERENCES `system_administrators`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
