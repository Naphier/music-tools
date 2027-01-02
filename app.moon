lapis = require "lapis"

import assert_error from require "lapis.application"
import trim from require "lapis.util"
db = require "lapis.db"
import set_csrf from require "helpers.csrf"

import get, post, multi from require "helpers.app"

date = require "date"
config = require("lapis.config").get!

class extends lapis.Application
  @include "applications.admin"

  layout: require "views.layout"

  cookie_attributes: =>
    expires = date(true)\adddays(365)\fmt "${http}"
    attr = "Expires=#{expires}; Path=/; HttpOnly; SameSite=Lax"
    attr ..= "; Secure" if config._name == "production"
    attr

  @before_filter =>
    -- HTML contains a session-bound CSRF token; never reuse it for another
    -- cookie session through a browser or intermediary cache.
    @res.headers["Cache-Control"] = "no-store"
    if config.public_host and @req.headers.host != config.public_host
      @write { status: 400, layout: false }, "Invalid host"
      return

    return if @req.parsed_url.path == "/_health/ready"

    import Users from require "models"
    set_csrf @

    @current_user = Users\read_session @

    if @current_user
      @current_user\update_last_active!

  [song: "/song/:song_id/:slug"]: =>
  [play_along: "/play-along"]: =>

  "/guitar-tab": =>
    unless config.features and config.features.guitarTab
      @write { status: 404, layout: false }, "Not found"

  "/(*)": =>

  "/auth/google/start.json": post =>
    google = require "helpers.google_login"
    settings = config.google_login
    assert_error settings, "Google sign-in is unavailable."
    link = @params.link == "true"
    if link
      assert_error @current_user and tostring(@current_user.id) == @params.account_id, "Your account changed. Reload the page and try again."
    else
      assert_error not @current_user, "You are already logged in."

    attempt = {
      state: google.random_token!
      verifier: google.random_token!
      expires: os.time! + 300
      user_id: if link then @current_user.id
      return_to: if link then "/account" else google.safe_return @params.return_to
    }
    @session.google_login = attempt
    json: { authorizationUrl: google.authorization_url settings, attempt }

  "/auth/drive/start.json": post =>
    require("helpers.google_drive").start @, config.google_drive

  "/auth/drive/token.json": post =>
    require("helpers.google_drive").access @, config.google_drive

  "/auth/google/callback": get =>
    @res.headers["Referrer-Policy"] = "no-referrer"
    if type(@params.state) == "string" and @params.state\match "^drive%-"
      return require("helpers.google_drive").callback @, config.google_drive
    google = require "helpers.google_login"
    settings = config.google_login
    attempt = google.take_attempt @session, @params.state, @current_user, os.time!
    origin = if settings then "https://#{config.public_host}" else ""
    fallback = if @current_user then "/account" else "/login"
    failure = (reason) ->
      params = { google: reason }
      params.return_to = attempt.return_to if attempt and not @current_user
      { redirect_to: "#{origin}#{fallback}?#{ngx.encode_args params}" }

    return failure "restart" unless settings and attempt
    return failure "cancelled" if @params.error
    ok, profile = pcall google.profile, settings, @params.code, attempt.verifier
    return failure "unavailable" unless ok and profile

    import Users from require "models"
    user, reason = Users\google_account profile, @current_user, google.random_token
    return failure reason unless user
    @session.csrf_token = google.random_token!
    user\write_session @
    redirect_to: "#{origin}#{attempt.return_to}"

  "/logout.json": post =>
    @session.google_login = false
    @session.google_drive = false
    @flow("login")\do_logout!
    json: { success: true }

  "/csrf-token.json": get =>
    json: { csrfToken: @csrf_token }

  "/login.json": post =>
    @flow("login")\do_login!
    json: @flow("formatter")\session!

  "/register.json": post =>
    @flow("login")\do_register!
    json: @flow("formatter")\session!

  "/display-name.json": post =>
    user = assert_error @current_user, "You must be logged in"
    assert_error @params.account_id == tostring(user.id), "Your account changed. Reload the page and try again."
    assert_error type(@params.display_name) == "string", "Enter a display name"
    name = trim @params.display_name
    assert_error not name\find("%c"), "Display names cannot contain control characters"
    assert_error #name <= 255, "Display name is too long"
    assert_error user\update({ display_name: (if name == "" then db.NULL else name) }), "Could not save display name"
    user\refresh!
    json: @flow("formatter")\session!

  "/_health/ready": get =>
    ok = require("helpers.readiness").check!
    status: (if ok then 200 else 503), headers: { ["Cache-Control"]: "no-store" }, json: { ready: ok }

  "/hits.json": post =>
    @flow("hits")\register_hits!
    json: { success: true }

  "/feedback.json": multi {
    get: =>
      headers: { ["Cache-Control"]: "no-store" }, json: require("helpers.feedback").list @
    post: =>
      json: require("helpers.feedback").create @
  }

  "/feedback/:issue/vote.json": post =>
    json: require("helpers.feedback").vote @

  "/trainer-preferences.json": post =>
    @flow("trainer_preferences")\save!
    json: { success: true }

  "/stats.json": get =>
    assert_error @current_user, "must be logged in"
    import HourlyHits from require "models"
    tool = @params.tool or "staff"
    assert_error HourlyHits.tools[tool], "Unknown training tool"
    opts = { offset: @params.offset, :tool }
    hits = @flow "hits"
    stats = hits\get_stats opts
    stats = nil unless next stats
    summary = hits\get_summary opts
    overview = hits\get_overview @params.offset
    json: { success: true, :stats, :summary, :overview }

  "/presets.json": get =>
    assert_error @current_user, "must be logged in"
    @flow("presets")\list_presets!

  "/new-preset.json": post =>
    @flow("presets")\create_preset!

  "/songs.json": multi {
    get: =>
      switch @params.filter
        when "played"
          @flow("songs")\list_played_songs!
        else
          @flow("songs")\list_songs!

    post: =>
      assert_error @current_user, "must be logged in"
      @flow("songs")\create_song!
  }
  
  "/songs/:song_id.lml": =>
    song = @flow("songs")\find_song!
    song.song, layout: false

  "/songs/:song_id.json": multi {
    get: =>
      @flow("songs")\get_song!

    delete: =>
      assert_error @current_user, "must be logged in"
      @flow("songs")\delete_song!

    post: =>
      assert_error @current_user, "must be logged in"
      @flow("songs")\update_song!
  }

  "/songs/:song_id/stats.json": multi {
    post: =>
      assert_error @current_user, "must be logged in"
      @flow("songs")\update_song_user_time!
  }



