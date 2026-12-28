local M = {}
local login = require('helpers.google_login')
local db = require('lapis.db')
local assert_error = require('lapis.application').assert_error
local from_json = require('lapis.util').from_json
local scope = 'https://www.googleapis.com/auth/drive.file'
local token_url = 'https://oauth2.googleapis.com/token'

local function key(settings)
  local hmac = assert(require('resty.openssl.hmac').new(settings.storage_secret, 'sha256'))
  return assert(hmac:final('napland:drive:refresh-token:v1'))
end

local function grant_owner(settings, user_id)
  return settings.client_id .. ':' .. tostring(user_id)
end

function M.seal(settings, user_id, refresh_token)
  local nonce = assert(require('resty.random').bytes(12, true))
  local cipher = assert(require('resty.openssl.cipher').new('aes-256-gcm'))
  local ciphertext = assert(cipher:encrypt(key(settings), nonce, refresh_token, false, grant_owner(settings, user_id)))
  return ngx.encode_base64(nonce .. assert(cipher:get_aead_tag(16)) .. ciphertext)
end

function M.unseal(settings, user_id, grant)
  local encoded = ngx.decode_base64(grant)
  if not encoded or #encoded <= 28 then return nil end
  local cipher = assert(require('resty.openssl.cipher').new('aes-256-gcm'))
  return cipher:decrypt(key(settings), encoded:sub(1, 12), encoded:sub(29), false,
    grant_owner(settings, user_id), encoded:sub(13, 28))
end

function M.token_request(settings, fields)
  local client = require('resty.http').new()
  client:set_timeouts(2000, 4000, 4000)
  fields.client_id = settings.client_id
  fields.client_secret = settings.client_secret
  local response = client:request_uri(token_url, {
    method = 'POST',
    headers = {['Content-Type'] = 'application/x-www-form-urlencoded'},
    body = ngx.encode_args(fields),
    ssl_verify = true,
    keepalive = false,
  })
  if not response then return nil end
  local ok, data = pcall(from_json, response.body)
  if not ok or type(data) ~= 'table' then return nil end
  if response.status == 400 and data.error == 'invalid_grant' then
    return nil, 'invalid_grant'
  end
  if response.status ~= 200 then return nil end
  return data
end

local function valid_token(value)
  return type(value) == 'string' and #value <= 4096 and value:match('^[%w%._~+/-]+=*$')
end

local function granted_drive(token)
  return type(token.scope) == 'string' and (' ' .. token.scope .. ' '):find(' ' .. scope .. ' ', 1, true)
end

local function actor(request, settings)
  assert_error(settings, 'Google Drive is unavailable.')
  local user = assert_error(request.current_user, 'Sign in to Music Tools to connect Google Drive.')
  assert_error(request.params.account_id == tostring(user.id), 'Your account changed. Reload the page and try again.')
  return user.id
end

function M.start(request, settings)
  local user_id = actor(request, settings)
  local attempt = {
    state = 'drive-' .. login.random_token(),
    verifier = login.random_token(),
    expires = os.time() + 300,
    user_id = user_id,
  }
  request.session.google_drive = attempt
  return {json = {authorizationUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' .. ngx.encode_args({
    client_id = settings.client_id, response_type = 'code', scope = scope,
    redirect_uri = settings.redirect_uri, state = attempt.state,
    code_challenge = login.challenge(attempt.verifier), code_challenge_method = 'S256',
    access_type = 'offline', prompt = 'consent select_account', include_granted_scopes = 'false',
  })}}
end

local function completion(success)
  local result = success and 'connected' or 'failed'
  local message = success and 'Google Drive connected. You can close this window.' or
    'Google Drive could not connect. Close this window and try again.'
  return {
    layout = false,
    [[<!doctype html><html lang="en"><meta charset="utf-8"><title>Google Drive</title><p>]] .. message ..
    [[</p><script>if (window.opener) window.opener.postMessage({googleDrive:"]] .. result ..
    [["}, window.location.origin); window.close();</script></html>]],
  }
end

function M.callback(request, settings)
  local attempt = login.take_attempt(request.session, request.params.state, request.current_user, os.time(), 'google_drive')
  local code = request.params.code
  if not settings or not attempt or request.params.error or type(code) ~= 'string' or code == '' or #code > 4096 then
    return completion(false)
  end
  local token = M.token_request(settings, {
    code = code, code_verifier = attempt.verifier,
    redirect_uri = settings.redirect_uri, grant_type = 'authorization_code',
  })
  if not token or not valid_token(token.refresh_token) or not granted_drive(token) then
    return completion(false)
  end
  local grant = M.seal(settings, attempt.user_id, token.refresh_token)
  db.query([[INSERT INTO google_drive_connections (user_id, client_id, encrypted_grant) VALUES (?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET client_id = EXCLUDED.client_id, encrypted_grant = EXCLUDED.encrypted_grant]],
    attempt.user_id, settings.client_id, grant)
  return completion(true)
end

function M.access(request, settings)
  local user_id = actor(request, settings)
  local row = db.select('encrypted_grant FROM google_drive_connections WHERE user_id = ? AND client_id = ?',
    user_id, settings.client_id)[1]
  if not row then return {json = {connected = false}} end
  local refresh_token = M.unseal(settings, user_id, row.encrypted_grant)
  local token, failure
  if refresh_token then
    token, failure = M.token_request(settings, {grant_type = 'refresh_token', refresh_token = refresh_token})
  end
  if not refresh_token or failure == 'invalid_grant' or (token and token.scope and not granted_drive(token)) then
    db.query('DELETE FROM google_drive_connections WHERE user_id = ? AND client_id = ? AND encrypted_grant = ?',
      user_id, settings.client_id, row.encrypted_grant)
    return {json = {connected = false}}
  end
  if not token or not valid_token(token.access_token) then
    return {json = {errors = {'Google Drive is temporarily unavailable. Please try again.'}}}
  end
  if valid_token(token.refresh_token) and token.refresh_token ~= refresh_token then
    db.query('UPDATE google_drive_connections SET encrypted_grant = ? WHERE user_id = ? AND client_id = ? AND encrypted_grant = ?',
      M.seal(settings, user_id, token.refresh_token), user_id, settings.client_id, row.encrypted_grant)
  end
  return {json = {connected = true, accessToken = token.access_token}}
end

return M
