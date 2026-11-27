CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`company_id` int NOT NULL,
	`amount_pen` decimal(12,2) NOT NULL,
	`method` varchar(20) NOT NULL,
	`reference` varchar(120),
	`paid_at` date NOT NULL,
	`period_months` int NOT NULL,
	`note` varchar(500),
	`created_by` int NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(80) NOT NULL,
	`description` varchar(500),
	`price_monthly_pen` decimal(12,2) NOT NULL DEFAULT 0,
	`max_users` int,
	`max_products` int,
	`is_active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `plans_id` PRIMARY KEY(`id`),
	CONSTRAINT `plans_name_uq` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `companies` ADD `suspended_reason` varchar(30);--> statement-breakpoint
ALTER TABLE `companies` ADD `plan_id` int;--> statement-breakpoint
ALTER TABLE `companies` ADD `is_trial` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `companies` ADD `valid_until` date;--> statement-breakpoint
ALTER TABLE `companies` ADD `grace_days` int DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_company_id_companies_id_fk` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_created_by_super_admins_id_fk` FOREIGN KEY (`created_by`) REFERENCES `super_admins`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `payments_company_paid_idx` ON `payments` (`company_id`,`paid_at`);--> statement-breakpoint
ALTER TABLE `companies` ADD CONSTRAINT `companies_plan_id_plans_id_fk` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE restrict ON UPDATE no action;