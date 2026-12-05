-- Buffer-local: registered by lua/plugins/strudel.lua for .str/.std buffers
-- only, so it is not in the global layer list in init.lua.
return {
  name = '>> Strudel <<',
  key = 'S',
  keymaps = {
    { 'l', '<cmd>StrudelLaunch<CR>', 'Launch' },
    { 'q', '<cmd>StrudelQuit<CR>', 'Quit' },
    { 't', '<cmd>StrudelToggle<CR>', 'Play/Stop' },
    { 'u', '<cmd>StrudelUpdate<CR>', 'Update' },
    { 's', '<cmd>StrudelStop<CR>', 'Stop' },
    { 'x', '<cmd>StrudelExecute<CR>', 'Use buffer + update' },
  },
}
