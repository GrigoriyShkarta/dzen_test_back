-- Orders & Products MySQL Workbench Compatible Schema
-- Matches Prisma schema in prisma/schema.prisma and initial migration

CREATE DATABASE IF NOT EXISTS `dzen_inventory`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `dzen_inventory`;

CREATE TABLE IF NOT EXISTS `orders` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(255) NOT NULL,
    `description` TEXT NULL,
    `date` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    INDEX `orders_date_idx` (`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `products` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `serial_number` VARCHAR(100) NOT NULL,
    `is_new` TINYINT(1) NOT NULL DEFAULT 1,
    `photo` VARCHAR(500) NULL,
    `title` VARCHAR(255) NOT NULL,
    `type` VARCHAR(100) NOT NULL,
    `specification` VARCHAR(255) NOT NULL,
    `guarantee_start` DATETIME(3) NOT NULL,
    `guarantee_end` DATETIME(3) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `order_id` INT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    INDEX `products_order_id_idx` (`order_id`),
    INDEX `products_type_idx` (`type`),
    INDEX `products_specification_idx` (`specification`),
    CONSTRAINT `products_order_id_fkey`
      FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
      ON DELETE CASCADE
      ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `product_prices` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `product_id` INT NOT NULL,
    `value` DECIMAL(12, 2) NOT NULL,
    `symbol` VARCHAR(10) NOT NULL,
    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (`id`),
    INDEX `product_prices_product_id_idx` (`product_id`),
    UNIQUE INDEX `product_prices_product_id_symbol_key` (`product_id`, `symbol`),
    CONSTRAINT `product_prices_product_id_fkey`
      FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
      ON DELETE CASCADE
      ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
