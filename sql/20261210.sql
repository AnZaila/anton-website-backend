-- 菜单增加权限码，并按路径回填。不删表、不改角色绑定。
USE `anton_website`;

ALTER TABLE `Menu` ADD COLUMN `permissionCode` VARCHAR(80) NOT NULL DEFAULT '';

UPDATE `Menu` SET `permissionCode` = CASE `path`
  WHEN '/' THEN 'home:view'
  WHEN '/posts' THEN 'posts:view'
  WHEN '/projects' THEN 'projects:view'
  WHEN '/games' THEN 'games:view'
  WHEN '/anime' THEN 'anime:view'
  WHEN '/resume' THEN 'resume:view'
  WHEN '/places' THEN 'places:view'
  WHEN '/manage/menus' THEN 'menus:write'
  WHEN '/manage/profile' THEN 'profile:write'
  WHEN '/manage/skills' THEN 'skills:write'
  WHEN '/manage/posts' THEN 'posts:write'
  WHEN '/manage/projects' THEN 'projects:write'
  WHEN '/manage/games' THEN 'games:write'
  WHEN '/manage/anime' THEN 'anime:write'
  WHEN '/manage/resume' THEN 'resume:write'
  WHEN '/manage/places' THEN 'places:write'
  WHEN '/manage/marquee' THEN 'marquee:write'
  ELSE `permissionCode`
END
WHERE `kind` = 'menu';
