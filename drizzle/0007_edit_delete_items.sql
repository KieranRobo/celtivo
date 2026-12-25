ALTER TABLE "trip_items" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN "read_as" jsonb;--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN "deleted_at" timestamp with time zone;