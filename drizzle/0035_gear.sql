CREATE TABLE `item_levels` (
	`id` integer PRIMARY KEY NOT NULL,
	`level` integer,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `characters` ADD `gear` text;--> statement-breakpoint
ALTER TABLE `characters` ADD `gear_at` integer;