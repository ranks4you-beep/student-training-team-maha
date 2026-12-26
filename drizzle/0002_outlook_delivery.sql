CREATE TABLE `certificate_outlook_jobs` (
	`package_id` text NOT NULL,
	`row_id` text NOT NULL,
	`version` integer NOT NULL,
	`token_hash` text NOT NULL,
	`sender` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	PRIMARY KEY(`package_id`, `row_id`),
	FOREIGN KEY (`row_id`) REFERENCES `certificate_rows`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `certificate_outlook_row` ON `certificate_outlook_jobs` (`row_id`,`version`);