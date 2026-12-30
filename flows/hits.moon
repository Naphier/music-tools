
db = require "lapis.db"

import assert_error from require "lapis.application"
import assert_valid from require "lapis.validate"

import HourlyHits from require "models"

import Flow from require "lapis.flow"

class HitsFlow extends Flow
  register_hits: =>
    assert_error @current_user, "not logged in"

    assert_valid @params, {
      {"hits", is_integer: true, optional: true}
      {"misses", is_integer: true, optional: true}
      {"activity", is_integer: true, optional: true}
    }

    tool = @params.tool or "staff"
    assert_error HourlyHits.tools[tool], "Unknown training tool"
    if @params.tool
      assert_error @params.account_id == tostring(@current_user.id), "Your account changed. Reload the page and try again."

    hits = tonumber @params.hits or 0
    misses = tonumber @params.misses or 0

    activity = tonumber @params.activity or 0
    assert_error activity == 0 or tool == "ear" or tool == "play-along", "This tool does not track playback"
    for count in *{hits, misses, activity}
      assert_error count >= 0 and count <= 10000, "Invalid training result count"

    if hits + misses + activity > 0
      HourlyHits\record @current_user.id, tool, hits, misses, activity

    true

  get_stats: (opts={}) =>
    assert_error @current_user
    assert_valid opts, {
      {"offset", is_integer: true, optional: true}
    }

    {:range, :offset} = opts
    tool = opts.tool or "staff"
    range or= "30 days"

    offset = "#{offset or "0"} minutes"

    -- converts dates into local time
    HourlyHits\select "
      where hour >= now() at time zone 'utc' - ?::interval
      and user_id = ? and tool = ?
      group by (hour - ?::interval)::date
    ", range, @current_user.id, tool, offset, {
      fields: db.interpolate_query "
        (hour - ?::interval)::date as date,
        sum(count) filter (where type = ?) as hits,
        sum(count) filter (where type = ?) as misses,
        sum(count) filter (where type = ?) as activity
      ", offset, HourlyHits.types.hit, HourlyHits.types.miss, HourlyHits.types.activity
    }


  -- Full-history daily totals in the same local timezone as the chart.
  get_summary: (opts={}) =>
    assert_error @current_user
    assert_valid opts, {
      {"offset", is_integer: true, optional: true}
    }
    offset = "#{opts.offset or "0"} minutes"
    rows = db.query "
      select coalesce(max(hits), 0) as best_daily_hits,
        coalesce(avg(hits), 0) as average_daily_hits
      from (
        select coalesce(sum(count) filter (where type = ?), 0) as hits
        from hourly_hits
        where user_id = ? and tool = ?
        group by (hour - ?::interval)::date
      ) daily
    ", HourlyHits.types.hit, @current_user.id, opts.tool or "staff", offset
    rows[1]


  get_overview: (offset=0) =>
    assert_error @current_user
    offset = "#{offset} minutes"
    db.query "
      select tool,
        coalesce(sum(count) filter (where type = ?), 0) as hits,
        coalesce(sum(count) filter (where type = ?), 0) as misses,
        coalesce(sum(count) filter (where type = ?), 0) as activity
      from hourly_hits
      where user_id = ? and hour >=
        date_trunc('day', (now() at time zone 'utc') - ?::interval) + ?::interval - interval '14 days'
      group by tool
    ", HourlyHits.types.hit, HourlyHits.types.miss, HourlyHits.types.activity, @current_user.id, offset, offset
