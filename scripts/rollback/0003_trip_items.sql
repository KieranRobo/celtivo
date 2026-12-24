-- Undoes drizzle/0003_trip_items.sql, for going back to the version before it, which can't run on
-- the new tables. Stop the app, take a backup, run this, then start the old version:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/rollback/0003_trip_items.sql
--
-- Trips and forwarded emails stay. Every trip item and the AI cost log are deleted, and the old
-- flight tables come back empty.

BEGIN;

DROP TABLE "ai_calls";
DROP TABLE "flight_segments";
DROP TABLE "trip_item_people";
DROP TABLE "trip_items";
ALTER TABLE "inbound_emails" DROP COLUMN "missing_parts";

-- The same as in drizzle/0002_bookings_and_flights.sql.
CREATE TABLE "booking_travellers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name_as_written" text NOT NULL
);
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending_review' NOT NULL,
	"provider" text,
	"reference" text,
	"source_email_id" uuid,
	"extraction_path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_tripId_kind_reference_unique" UNIQUE("trip_id","kind","reference")
);
CREATE TABLE "flight_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"airline" text,
	"flight_number" text NOT NULL,
	"departure_airport" text NOT NULL,
	"departure_local" timestamp NOT NULL,
	"departure_time_zone" text,
	"departure_at" timestamp with time zone NOT NULL,
	"arrival_airport" text NOT NULL,
	"arrival_local" timestamp NOT NULL,
	"arrival_time_zone" text,
	"arrival_at" timestamp with time zone NOT NULL
);
ALTER TABLE "booking_travellers" ADD CONSTRAINT "booking_travellers_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_source_email_id_inbound_emails_id_fk" FOREIGN KEY ("source_email_id") REFERENCES "public"."inbound_emails"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "flight_segments" ADD CONSTRAINT "flight_segments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "booking_travellers_booking_id_index" ON "booking_travellers" USING btree ("booking_id");
CREATE INDEX "bookings_trip_id_index" ON "bookings" USING btree ("trip_id");
CREATE INDEX "flight_segments_booking_id_index" ON "flight_segments" USING btree ("booking_id");

-- Forget the migration, so deploying the new version again re-applies it. The number is its
-- "when" in drizzle/meta/_journal.json.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1798069269178;

COMMIT;
