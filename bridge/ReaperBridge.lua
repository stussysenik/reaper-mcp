-- ReaperBridge.lua v2 — resident compute node for reaper-mcp.
--
-- Install (once): REAPER > Actions > Show action list > New action >
-- Load ReaScript > this file. Run it once per REAPER session.
-- Console prints "ReaperBridge listening on 127.0.0.1:7777".
--
-- Protocol (newline-framed over TCP):
--   request : "<id> <len>\n" + <len> raw bytes of Lua source
--   response: {"id":N,"ok":true,"result":...} | {"id":N,"ok":false,"error":"..."}
--
-- Design notes:
--   * Runs entirely on reaper.defer (cooperative) — the GUI stays responsive;
--     a single eval blocks only for its own duration, so keep snippets O(n)-small.
--   * All socket IO is non-blocking with a per-client outbox: partial TCP writes
--     are resumed on the next tick instead of dropping bytes.
--   * Responses are size-capped and inbound frames length-checked, so neither
--     side can wedge the other's event loop.

local socket = require("socket")

local HOST       = "127.0.0.1"
local PORT       = 7777
local MAX_OUT    = 4 * 1024 * 1024   -- cap per response payload
local MAX_FRAME  = 1 * 1024 * 1024   -- cap per inbound Lua frame

BRIDGE_VERSION = "2.0.0"

---------------------------------------------------------------- json encode --
local function jstr(s)
  return '"' .. s:gsub('[%z\1-\31\\"]', function(c)
    local map = { ['"'] = '\\"', ['\\'] = '\\\\', ['\n'] = '\\n', ['\r'] = '\\r', ['\t'] = '\\t' }
    return map[c] or string.format('\\u%04x', c:byte())
  end) .. '"'
end

local function jnum(n)
  if n ~= n or n == math.huge or n == -math.huge then return 'null' end
  if math.type(n) == "integer" then return tostring(n) end
  return string.format("%.14g", n)
end

local function jenc(v, seen, depth)
  seen, depth = seen or {}, depth or 0
  local t = type(v)
  if t == "nil" then return "null" end
  if t == "boolean" then return tostring(v) end
  if t == "number" then return jnum(v) end
  if t == "string" then return jstr(v) end
  if seen[v] then return '"<cycle>"' end
  if t ~= "table" or depth > 8 then return '"<' .. t .. '>"' end
  seen[v] = true
  local parts = {}
  for i = 1, #v do parts[i] = jenc(v[i], seen, depth + 1) end
  if #parts == 0 then
    for k, val in pairs(v) do
      parts[#parts + 1] = jstr(type(k) == "string" and k or tostring(k)) .. ":" .. jenc(val, seen, depth + 1)
    end
    seen[v] = nil
    return "{" .. table.concat(parts, ",") .. "}"
  end
  seen[v] = nil
  return "[" .. table.concat(parts, ",") .. "]"
end

--------------------------------------------------------------- execution ----
local function run(code)
  local chunk, err = load("return (function()\n" .. code .. "\nend)()", "=mcp")
  if not chunk then return false, nil, err end
  local ok, res = pcall(chunk)
  if not ok then return false, nil, tostring(res) end
  return true, res, nil
end

local function encodeReply(ok, id, result, rerr)
  local head = '{"id":' .. tostring(id) .. ',"ok":' .. tostring(ok)
  if ok then
    local body = jenc(result)
    if #body > MAX_OUT then body = '"<truncated: ' .. #body .. ' bytes>"' end
    return head .. ',"result":' .. body .. '}'
  end
  return head .. ',"error":' .. jenc(rerr or "unknown") .. '}'
end

------------------------------------------------------------------- pump ------
local server = socket.tcp()
server:setoption("reuseaddr", true)
local okBind, bindErr = server:bind(HOST, PORT)
if not okBind then
  reaper.ShowConsoleMsg("ReaperBridge: cannot bind " .. HOST .. ":" .. PORT ..
    " (" .. tostring(bindErr) .. ") — is another bridge copy already running?\n")
  return
end
assert(server:listen(16))
server:settimeout(0)
reaper.ShowConsoleMsg("ReaperBridge listening on " .. HOST .. ":" .. PORT ..
  " (v" .. BRIDGE_VERSION .. ")\n")

local clients = {}

local function newClient(sock)
  sock:settimeout(0)
  return { sock = sock, inbox = "", out = "", want = nil, lastId = nil }
end

local function step(st)
  -- drain readable bytes
  while true do
    local data, err = st.sock:receive(8192)
    if not data then
      if err == "closed" then return false end
      break
    end
    st.inbox = st.inbox .. data
  end
  -- parse frames / queue replies
  while true do
    if not st.want then
      local nl = st.inbox:find("\n", 1, true)
      if not nl then break end
      local header, rest = st.inbox:sub(1, nl - 1), st.inbox:sub(nl + 1)
      local id, len = header:match("^(%S+)%s+(%d+)$")
      st.inbox = rest
      local n = tonumber(len)
      if id and n and n <= MAX_FRAME then
        st.lastId, st.want = tonumber(id), n
      elseif id and n then
        st.out = st.out .. encodeReply(false, tonumber(id), nil,
          "frame too large: " .. n) .. "\n"
      else
        st.out = st.out .. encodeReply(false, -1, nil, "bad header") .. "\n"
      end
    elseif #st.inbox >= st.want then
      local code, rest = st.inbox:sub(1, st.want), st.inbox:sub(st.want + 1)
      st.inbox, st.want = rest, nil
      local okRun, res, rerr = run(code)
      st.out = st.out .. encodeReply(okRun, st.lastId, res, rerr) .. "\n"
    else
      break
    end
  end
  -- flush outbox; resume on next tick after partial writes
  while #st.out > 0 do
    local sent, serr = st.sock:send(st.out)
    if sent then
      st.out = st.out:sub(sent + 1)
    elseif serr == "timeout" or serr == "wantwrite" then
      break
    else
      return false
    end
  end
  return true
end

local function pump()
  local c = server:accept()
  if c then clients[#clients + 1] = newClient(c) end
  local alive = {}
  for _, st in ipairs(clients) do
    local okStep, keep = pcall(step, st)
    if okStep and keep ~= false then alive[#alive + 1] = st
    else pcall(function() st.sock:close() end) end
  end
  clients = alive
  reaper.defer(pump)
end

reaper.defer(pump)
