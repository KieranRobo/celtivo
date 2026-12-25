CREATE TABLE "trip_item_dismissals" (
	"trip_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"other_id" uuid NOT NULL,
	"basis" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_item_dismissals_trip_id_item_id_other_id_pk" PRIMARY KEY("trip_id","item_id","other_id")
);
--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN "end_location" text;--> statement-breakpoint
ALTER TABLE "trip_item_dismissals" ADD CONSTRAINT "trip_item_dismissals_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;