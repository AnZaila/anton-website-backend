-- 管理菜单改为 view，写操作做成挂在菜单下的按钮。
USE `anton_website`;

UPDATE `Menu`
SET `permissionCode` = CASE `path`
  WHEN '/manage/roles' THEN 'roles:view'
  WHEN '/manage/menus' THEN 'menus:view'
  WHEN '/manage/profile' THEN 'profile:view'
  WHEN '/manage/skills' THEN 'skills:view'
  WHEN '/manage/posts' THEN 'posts:view'
  WHEN '/manage/projects' THEN 'projects:view'
  WHEN '/manage/games' THEN 'games:view'
  WHEN '/manage/anime' THEN 'anime:view'
  WHEN '/manage/resume' THEN 'resume:view'
  WHEN '/manage/places' THEN 'places:view'
  WHEN '/manage/marquee' THEN 'marquee:view'
  ELSE `permissionCode`
END
WHERE `kind` = 'menu' AND `path` LIKE '/manage/%';

INSERT INTO `Menu` (`id`, `label`, `path`, `icon`, `kind`, `permissionCode`, `sortOrder`, `visible`, `parentId`)
SELECT UUID(), '编辑', '', 'edit', 'button', REPLACE(`parent`.`permissionCode`, ':view', ':write'), 100, 0, `parent`.`id`
FROM `Menu` `parent`
LEFT JOIN `Menu` `btn`
  ON `btn`.`parentId` = `parent`.`id`
 AND `btn`.`kind` = 'button'
 AND `btn`.`permissionCode` = REPLACE(`parent`.`permissionCode`, ':view', ':write')
WHERE `parent`.`kind` = 'menu'
  AND `parent`.`path` LIKE '/manage/%'
  AND `parent`.`permissionCode` LIKE '%:view'
  AND `btn`.`id` IS NULL;

INSERT IGNORE INTO `MenuRole` (`menuId`, `roleId`)
SELECT `btn`.`id`, `link`.`roleId`
FROM `Menu` `btn`
INNER JOIN `MenuRole` `link` ON `link`.`menuId` = `btn`.`parentId`
WHERE `btn`.`kind` = 'button';
