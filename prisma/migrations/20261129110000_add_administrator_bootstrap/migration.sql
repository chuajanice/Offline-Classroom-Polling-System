-- Database-level guard that closes public first-administrator registration.
CREATE TABLE `administrator_bootstrap` (
  `id` INTEGER NOT NULL DEFAULT 1,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `administrator_bootstrap` (`id`)
SELECT 1
WHERE EXISTS (SELECT 1 FROM `system_administrators`)
LIMIT 1;
