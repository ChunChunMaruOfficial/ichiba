CREATE TABLE "BrandPresence" (
  "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('web','bot')),
  "lastAt" TIMESTAMPTZ(3) NOT NULL,
  days JSONB NOT NULL,
  PRIMARY KEY ("userId",channel)
);

-- ISO keys are independent of the connection timezone and sort chronologically.
CREATE FUNCTION brand_visit_days(previous jsonb, today date) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) ||
    jsonb_build_object(to_char(today,'YYYY-MM-DD'), coalesce((previous->>to_char(today,'YYYY-MM-DD'))::int,0)+1)
  FROM jsonb_each(previous)
  WHERE key >= to_char(today - 29,'YYYY-MM-DD')
$$;
