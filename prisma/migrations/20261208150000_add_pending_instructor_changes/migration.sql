CREATE TABLE `pollify_sync_identity` (
  `id` INTEGER NOT NULL,
  `source_id` CHAR(36) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
INSERT INTO `pollify_sync_identity` (`id`, `source_id`) VALUES (1, UUID());

CREATE TABLE `admin_instructor_snapshots` (
  `id` INTEGER NOT NULL,
  `source_id` CHAR(36) NOT NULL,
  `full_name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(150) NOT NULL,
  `is_active` BOOLEAN NOT NULL,
  `must_change_password` BOOLEAN NOT NULL,
  `created_at` DATETIME(0) NOT NULL,
  `last_login_at` DATETIME(0) NULL,
  `classroom_count` INTEGER NOT NULL,
  `active_sessions` INTEGER NOT NULL,
  `has_history` BOOLEAN NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `pending_instructor_changes` (
  `id` CHAR(36) NOT NULL,
  `instructor_id` INTEGER NOT NULL,
  `source_id` CHAR(36) NOT NULL,
  `instructor_email` VARCHAR(150) NOT NULL,
  `requested_by` INTEGER NOT NULL,
  `operation` ENUM('ACTIVATE', 'DEACTIVATE', 'RESET_PASSWORD', 'DELETE') NOT NULL,
  `reason` VARCHAR(255) NULL,
  `password_hash` VARCHAR(255) NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `exported_at` DATETIME(0) NULL,
  UNIQUE INDEX `pending_instructor_changes_instructor_id_key` (`instructor_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `instructor_change_receipts` (
  `id` CHAR(36) NOT NULL,
  `result` ENUM('APPLIED', 'REJECTED') NOT NULL,
  `message` VARCHAR(255) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
