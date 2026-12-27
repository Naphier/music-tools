import enabled from require "helpers.google_features"

describe "Google release flags", ->
  values = nil

  before_each ->
    values = {}
    stub os, "getenv", (name) -> values[name]

  after_each ->
    os.getenv\revert!

  it "defaults both flags on in dev and off in prd", ->
    for name in *{"SR_GOOGLE_LOGIN_ENABLED", "SR_GOOGLE_DRIVE_ENABLED"}
      values[name] = ""
      assert.is_true enabled name, "dev"
      assert.is_false enabled name, "prd"
      assert.is_false enabled name, nil

  it "allows independent overrides and keeps invalid values off", ->
    values.SR_GOOGLE_LOGIN_ENABLED = "1"
    assert.is_true enabled "SR_GOOGLE_LOGIN_ENABLED", "prd"
    assert.is_false enabled "SR_GOOGLE_DRIVE_ENABLED", "prd"
    values.SR_GOOGLE_LOGIN_ENABLED = "0"
    assert.is_false enabled "SR_GOOGLE_LOGIN_ENABLED", "dev"
    assert.is_true enabled "SR_GOOGLE_DRIVE_ENABLED", "dev"
    values.SR_GOOGLE_DRIVE_ENABLED = "unexpected"
    assert.is_false enabled "SR_GOOGLE_DRIVE_ENABLED", "dev"
