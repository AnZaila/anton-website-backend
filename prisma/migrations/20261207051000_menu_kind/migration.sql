ALTER TABLE `Menu` ADD COLUMN `kind` VARCHAR(20) NOT NULL DEFAULT 'menu';

UPDATE `Menu` SET `kind` = 'directory' WHERE `path` = '/manage' AND `placement` = 'site';

UPDATE `Menu` AS child
INNER JOIN `Menu` AS parent ON parent.`path` = '/manage' AND parent.`kind` = 'directory'
SET child.`parentId` = parent.`id`
WHERE child.`placement` = 'manage' AND child.`parentId` IS NULL;

ALTER TABLE `Menu` DROP COLUMN `placement`;
