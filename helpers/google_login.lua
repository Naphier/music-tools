local M = {}
local authorize_url = 'https://accounts.google.com/o/oauth2/v2/auth'
local token_url = 'https://oauth2.googleapis.com/token'
local profile_url = 'https://openidconnect.googleapis.com/v1/userinfo'

local function base64url(bytes)
  return (ngx.encode_base64(bytes):gsub('%+', '-'):gsub('/', '_'):gsub('=+$', ''))
end

function M.random_token()
  return base64url(assert(require('resty.random').bytes(32, true)))
end

function M.challenge(verifier)
  local sha = assert(require('resty.sha256'):new())
  assert(sha:update(verifier))
  return base64url(assert(sha:final()))
end

function M.safe_return(path)
  if type(path) ~= 'string' or #path > 1400 then return '/' end
  local decoded = path:gsub('%%(%x%x)', function(pair) return string.char(tonumber(pair, 16)) end)
  if path:sub(1, 1) ~= '/' or path:find('%s') or decoded:sub(1, 2) == '//' or decoded:find('[%c\\]') then return '/' end
  return path
end

function M.authorization_url(config, attempt)
  return authorize_url .. '?' .. ngx.encode_args({
    client_id = config.client_id, response_type = 'code', scope = 'openid email profile',
    redirect_uri = config.redirect_uri, state = attempt.state,
    code_challenge = M.challenge(attempt.verifier), code_challenge_method = 'S256',
  })
end

local function request(url, options)
  local client = require('resty.http').new()
  client:set_timeouts(2000, 4000, 4000)
  return client:request_uri(url, options)
end

local function get_json(send, url, options)
  options.ssl_verify = true
  options.keepalive = false
  local response = send(url, options)
  if not response or response.status ~= 200 then return nil end
  local ok, data = pcall(require('lapis.util').from_json, response.body)
  if ok and type(data) == 'table' then return data end
end

function M.profile_is_valid(profile)
  return type(profile) == 'table' and type(profile.sub) == 'string' and
    #profile.sub <= 255 and profile.sub:match('^[%w_%-]+$') and
    profile.email_verified == true and type(profile.email) == 'string' and
    #profile.email <= 255 and profile.email:match('^[^@%c%s]+@[^@%c%s]+$')
end

function M.profile(config, code, verifier, send, encode)
  send = send or request
  encode = encode or ngx.encode_args
  if type(code) ~= 'string' or code == '' or #code > 4096 then return nil end
  local token = get_json(send, token_url, {
    method = 'POST',
    headers = {['Content-Type'] = 'application/x-www-form-urlencoded'},
    body = encode({
      code = code, code_verifier = verifier, client_id = config.client_id,
      client_secret = config.client_secret, redirect_uri = config.redirect_uri,
      grant_type = 'authorization_code',
    }),
  })
  if not token or type(token.access_token) ~= 'string' or not token.access_token:match('^[%w%._~+/-]+=*$') then return nil end
  local profile = get_json(send, profile_url, {
    method = 'GET', headers = {Authorization = 'Bearer ' .. token.access_token},
  })
  if M.profile_is_valid(profile) then return profile end
end

function M.take_attempt(session, state, current_user, now, key)
  key = key or "google_login"
  local attempt = session[key]
  session[key] = false
  if not attempt or type(state) ~= 'string' or state ~= attempt.state or attempt.expires < now then
    return nil
  end
  if attempt.user_id ~= (current_user and current_user.id or nil) then return nil end
  return attempt
end

return M
