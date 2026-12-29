import to_json from require "lapis.util"
google = require "helpers.google_login"

describe "Google Login", ->
  it "uses a verified Google profile and sends credentials only to the token endpoint", ->
    config = {
      client_id: "example.apps.googleusercontent.com"
      client_secret: "test-secret"
      redirect_uri: "https://dev.example.test/auth/google/callback"
    }
    profile = {sub: "google-subject", email: "member@example.test", email_verified: true, name: "Piano Student"}
    encode = (fields) ->
      assert.same "authorization_code", fields.grant_type
      assert.same "test-code", fields.code
      assert.same "test-verifier", fields.code_verifier
      assert.same config.client_secret, fields.client_secret
      assert.same config.redirect_uri, fields.redirect_uri
      "encoded request"
    send = (url, options) ->
      assert.is_true options.ssl_verify
      switch url
        when "https://oauth2.googleapis.com/token"
          assert.same "POST", options.method
          assert.same "encoded request", options.body
          {status: 200, body: to_json {access_token: "test-token"}}
        when "https://openidconnect.googleapis.com/v1/userinfo"
          assert.same "GET", options.method
          assert.same "Bearer test-token", options.headers.Authorization
          assert.is_nil options.body
          {status: 200, body: to_json profile}
        else
          error "Unexpected Google endpoint"
    assert.same profile, google.profile config, "test-code", "test-verifier", send, encode
    profile.email_verified = false
    assert.is_nil google.profile config, "test-code", "test-verifier", send, encode

  it "rejects unsafe return targets and keeps the original relative destination", ->
    for path in *{"//evil.example", "/%2fexample.test", "/%5cevil.example", "/%0afoo", "https://example.test"}
      assert.same "/", google.safe_return path
    assert.same "/chord-sheet?mode=edit#top", google.safe_return "/chord-sheet?mode=edit#top"

  it "consumes the state and rejects stale, mismatched or switched-account callbacks", ->
    attempt = { state: "state", expires: 300, user_id: 7 }
    session = {google_login: attempt}
    assert.is_nil google.take_attempt session, "wrong", {id: 7}, 299
    assert.is_false session.google_login
    session.google_login = attempt
    assert.is_nil google.take_attempt session, "state", {id: 8}, 299
    session.google_login = attempt
    assert.is_nil google.take_attempt session, "state", {id: 7}, 301
    session.google_login = attempt
    assert.same attempt, google.take_attempt session, "state", {id: 7}, 299
    assert.is_false session.google_login

  describe "accounts", ->
    import Users from require "spec.models"

    it "uses the latest Google profile name when no custom display name is set", ->
      profile = {sub: "google-first", email: "first@example.test", name: "Google Name"}
      random = -> "random-test-token-for-google-login"
      user = assert Users\google_account profile, nil, random
      assert.is_true user.google_created
      assert.is_nil user.display_name
      assert.same "Google Name", user\name_for_display!
      user\update display_name: "My Stage Name"
      profile.email = "new@example.test"
      profile.name = "Provider Renamed"
      returned = assert Users\google_account profile, nil, random
      assert.same user.id, returned.id
      assert.same "My Stage Name", returned\name_for_display!
      returned\update display_name: require("lapis.db").NULL
      returned\refresh!
      assert.same "Provider Renamed", returned\name_for_display!
      profile.name = "   "
      returned = assert Users\google_account profile
      assert.same "Provider Renamed", returned\name_for_display!
      assert.is_nil Users\login user.username, "guessed-password"

    it "requires an authenticated, matching account to link an existing email", ->
      user = assert Users\create {username: "member", password: "existing-password", email: "Member@example.test"}
      other = assert Users\create {username: "other", password: "existing-password", email: "other@example.test"}
      profile = {sub: "google-existing", email: "member@example.test", name: "Google Profile"}
      guest_result, guest_error = Users\google_account profile
      assert.is_nil guest_result
      assert.same "existing_account", guest_error
      wrong_result, wrong_error = Users\google_account profile, other
      assert.is_nil wrong_result
      assert.same "link_conflict", wrong_error
      linked = assert Users\google_account profile, user
      assert.same user.id, linked.id
      signed_in = assert Users\google_account profile
      assert.same user.id, signed_in.id
      assert.is_false signed_in.google_created
      assert.same "member", signed_in\name_for_display!
      assert.same user.id, (assert Users\login "member", "existing-password").id

    it "uses a neutral name when a Google signup has no profile name", ->
      profile = {sub: "google-nameless", email: "nameless@example.test"}
      user = assert Users\google_account profile, nil, (-> "random-test-token-for-google-login")
      assert.same "Google user", user\name_for_display!

    it "recognizes a password account with a legacy generated-looking username", ->
      user = assert Users\create {
        username: "google-abcdefghijklmnop", password: "existing-password", email: "legacy@example.test",
        google_sub: "linked-legacy", google_created: true
      }
      signed_in = assert Users\login user.username, "existing-password"
      assert.is_false signed_in.google_created
      assert.same user.username, signed_in\name_for_display!
