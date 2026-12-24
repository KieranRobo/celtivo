CREATE TABLE "trip_pages" (
	"trip_id" uuid PRIMARY KEY NOT NULL,
	"plan" jsonb,
	"items_hash" text,
	"item_hashes" jsonb,
	"generated_at" timestamp with time zone,
	"model" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"seen_hash" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"refresh_at" timestamp with time zone,
	"recent_runs" timestamp with time zone[] DEFAULT '{}' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"retry_at" timestamp with time zone,
	"locked_until" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "trip_pages" ADD CONSTRAINT "trip_pages_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;