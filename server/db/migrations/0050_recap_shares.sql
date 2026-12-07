CREATE TABLE "recap_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"year" integer NOT NULL,
	"token" text NOT NULL,
	"display_name" text,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recap_shares" ADD CONSTRAINT "recap_shares_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_recap_shares_user_year" ON "recap_shares" USING btree ("user_id","year");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_recap_shares_token" ON "recap_shares" USING btree ("token");