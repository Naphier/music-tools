db = require "lapis.db"
drive = require "helpers.google_drive"

describe "persistent Google Drive grants", ->
  import Users from require "spec.models"
  settings = {client_id: "fixture.apps.googleusercontent.com"}
  scope = "https://www.googleapis.com/auth/drive.file"
  user = nil
  request = nil

  before_each ->
    user = assert Users\create {
      username: "drive-member", password: "password", email: "drive-member@example.test"
    }
    request = {
      current_user: user
      params: {account_id: tostring(user.id)}
      session: {}
    }

    stub drive, "seal", (_, _, refresh) ->
      assert.same "fixture-refresh", refresh
      "fixture-sealed"
    stub drive, "unseal", (_, _, grant) ->
      assert.same "fixture-sealed", grant
      "fixture-refresh"

  after_each ->
    drive.seal\revert!
    drive.unseal\revert!

  it "binds the callback to the current account and keeps only the refresh token", ->
    request.params.state = "drive-fixture"
    request.params.code = "fake-code"
    request.session.google_drive = {
      state: "drive-fixture", verifier: "verifier", user_id: user.id + 1, expires: os.time! + 300
    }
    exchange = stub drive, "token_request", (_, fields) ->
      assert.same "authorization_code", fields.grant_type
      assert.same "verifier", fields.code_verifier
      {refresh_token: "fixture-refresh", access_token: "fixture-access", scope: scope}

    assert.truthy drive.callback(request, settings)[1]\find '"failed"', 1, true
    assert.stub(exchange).was_not_called!
    request.session.google_drive = {
      state: "drive-fixture", verifier: "verifier", user_id: user.id, expires: os.time! + 300
    }
    result = drive.callback request, settings
    exchange\revert!
    assert.truthy result[1]\find '"connected"', 1, true
    assert.is_nil result[1]\find "fixture-refresh", 1, true
    assert.same "fixture-sealed", db.select("encrypted_grant FROM google_drive_connections WHERE user_id = ?", user.id)[1].encrypted_grant
    assert.is_false request.session.google_drive

  it "refreshes silently, retains the grant on transient errors and clears a revoked grant", ->
    db.insert "google_drive_connections", {
      user_id: user.id, client_id: settings.client_id, encrypted_grant: "fixture-sealed"
    }
    response = {access_token: "fixture-access", scope: scope}
    reason = nil
    exchange = stub drive, "token_request", (_, fields) ->
      assert.same "refresh_token", fields.grant_type
      assert.same "fixture-refresh", fields.refresh_token
      response, reason

    assert.same {connected: true, accessToken: "fixture-access"}, drive.access(request, settings).json
    response = nil
    assert.truthy drive.access(request, settings).json.errors
    assert.same 1, #db.select("user_id FROM google_drive_connections WHERE user_id = ?", user.id)
    reason = "invalid_grant"
    assert.same {connected: false}, drive.access(request, settings).json
    assert.same 0, #db.select("user_id FROM google_drive_connections WHERE user_id = ?", user.id)
    exchange\revert!
