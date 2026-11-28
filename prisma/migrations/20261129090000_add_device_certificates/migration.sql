-- Device certificates (Phase 8). Additive only: creates one new table.

-- CreateTable
CREATE TABLE `device_certificates` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `device_id` INTEGER NOT NULL,
    `serial_number` VARCHAR(64) NOT NULL,
    `subject` VARCHAR(255) NOT NULL,
    `issued_at` DATETIME(0) NOT NULL,
    `expires_at` DATETIME(0) NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
    `revoked_at` DATETIME(0) NULL,
    `revocation_reason` VARCHAR(255) NULL,
    `issued_by` INTEGER NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `device_certificates_serial_number_key`(`serial_number`),
    INDEX `device_certificates_device_id_status_idx`(`device_id`, `status`),
    INDEX `device_certificates_expires_at_idx`(`expires_at`),
    INDEX `device_certificates_issued_by_idx`(`issued_by`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `device_certificates` ADD CONSTRAINT `device_certificates_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `registered_devices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `device_certificates` ADD CONSTRAINT `device_certificates_issued_by_fkey` FOREIGN KEY (`issued_by`) REFERENCES `system_administrators`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
