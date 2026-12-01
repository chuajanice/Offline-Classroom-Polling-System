-- Device enrollment codes (Phase 8b). Additive only: creates one new table.

-- CreateTable
CREATE TABLE `device_enrollment_codes` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `device_id` INTEGER NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(0) NOT NULL,
    `used_at` DATETIME(0) NULL,
    `created_by` INTEGER NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `device_enrollment_codes_code_hash_key`(`code_hash`),
    INDEX `device_enrollment_codes_device_id_used_at_idx`(`device_id`, `used_at`),
    INDEX `device_enrollment_codes_expires_at_idx`(`expires_at`),
    INDEX `device_enrollment_codes_created_by_idx`(`created_by`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `device_enrollment_codes` ADD CONSTRAINT `device_enrollment_codes_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `registered_devices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_enrollment_codes` ADD CONSTRAINT `device_enrollment_codes_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `system_administrators`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
