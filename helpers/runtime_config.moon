-- Generic production configuration; host-specific deployment stays outside the app.
required = (name) ->
  value = os.getenv name
  assert value and value != "", "Missing runtime setting: #{name}"
  value

secret = (name, minimum=1) ->
  path = os.getenv "#{name}_FILE"
  value = os.getenv name
  assert not (path and value), "Use #{name} or #{name}_FILE, not both"
  if path
    file = assert io.open(path, "rb"), "Cannot read runtime secret: #{name}_FILE"
    value = file\read(4097) or ""
    file\close!
    assert #value <= 4096, "Invalid runtime secret: #{name}"
    value = value\gsub "[\r\n]+$", ""
  assert value and #value >= minimum and #value <= 4096 and not value\find("%z"), "Invalid runtime secret: #{name}"
  value

valid_host = (host) ->
  return false unless host and #host <= 253 and host\find("%.")
  return false if host\find("%.%.") or host\match("^%.") or host\match("%.$")
  for label in host\gmatch "[^%.]+"
    return false if #label > 63 or label\match("^%-") or label\match("%-$")
  true

production = ->
  stage = required "SR_STAGE"
  assert stage == "dev" or stage == "prd", "SR_STAGE must be dev or prd"
  url = required "SR_PUBLIC_URL"
  host = url\match "^https://([%w%.%-]+)$"
  assert valid_host(host), "SR_PUBLIC_URL must be an HTTPS origin without a path"
  session_secret = secret "SR_SESSION_SECRET", 32
  google_login = nil
  client_id = os.getenv "SR_GOOGLE_LOGIN_CLIENT_ID"
  if client_id and client_id != "" and require("helpers.google_features").enabled("SR_GOOGLE_LOGIN_ENABLED", stage)
    assert client_id\match("^[%w_%-]+%.apps%.googleusercontent%.com$"), "Invalid Google Login client ID"
    google_login = {
      client_id: client_id
      client_secret: secret "SR_GOOGLE_LOGIN_CLIENT_SECRET"
      redirect_uri: "https://#{host\lower!}/auth/google/callback"
    }
  google_drive = nil
  drive_id = os.getenv "SR_GOOGLE_DRIVE_CLIENT_ID"
  drive_secret = os.getenv "SR_GOOGLE_DRIVE_CLIENT_SECRET"
  has_drive_secret = drive_secret and drive_secret != ""
  if drive_id and drive_id != "" and (has_drive_secret or drive_id == client_id) and require("helpers.google_features").enabled("SR_GOOGLE_DRIVE_ENABLED", stage)
    assert drive_id\match("^[%w_%-]+%.apps%.googleusercontent%.com$"), "Invalid Google Drive client ID"
    secret_name = if has_drive_secret then "SR_GOOGLE_DRIVE_CLIENT_SECRET" else "SR_GOOGLE_LOGIN_CLIENT_SECRET"
    google_drive = {
      client_id: drive_id
      client_secret: secret secret_name
      storage_secret: session_secret
      redirect_uri: "https://#{host\lower!}/auth/google/callback"
    }
  {
    public_host: host\lower!
    secret: session_secret
    session_name: "sr_#{stage}_session"
    :google_login
    :google_drive
    features: { guitarTab: stage == "dev" }
    postgres: {
      host: required "SR_DB_HOST"
      database: required "SR_DB_NAME"
      user: required "SR_DB_USER"
      password: secret "SR_DB_PASSWORD"
    }
  }

{:production, :secret}
