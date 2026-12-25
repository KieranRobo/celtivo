CREATE TABLE "trip_booking_names" (
	"trip_id" uuid NOT NULL,
	"name_key" text NOT NULL,
	"traveller_id" uuid,
	CONSTRAINT "trip_booking_names_trip_id_name_key_pk" PRIMARY KEY("trip_id","name_key")
);
--> statement-breakpoint
CREATE TABLE "trip_item_who" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"choice" jsonb,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_booking_names" ADD CONSTRAINT "trip_booking_names_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_booking_names" ADD CONSTRAINT "trip_booking_names_traveller_id_travellers_id_fk" FOREIGN KEY ("traveller_id") REFERENCES "public"."travellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_item_who" ADD CONSTRAINT "trip_item_who_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_item_who_trip_id_index" ON "trip_item_who" USING btree ("trip_id");