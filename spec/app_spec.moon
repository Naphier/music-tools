import use_test_server from require "lapis.spec"
import request from require "lapis.spec.server"
import truncate_tables from require "lapis.spec.db"

import request_as from require "spec.helpers"

factory = require "spec.factory"

import types from require "tableshape"

describe "app", ->
  use_test_server!

  import Users, Presets, HourlyHits from require "spec.models"

  it "gets main page", ->
    status = request "/"
    assert.same 200, status

  it "advertises the guitar tab feature in the test layout", ->
    status, body = request "/guitar-tab"
    assert.same 200, status
    assert.truthy body\match '"guitarTab"%s*:%s*true'

  it "reports database-backed readiness", ->
    status, res = request "/_health/ready", expect: "json"
    assert.same 200, status
    assert.same { ready: true }, res

  it "gets presets", ->
    status, res = request "/presets.json", {
      expect: "json"
    }

    assert.same 200, status
    assert.same {
      errors: {"must be logged in"}
    }, res

    user = factory.Users!
    status, res = request_as user, "/presets.json", {
      expect: "json"
    }

    assert.same 200, status
    assert.same {
      success: true
      presets: {}
    }, res

  describe "songs", ->
    import Songs from require "spec.models"

    it "gets songs with no results", ->
      status, res = request "/songs.json", expect: "json"
      assert.same 200, status
      assert.same { success: true },res

    it "gets song with result", ->
      song = factory.Songs{
        publish_status: "public"
      }
      status, res = request "/songs.json", expect: "json"
      assert.same 200, status

      assert.same 1, #res.songs

    it "gets song", ->
      song = factory.Songs!
      status, res = request "/songs/#{song.id}.json", expect: "json"
      assert.same 200, status
      assert.true res.success

    it "creates a song", ->
      user = factory.Users!

      status, res = request_as user, "/songs.json", {
        expect: "json"
        post: {
          "song[title]": "hello world"
          "song[song]": "g5 g5 g5"
          "song[publish_status]": "public"
        }
      }

      assert.same 200, status

      s = types.shape {
        success: true
        song: types.partial {
          id: types.number
          title: "hello world"
          publish_status: "public"
          user_id: user.id
        }
      }

      assert s res

    it "updates a song", ->
      user = factory.Users!
      song = factory.Songs user_id: user.id

      status, res = request_as user, "/songs/#{song.id}.json", {
        expect: "json"
        post: {
          "song[title]": "the new title"
          "song[song]": "g5 a5"
          "song[publish_status]": "public"
        }
      }

      assert.same 200, status
      assert.same {success: true}, res

      song\refresh!
      assert.same "the new title", song.title
      assert.same "g5 a5", song.song

    it "increments song user time", ->
      user = factory.Users!
      song = factory.Songs user_id: user.id

      status, res = request_as user, "/songs/#{song.id}/stats.json", {
        expect: "json"
        post: { }
      }

      assert.same 200, status

      assert.same {
        time_spent: 30
        success: true
      }, res

      status, res = request_as user, "/songs/#{song.id}/stats.json", {
        expect: "json"
        post: { }
      }

      assert.same {
        errors: {
          "time just updated"
        }
      }, res


  describe "all-time hit statistics", ->
    it "aggregates full history by local active day and isolates users", ->
      db = require "lapis.db"
      user = factory.Users!
      other = factory.Users!
      for row in *{
        {user.id, "2000-01-01 23:00:00", "hit", 10}
        {user.id, "2000-01-02 01:00:00", "hit", 20}
        {user.id, "2000-01-03 12:00:00", "miss", 5}
        {other.id, "2000-01-01 23:00:00", "hit", 999}
      }
        db.insert "hourly_hits", {
          user_id: row[1], hour: row[2], type: HourlyHits.types\for_db(row[3]), count: row[4]
        }
      status, res = request_as user, "/stats.json?offset=120", expect: "json"
      assert.same 200, status
      assert.same 30, tonumber res.summary.best_daily_hits
      assert.same 15, tonumber res.summary.average_daily_hits

    it "returns zero summaries for accounts without activity", ->
      user = factory.Users!
      status, res = request_as user, "/stats.json", expect: "json"
      assert.same 200, status
      assert.same 0, tonumber res.summary.best_daily_hits
      assert.same 0, tonumber res.summary.average_daily_hits

  describe "training statistics by tool", ->
    it "keeps legacy Staff results and reads each tool separately across requests", ->
      user = factory.Users!
      other = factory.Users!
      _, old = request_as user, "/hits.json", expect: "json", post: {hits: 7}
      assert.true old.success
      for entry in *{
        { user, "ear", 2, 1, 3 }
        { user, "ear", 1, 1, 1 }
        { user, "flash-cards", 5, 1, 0 }
        { user, "play-along", 12, 4, 2 }
        { other, "ear", 990, 0, 0 }
      }
        person, tool, hits, misses, activity = unpack entry
        _, response = request_as person, "/hits.json", expect: "json", post: {
          account_id: tostring(person.id), :tool, :hits, :misses, :activity
        }
        assert.true response.success

      _, res = request_as user, "/stats.json?tool=ear", expect: "json"
      assert.true res.success
      overview = {row.tool, row for row in *res.overview}
      assert.same 7, tonumber overview.staff.hits
      assert.same 3, tonumber overview.ear.hits
      assert.same 2, tonumber overview.ear.misses
      assert.same 4, tonumber overview.ear.activity
      assert.same 5, tonumber overview["flash-cards"].hits
      assert.same 12, tonumber overview["play-along"].hits
      assert.same 2, tonumber overview["play-along"].activity
      assert.same 3, tonumber res.stats[1].hits
      assert.same 3, tonumber res.summary.best_daily_hits

    it "rejects invalid tools and writes from stale account pages", ->
      user = factory.Users!
      for data in *{
        { tool: "unknown", account_id: tostring(user.id), hits: 3 }
        { tool: "ear", account_id: tostring(user.id + 1), hits: 3 }
        { tool: "ear", account_id: tostring(user.id), hits: 3, misses: -1 }
      }
        _, res = request_as user, "/hits.json", expect: "json", post: data
        assert.truthy res.errors
      _, stats = request_as user, "/stats.json?tool=ear", expect: "json"
      assert.same 0, tonumber stats.summary.best_daily_hits

  describe "trainer preferences", ->
    it "requires an account", ->
      status, res = request "/trainer-preferences.json", {
        expect: "json", post: { preferences: "{}" }
      }
      assert.same 200, status
      assert.truthy res.errors

    it "saves preferences only for the authenticated account", ->
      import to_json from require "lapis.util"
      user = factory.Users!
      other = factory.Users!
      preferences = {
        version: 1, staff: "bass", generator: "random", key: "Gb"
        generatorSettings: { hands: 1 }
        mode: "scroll", speed: 30, keyboardOpen: false, settingsOpen: true
      }
      status, res = request_as user, "/trainer-preferences.json", {
        expect: "json", post: { preferences: to_json preferences, user_id: other.id }
      }
      assert.same 200, status
      assert.true res.success
      user\refresh!
      other\refresh!
      assert.same preferences, user.trainer_preferences
      assert.same {}, other.trainer_preferences
      preferences.speed = 29
      _, invalid = request_as user, "/trainer-preferences.json", {
        expect: "json", post: { preferences: to_json preferences }
      }
      assert.same {"invalid speed"}, invalid.errors
      user\refresh!
      assert.same 30, user.trainer_preferences.speed

    it "rejects invalid preference documents", ->
      user = factory.Users!
      for payload in *{"bad json", "null", "{}", string.rep("x", 16385)}
        status, res = request_as user, "/trainer-preferences.json", {
          expect: "json", post: { preferences: payload }
        }
        assert.same 200, status
        assert.truthy res.errors

    it "rejects preference writes with invalid CSRF tokens", ->
      user = factory.Users!
      status, res = request_as user, "/trainer-preferences.json", {
        expect: "json", post: { preferences: "{}", csrf_token: "invalid" }
      }
      assert.same 200, status
      assert.same {"invalid csrf"}, res.errors
      user\refresh!
      assert.same {}, user.trainer_preferences


  describe "feedback routes", ->
    it "rejects issue creation with invalid CSRF before any remote write", ->
      status, res = request_as factory.Users!, "/feedback.json", {
        expect: "json", post: { csrf_token: "invalid" }
      }
      assert.same {"invalid csrf"}, res.errors

    it "rejects votes with invalid CSRF before any remote write", ->
      status, res = request_as factory.Users!, "/feedback/1/vote.json", {
        expect: "json", post: { csrf_token: "invalid" }
      }
      assert.same {"invalid csrf"}, res.errors
