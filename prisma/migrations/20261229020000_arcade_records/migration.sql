-- CreateTable
CREATE TABLE `ArcadeMatch` (
    `id` CHAR(36) NOT NULL,
    `game` VARCHAR(32) NOT NULL,
    `roomCode` VARCHAR(16) NOT NULL DEFAULT '',
    `hostUserId` CHAR(36) NULL,
    `winnerName` VARCHAR(80) NOT NULL DEFAULT '',
    `summary` VARCHAR(240) NOT NULL DEFAULT '',
    `playersJson` TEXT NOT NULL,
    `chatLogsJson` LONGTEXT NOT NULL,
    `resultJson` LONGTEXT NOT NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ArcadeMatch_game_endedAt_idx`(`game`, `endedAt`),
    INDEX `ArcadeMatch_roomCode_idx`(`roomCode`),
    INDEX `ArcadeMatch_hostUserId_idx`(`hostUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ArcadeRecord` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `recordsJson` LONGTEXT NOT NULL,
    `totalPlays` INTEGER NOT NULL DEFAULT 0,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ArcadeRecord_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ArcadeRecord` ADD CONSTRAINT `ArcadeRecord_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
