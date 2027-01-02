CREATE TABLE "trip_code_attempts" (
	"trip_id" uuid NOT NULL,
	"bucket" text NOT NULL,
	"attempts" integer NOT NULL,
	"resets_at" timestamp with time zone NOT NULL,
	CONSTRAINT "trip_code_attempts_trip_id_bucket_pk" PRIMARY KEY("trip_id","bucket")
);
--> statement-breakpoint
CREATE TABLE "trip_guest_access" (
	"trip_id" uuid PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"code" text NOT NULL,
	CONSTRAINT "trip_guest_access_level" CHECK ("trip_guest_access"."level" in ('plan', 'view', 'edit'))
);
--> statement-breakpoint
ALTER TABLE "trip_members" ADD COLUMN "guest_token_hash" text;--> statement-breakpoint
ALTER TABLE "trip_code_attempts" ADD CONSTRAINT "trip_code_attempts_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_guest_access" ADD CONSTRAINT "trip_guest_access_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_trip_members_guest_token" ON "trip_members" USING btree ("guest_token_hash");