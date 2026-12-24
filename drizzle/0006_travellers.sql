CREATE TABLE "travellers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"name" text NOT NULL,
	"inbound_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "travellers_inboundToken_unique" UNIQUE("inbound_token")
);
--> statement-breakpoint
ALTER TABLE "trips" ALTER COLUMN "group_size" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "inbound_emails" ADD COLUMN "traveller_id" uuid;--> statement-breakpoint
ALTER TABLE "trip_uploads" ADD COLUMN "traveller_id" uuid;--> statement-breakpoint
ALTER TABLE "travellers" ADD CONSTRAINT "travellers_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "travellers_name_index" ON "travellers" USING btree ("trip_id",lower("name")) WHERE "travellers"."removed_at" is null;--> statement-breakpoint
ALTER TABLE "inbound_emails" ADD CONSTRAINT "inbound_emails_traveller_id_travellers_id_fk" FOREIGN KEY ("traveller_id") REFERENCES "public"."travellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_uploads" ADD CONSTRAINT "trip_uploads_traveller_id_travellers_id_fk" FOREIGN KEY ("traveller_id") REFERENCES "public"."travellers"("id") ON DELETE set null ON UPDATE no action;