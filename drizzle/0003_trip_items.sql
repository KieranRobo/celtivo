-- Written by hand. Storage for any kind of trip item replaces the flight-only tables, and the
-- flights in them are dropped on purpose, not converted. Trips and forwarded emails stay, so an
-- old email can be read again (pnpm inbound:reread) to put its bookings back.
-- To undo this, see scripts/rollback/0003_trip_items.sql.
DROP TABLE "flight_segments";--> statement-breakpoint
DROP TABLE "booking_travellers";--> statement-breakpoint
DROP TABLE "bookings";--> statement-breakpoint
ALTER TABLE "inbound_emails" ADD COLUMN "missing_parts" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE TABLE "ai_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"email_id" uuid,
	"purpose" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_usd" numeric(14, 9),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE "flight_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"airline" text,
	"flight_number" text,
	"departure_airport" text,
	"departure_local" text,
	"departure_time_zone" text,
	"departure_at" timestamp with time zone,
	"arrival_airport" text,
	"arrival_local" text,
	"arrival_time_zone" text,
	"arrival_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE "trip_item_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name_as_written" text NOT NULL
);--> statement-breakpoint
CREATE TABLE "trip_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"category" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"location" text,
	"starts_local" text,
	"ends_local" text,
	"time_zone" text,
	"end_time_zone" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"details" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"provider" text,
	"status" text DEFAULT 'pending_review' NOT NULL,
	"issues" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reference" text,
	"private_details" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"price_minor" bigint,
	"price_currency" text,
	"source_email_id" uuid,
	"extraction_path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_email_id_inbound_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."inbound_emails"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flight_segments" ADD CONSTRAINT "flight_segments_item_id_trip_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."trip_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_item_people" ADD CONSTRAINT "trip_item_people_item_id_trip_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."trip_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_source_email_id_inbound_emails_id_fk" FOREIGN KEY ("source_email_id") REFERENCES "public"."inbound_emails"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_calls_trip_id_created_at_index" ON "ai_calls" USING btree ("trip_id","created_at");--> statement-breakpoint
CREATE INDEX "flight_segments_item_id_index" ON "flight_segments" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "trip_item_people_item_id_index" ON "trip_item_people" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "trip_items_trip_id_index" ON "trip_items" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "trip_items_source_email_id_index" ON "trip_items" USING btree ("source_email_id");
