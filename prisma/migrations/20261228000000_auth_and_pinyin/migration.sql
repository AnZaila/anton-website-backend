-- CreateTable
CREATE TABLE `User` (
    `id` CHAR(36) NOT NULL,
    `username` VARCHAR(40) NOT NULL,
    `displayName` VARCHAR(60) NOT NULL DEFAULT '',
    `email` VARCHAR(160) NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `roleCode` VARCHAR(40) NOT NULL DEFAULT 'user',
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_username_key`(`username`),
    UNIQUE INDEX `User_email_key`(`email`),
    INDEX `User_roleCode_idx`(`roleCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SiteSetting` (
    `key` VARCHAR(80) NOT NULL,
    `value` TEXT NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PinyinProgress` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `completedLessons` LONGTEXT NOT NULL,
    `masteredSymbols` TEXT NOT NULL,
    `mistakes` LONGTEXT NOT NULL,
    `typingBestWpm` INTEGER NOT NULL DEFAULT 0,
    `typingBestAcc` INTEGER NOT NULL DEFAULT 0,
    `typingSessions` INTEGER NOT NULL DEFAULT 0,
    `listenTotal` INTEGER NOT NULL DEFAULT 0,
    `listenCorrect` INTEGER NOT NULL DEFAULT 0,
    `xp` INTEGER NOT NULL DEFAULT 0,
    `streakDays` INTEGER NOT NULL DEFAULT 0,
    `lastStudyDate` VARCHAR(20) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PinyinProgress_userId_key`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PinyinProgress` ADD CONSTRAINT `PinyinProgress_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
