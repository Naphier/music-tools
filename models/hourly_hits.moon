db = require "lapis.db"
import Model, enum from require "lapis.db.model"

import insert_on_conflict_update from require "helpers.models"

-- Generated schema dump: (do not edit)
--
-- CREATE TABLE hourly_hits (
--   user_id integer NOT NULL,
--   hour timestamp without time zone DEFAULT date_trunc('hour'::text, timezone('utc'::text, now())) NOT NULL,
--   type smallint NOT NULL,
--   count integer DEFAULT 0 NOT NULL
-- );
-- ALTER TABLE ONLY hourly_hits
--   ADD CONSTRAINT hourly_hits_pkey PRIMARY KEY (user_id, hour, type);
--
class HourlyHits extends Model
  @types: enum {
    hit: 1
    miss: 2
    activity: 3
  }

  @relations: {
    {"user", belongs_to: "Users"}
  }

  @tools: {staff: true, ear: true, ["flash-cards"]: true, ["play-along"]: true}

  @record: (user_id, tool, hits, misses, activity) =>
    db.query [[
      insert into hourly_hits (user_id, tool, type, count)
      select ?, ?, result.type, result.count
      from (values (?::smallint, ?::integer), (?::smallint, ?::integer), (?::smallint, ?::integer)) result(type, count)
      where result.count > 0
      on conflict (user_id, tool, hour, type)
      do update set count = hourly_hits.count + excluded.count
    ]], user_id, tool, @types.hit, hits, @types.miss, misses, @types.activity, activity

  @increment: (user_id, t, count=1, tool="staff") =>
    t = @types\for_db t

    insert_on_conflict_update @, {
      user_id: assert user_id, "missing user id"
      type: t
      :tool
      hour: db.raw "default"
    }, {
      :count
    }, {
      count: db.raw "#{db.escape_identifier @table_name!}.count + excluded.count"
    }

