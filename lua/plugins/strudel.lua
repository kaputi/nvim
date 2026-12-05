-- Strudel live coding: loads only when a .str/.std file is opened or created.
-- Strudel files use filetype 'javascript', so lazy-loading goes by file
-- pattern, not `ft`.
local extensions = require('user.functions').strudelExtensions
local patterns = vim.tbl_map(function(ext)
  return '*.' .. ext
end, extensions)
local pattern_list = table.concat(patterns, ',')

return {
  'gruvw/strudel.nvim',
  build = 'npm ci',
  -- Not in the Docker image: no display for Strudel's browser, and `npm ci`
  -- would pull Chromium in. `enabled`, not `cond`: lazy still installs (and
  -- builds) plugins whose cond is false.
  enabled = vim.uv.fs_stat('/.dockerenv') == nil,
  -- The plugin sets the filetype itself, but its autocmd has no augroup, so
  -- lazy can't re-fire it for the buffer that triggered loading: a new .str
  -- file would get no filetype. Registering it at startup avoids that.
  init = function()
    local map = {}
    for _, ext in ipairs(extensions) do
      map[ext] = 'javascript'
    end
    vim.filetype.add({ extension = map })
  end,
  event = {
    'BufReadPre ' .. pattern_list,
    'BufNewFile ' .. pattern_list,
  },
  opts = {
    update_on_save = true, -- :w re-evaluates while playing
    headless = false,
    -- Keep Strudel's own editor visible: sliders and visuals (pianoroll,
    -- scope, Hydra) draw there, behind a maximised menu panel otherwise.
    ui = { maximise_menu_panel = false },
  },
  config = function(_, opts)
    require('strudel').setup(opts)

    -- The <leader>S layer exists only in strudel buffers. The buffer that
    -- triggered loading is covered too: its BufRead/BufNewFile fires after
    -- this runs.
    local layer = require('user.whichkey.normal.layer_strudel')
    vim.api.nvim_create_autocmd({ 'BufRead', 'BufNewFile' }, {
      group = vim.api.nvim_create_augroup('tv2_strudel_layer', {}),
      pattern = patterns,
      callback = function(args)
        require('user.whichkey.utils').registerLayer(
          require('which-key'),
          layer,
          'n',
          { buffer = args.buf }
        )
      end,
    })
  end,
}
