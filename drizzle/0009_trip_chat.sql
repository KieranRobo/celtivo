ALTER TABLE "trip_items" ADD COLUMN "source_chat_id" uuid;--> statement-breakpoint
ALTER TABLE "trip_items" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_added_by_travellers_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."travellers"("id") ON DELETE set null ON UPDATE no action;