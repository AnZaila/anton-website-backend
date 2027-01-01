-- CreateTable
CREATE TABLE IF NOT EXISTS `ArcadeAnnouncement` (
    `id` CHAR(36) NOT NULL,
    `game` VARCHAR(32) NOT NULL DEFAULT 'zombie-survivor',
    `version` VARCHAR(24) NOT NULL,
    `titleZh` VARCHAR(120) NOT NULL,
    `titleEn` VARCHAR(120) NOT NULL DEFAULT '',
    `summaryZh` VARCHAR(240) NOT NULL DEFAULT '',
    `summaryEn` VARCHAR(240) NOT NULL DEFAULT '',
    `badgeZh` VARCHAR(24) NOT NULL DEFAULT '',
    `badgeEn` VARCHAR(24) NOT NULL DEFAULT '',
    `itemsJson` LONGTEXT NOT NULL,
    `published` BOOLEAN NOT NULL DEFAULT true,
    `pinned` BOOLEAN NOT NULL DEFAULT false,
    `publishedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ArcadeAnnouncement_game_version_key`(`game`, `version`),
    INDEX `ArcadeAnnouncement_game_published_pinned_publishedAt_idx`(`game`, `published`, `pinned`, `publishedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed initial Zombie Survivor 3D update announcements (idempotent: safe to re-run)
INSERT INTO `ArcadeAnnouncement` (
    `id`, `game`, `version`, `titleZh`, `titleEn`, `summaryZh`, `summaryEn`,
    `badgeZh`, `badgeEn`, `itemsJson`, `published`, `pinned`, `publishedAt`, `createdAt`, `updatedAt`
) VALUES
(
    'a1000000-0000-4000-8000-000000002400',
    'zombie-survivor',
    'v2.4.0',
    '极限闪避、机制丧尸与全服排行榜',
    'Perfect Dodge, Tactical Horde & Leaderboard',
    '动作手感、战术怪物生态、全服云端榜单与联机视觉全同步重磅上线！',
    'Action feel, tactical zombies, cloud leaderboards & full co-op visual sync!',
    '最新',
    'NEW',
    '[{"tag":"combat","titleZh":"⚡ 完美闪避（极限闪避）& 3D 冲刺残影","titleEn":"⚡ Perfect Dodge & 3D Dash Ghosts","descZh":"冲刺留下半透明 3D 残影；擦边躲开敌弹、激光、Boss 震地或狙击红线触发单人子弹时间 + 2.6 秒 100% 金色必暴 + 返还 35% 冲刺冷却！","descEn":"Dash leaves 3D ghosts; narrowly dodging attacks triggers slow-mo, 2.6s 100% Crit & 35% Dash CD refund!"},{"tag":"combat","titleZh":"🎯 三种瞄准策略 & 连杀狂潮（Combo）","titleEn":"🎯 Aim Modes & Kill-Streak Combo","descZh":"支持一键切换「最近 / 锁首领 / 鼠标手动」瞄准；连杀达 20/50/100/200 触发播报并叠加最高 +20% 暴击与金币加成！","descEn":"Switch between Nearest / Boss-First / Manual Mouse aim; kill streaks boost Crit & Gold up to +20%!"},{"tag":"content","titleZh":"🧟 4 种机制丧尸 + 灼烧/冰冻 3D 状态光环","titleEn":"🧟 4 Tactical Zombies & 3D Debuff Visuals","descZh":"新增防暴重盾尸（正面减伤 75%）、自爆油桶怪（击杀连锁轰炸尸群）、血月治疗萨满与激光狙击尸；全怪物支持火焰/冰晶/易伤 3D 特效！","descEn":"Added Riot Shielder, Volatile Bomber, Blood Shaman & Cyber Sniper plus visible 3D Burn/Freeze/Brittle VFX!"},{"tag":"content","titleZh":"⚡ 街景机关（变电箱/液氮罐）& 无尽随机事件","titleEn":"⚡ EMP/Cryo Street Props & Wave Modifiers","descZh":"街区新增可射击高压变电箱（EMP 麻痹破盾）与工业液氮罐（大范围冰冻）；无尽模式每 3 波随机触发血月狂潮、油桶盛宴、黄金哥布林或空投支援！","descEn":"Shoot EMP Transformers & Cryo Tanks; Endless triggers Blood Moon, Bomber Feast, Gold Goblins & Supply Drops every 3 waves!"},{"tag":"feature","titleZh":"★ 12 个英雄星徽之力 + 每日悬赏 + 超武图鉴","titleEn":"★ 12 Hero Star Powers, Daily Bounties & Codex","descZh":"每位幸存者新增 2 选 1 专属星徽机制；新增每日 3 个悬赏任务、7 大超武合成配方表与 9 种丧尸弱点图鉴！","descEn":"Unlock 2 Star Powers per hero, claim 3 Daily Bounties, and inspect Evolution recipes & Bestiary!"},{"tag":"feature","titleZh":"🏆 全服云端排行榜 + 流派预设 + 2 秒实景试射","titleEn":"🏆 Global Leaderboard, Loadout Presets & 2s Test Fire","descZh":"新增全服无尽存活/击杀/闯关三大榜单、3 套快捷流派方案一键切换、芯片一键全合/最强装配，以及军械库 2 秒实景连发射击演示！","descEn":"Compete on 3 Global Leaderboards, save 3 Loadout Presets, batch-merge chips & test-fire any gun for 2s!"},{"tag":"coop","titleZh":"💬 联机快捷头顶气泡 & 客机全视觉同步","titleEn":"💬 Co-op Quick Pins & Full Visual Sync","descZh":"联机新增「救我 / 空投 / 进门 / 点赞」3D 头顶漫画气泡，狙击红线、萨满治疗波、震地红圈、祭坛与异常状态全面同步，结算新增 DPS 占比统计与 MVP 勋章！","descEn":"Send 3D overhead tactical pins, enjoy full host-to-guest FX sync, post-run DPS breakdown & Co-op MVP medals!"},{"tag":"balance","titleZh":"📱 闯关断点续玩、切后台自动暂停 & 云端秒同步","titleEn":"📱 Stage Checkpoints, Auto-Pause & Cloud Sync","descZh":"闯关模式支持中途存档续打；单人切后台自动暂停；选技能栏改为超薄半透明条+移动端「ⓘ 详情」展开；后端完整持久化全部养成数据！","descEn":"Resume Stage Mode checkpoints, auto-pause on tab hide, slim skill strip with mobile Info toggle & full backend persistence!"}]',
    true,
    true,
    '2026-01-02 02:00:00.000',
    CURRENT_TIMESTAMP(3),
    CURRENT_TIMESTAMP(3)
),
(
    'a1000000-0000-4000-8000-000000002300',
    'zombie-survivor',
    'v2.3.0',
    '《荒野乱斗》手游 UI 全面重构',
    'Brawl Stars–Style Mobile UI Overhaul',
    '硬朗描边卡通视觉、矢量 SVG 图标与全场景开箱升级特效全面上线。',
    'Bold comic outlines, unified SVG icons, Starr-Drop gacha & celebration FX.',
    'UI重构',
    'UI',
    '[{"tag":"ui","titleZh":"🎨 卡通硬边描边 UI + 统一矢量 SVG 图标","titleEn":"🎨 Bold Comic UI & Unified Vector SVG Icons","descZh":"重绘大厅与局内全部按钮、面板与矢量武器/技能/芯片图标，新增 Starr-Drop 风格芯片盲盒开箱动画、升级烟花庆典与点击遮罩关闭弹窗。","descEn":"Rebuilt Lobby & HUD with comic outlines, SVG badges, Starr-Drop gacha reveal, celebration bursts & backdrop close."},{"tag":"ui","titleZh":"🧭 屏幕外带距离方向箭头 & 精简右上角菜单","titleEn":"🧭 Off-Screen Distance Arrows & Unified Menu","descZh":"Boss、空投、传送门、倒地队友与血包在视野外显示旋转指引箭头与距离；音乐/音效/暂停/画质收纳为单一菜单按钮，局内局外一致。","descEn":"Added edge distance arrows for key targets and consolidated Audio/Pause/Settings into one clean menu button."}]',
    true,
    false,
    '2026-01-01 12:00:00.000',
    CURRENT_TIMESTAMP(3),
    CURRENT_TIMESTAMP(3)
),
(
    'a1000000-0000-4000-8000-000000002200',
    'zombie-survivor',
    'v2.2.0',
    '元气闯关模式、武器工坊与 7 大超武',
    'Stage Campaign, Workshop & 7 Evolutions',
    '3 大章节 9 关闯关模式、Lv.5 宗师镀金武器与 7 套超武进化齐聚！',
    '3-Chapter Stage Mode, Lv.5 Masterwork guns & all 7 Super-Weapon Evolutions.',
    '大版本',
    'MAJOR',
    '[{"tag":"content","titleZh":"🏰 3 章 9 关闯关模式（单人 & 联机）","titleEn":"🏰 3-Chapter × 3-Floor Stage Mode (Solo & Co-op)","descZh":"新增霓虹废都、绯红熔炉、极寒核心三大主题章节场景、3D 传送门、三章独立 Boss 涂装与奇遇祭坛，支持最多 4 人联机闯关。","descEn":"Fight across Neon Ruins, Crimson Forge & Cryo Citadel with 3D warp portals, unique chapter Bosses & shrines."},{"tag":"content","titleZh":"🔫 3 把终极新武器 + Lv.5 宗师镀金 + 全 7 套超武","titleEn":"🔫 3 Endgame Guns, Lv.5 Masterwork & All 7 Evolutions","descZh":"实装电磁链锯枪、追踪蜂群导弹、暗物质黑洞炮；武器可升至 Lv.5 宗师镀金（Lv.3 解锁专属特性）；补齐全部 7 套副武超武进化与 5 款独立 3D 脚底光环。","descEn":"Added Arc Storm, Swarm Missiles & Singularity Cannon, Lv.1-5 upgrades, all 7 Evolutions & 5 distinct 3D foot auras."}]',
    true,
    false,
    '2025-12-31 12:00:00.000',
    CURRENT_TIMESTAMP(3),
    CURRENT_TIMESTAMP(3)
),
(
    'a1000000-0000-4000-8000-000000002100',
    'zombie-survivor',
    'v2.1.0',
    '超级技能系统、联机空投与竖屏优化',
    'Ultimate Skills, Co-op Drops & Portrait View',
    '6 英雄专属 3D 超级技能、房主无缝迁移与移动端全屏/竖屏体验优化。',
    '6 3D Ultimates, host migration, synced co-op drops & portrait camera polish.',
    '',
    '',
    '[{"tag":"combat","titleZh":"💥 6 英雄专属 3D 超级技能","titleEn":"💥 6 Signature 3D Ultimate Abilities","descZh":"时间（40%）+ 经验拾取（60%）双权重充能，解锁天基核脉冲、绝对零度领域、午时死神齐射、雷霆影刃乱舞、堡垒神盾震击、地狱火空袭！","descEn":"Dual-weight charge Ultimates unique to each Survivor outfit with full 3D VFX & co-op broadcast."},{"tag":"coop","titleZh":"🤝 联机房主无缝迁移、同步空投 & 竖屏广角优化","titleEn":"🤝 Seamless Host Migration, Co-op Drops & Portrait Camera","descZh":"房主退出后自动移交主机不断局；联机支持全队抢空投与队友特效同步；优化手机竖屏可见视野与 iOS 沉浸全屏兼容。","descEn":"Automatic host handover, synced squad Supply Drops, wider portrait FOV & iOS fullscreen support."}]',
    true,
    false,
    '2025-12-30 12:00:00.000',
    CURRENT_TIMESTAMP(3),
    CURRENT_TIMESTAMP(3)
)
ON DUPLICATE KEY UPDATE
    `titleZh` = VALUES(`titleZh`),
    `titleEn` = VALUES(`titleEn`),
    `summaryZh` = VALUES(`summaryZh`),
    `summaryEn` = VALUES(`summaryEn`),
    `badgeZh` = VALUES(`badgeZh`),
    `badgeEn` = VALUES(`badgeEn`),
    `itemsJson` = VALUES(`itemsJson`),
    `published` = VALUES(`published`),
    `pinned` = VALUES(`pinned`),
    `publishedAt` = VALUES(`publishedAt`),
    `updatedAt` = CURRENT_TIMESTAMP(3);
