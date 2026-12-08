-- Keep a supporting index for the template foreign key before removing uniqueness.
ALTER TABLE `activities`
  ADD COLUMN `section_label` VARCHAR(80) NULL,
  ADD INDEX `activities_template_activity_id_scheduled_opens_at_idx`
    (`template_activity_id`, `scheduled_opens_at`);

ALTER TABLE `activities`
  DROP INDEX `activities_template_activity_id_scheduled_opens_at_key`;
