ALTER TABLE `activities`
  ADD COLUMN `student_capacity` INT NULL,
  ADD COLUMN `session_start_minute` INT NULL,
  ADD COLUMN `session_end_minute` INT NULL,
  ADD COLUMN `template_activity_id` INT NULL;

ALTER TABLE `activities`
  ADD CONSTRAINT `chk_activities_student_capacity`
    CHECK (`student_capacity` IS NULL OR `student_capacity` BETWEEN 1 AND 10000),
  ADD CONSTRAINT `chk_activities_session_hours`
    CHECK (
      (`session_start_minute` IS NULL AND `session_end_minute` IS NULL)
      OR (
        `session_start_minute` IS NOT NULL AND `session_end_minute` IS NOT NULL
        AND `session_start_minute` BETWEEN 0 AND 1439
        AND `session_end_minute` BETWEEN 0 AND 1439
        AND `session_start_minute` <> `session_end_minute`
      )
    ),
  ADD UNIQUE INDEX `activities_template_activity_id_scheduled_opens_at_key`
    (`template_activity_id`, `scheduled_opens_at`),
  ADD INDEX `activities_status_scheduled_opens_at_idx` (`status`, `scheduled_opens_at`),
  ADD INDEX `activities_status_scheduled_closes_at_idx` (`status`, `scheduled_closes_at`),
  ADD CONSTRAINT `activities_template_activity_id_fkey`
    FOREIGN KEY (`template_activity_id`) REFERENCES `activities` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
