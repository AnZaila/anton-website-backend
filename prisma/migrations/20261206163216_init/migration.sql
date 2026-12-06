-- CreateTable
CREATE TABLE `Profile` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `name` VARCHAR(80) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `bio` TEXT NOT NULL,
    `location` VARCHAR(80) NOT NULL DEFAULT '',
    `email` VARCHAR(160) NOT NULL DEFAULT '',
    `github` VARCHAR(300) NOT NULL DEFAULT '',
    `avatarUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Skill` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(80) NOT NULL,
    `category` VARCHAR(40) NOT NULL,
    `level` INTEGER NOT NULL DEFAULT 3,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Post` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(160) NOT NULL,
    `slug` VARCHAR(180) NOT NULL,
    `summary` VARCHAR(400) NOT NULL,
    `content` LONGTEXT NOT NULL,
    `coverUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `published` BOOLEAN NOT NULL DEFAULT false,
    `publishedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Post_slug_key`(`slug`),
    INDEX `Post_published_publishedAt_idx`(`published`, `publishedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Project` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `summary` VARCHAR(400) NOT NULL,
    `description` TEXT NOT NULL,
    `url` VARCHAR(300) NOT NULL DEFAULT '',
    `repoUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `tags` VARCHAR(300) NOT NULL DEFAULT '',
    `coverUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `featured` BOOLEAN NOT NULL DEFAULT false,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Game` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(160) NOT NULL,
    `coverUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `description` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `platform` VARCHAR(80) NOT NULL DEFAULT '',
    `rating` INTEGER NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Anime` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(160) NOT NULL,
    `coverUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `description` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `episodes` INTEGER NULL,
    `rating` INTEGER NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Resume` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `content` LONGTEXT NOT NULL,
    `pdfUrl` VARCHAR(300) NOT NULL DEFAULT '',
    `pdfName` VARCHAR(200) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
