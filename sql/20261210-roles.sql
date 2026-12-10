-- 角色授权页。菜单创建不再绑角色；授权在角色上勾资源。
USE `anton_website`;

INSERT INTO `Menu` (`id`, `label`, `path`, `icon`, `kind`, `permissionCode`, `sortOrder`, `visible`, `parentId`)
SELECT UUID(), '角色', '/manage/roles', 'badge', 'menu', 'roles:write', 0, 1, `parent`.`id`
FROM `Menu` `parent`
LEFT JOIN `Menu` `existing` ON `existing`.`path` = '/manage/roles'
WHERE `parent`.`path` = '/manage' AND `parent`.`kind` = 'directory' AND `existing`.`id` IS NULL;

INSERT IGNORE INTO `MenuRole` (`menuId`, `roleId`)
SELECT `m`.`id`, `r`.`id`
FROM `Menu` `m`
CROSS JOIN `Role` `r`
WHERE `m`.`path` = '/manage/roles' AND `r`.`code` = 'admin';
