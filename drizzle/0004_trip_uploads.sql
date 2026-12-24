CREATE TABLE "trip_uploads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"secret_hash" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'reading' NOT NULL,
	"reading_until" timestamp with time zone NOT NULL,
	"calls_reserved" integer NOT NULL,
	"failure" text,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_calls" ADD COLUMN "upload_id" uuid;--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN "source_upload_id" uuid;--> statement-breakpoint
ALTER TABLE "trip_uploads" ADD CONSTRAINT "trip_uploads_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_uploads_trip_id_created_at_index" ON "trip_uploads" USING btree ("trip_id","created_at");--> statement-breakpoint
CREATE INDEX "trip_uploads_open_index" ON "trip_uploads" USING btree ("created_at") WHERE "trip_uploads"."status" in ('reading', 'ready');--> statement-breakpoint
ALTER TABLE "ai_calls" ADD CONSTRAINT "ai_calls_upload_id_trip_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."trip_uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_source_upload_id_trip_uploads_id_fk" FOREIGN KEY ("source_upload_id") REFERENCES "public"."trip_uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_calls_upload_id_index" ON "ai_calls" USING btree ("upload_id");