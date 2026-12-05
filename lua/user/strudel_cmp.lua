-- nvim-cmp source with Strudel's function docs (signature, description,
-- params, examples), active only in Strudel buffers. The data is
-- data/strudel-docs.json; refresh it with scripts/strudel-docs.ts.
local M = {}

local DOCS = vim.fn.stdpath('config') .. '/data/strudel-docs.json'

local items -- built on first completion

local function load_items()
  local ok, data = pcall(function()
    return vim.json.decode(table.concat(vim.fn.readfile(DOCS), '\n'))
  end)
  if not ok then
    vim.notify('strudel completion: cannot read ' .. DOCS, vim.log.levels.ERROR)
    return {}
  end

  local kind = require('cmp.types').lsp.CompletionItemKind.Function
  local result = {}
  for _, entry in ipairs(data.entries) do
    -- Synonyms share the docs table; it's read-only to cmp.
    local doc = entry.doc ~= '' and { kind = 'markdown', value = entry.doc } or nil
    for _, label in ipairs(entry.labels) do
      table.insert(result, {
        label = label,
        kind = kind,
        detail = entry.signature,
        documentation = doc,
      })
    end
  end
  return result
end

function M.new()
  return setmetatable({}, { __index = M })
end

function M:get_debug_name()
  return 'strudel'
end

-- Strudel files are filetype 'javascript', so go by extension.
function M:is_available()
  return require('user.functions').isStrudelFile()
end

function M:get_trigger_characters()
  return { '.' }
end

function M:complete(_, callback)
  items = items or load_items()
  callback(items)
end

return M
