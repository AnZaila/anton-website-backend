-- AlterTable
ALTER TABLE `Post` ADD COLUMN `tags` VARCHAR(300) NOT NULL DEFAULT '';

-- Backfill existing category and life/work into comma-separated tags
UPDATE `Post`
SET `tags` = IFNULL(LEFT(CONCAT_WS(', ',
  CASE `kind` WHEN 'life' THEN '生活' WHEN 'work' THEN '工作' ELSE NULL END,
  NULLIF(`category`, '')
), 300), '');

ALTER TABLE `Post` DROP COLUMN `category`, DROP COLUMN `kind`;
