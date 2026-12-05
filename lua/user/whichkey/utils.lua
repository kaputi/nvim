local M = {}

-- opts.buffer: register the layer for that buffer only (group and keymaps).
M.registerLayer = function(wk, layer, mode, opts)
  local buffer = opts and opts.buffer

  wk.add({
    {
      '<leader>' .. layer.key,
      group = layer.name,
      mode = mode,
      buffer = buffer,
    },
  })

  for _, mapping in ipairs(layer.keymaps) do
    vim.keymap.set(
      mode,
      '<leader>' .. layer.key .. mapping[1],
      mapping[2],
      { desc = mapping[3], buffer = buffer }
    )
  end

  if layer.sublayers then
    for _, sublayer in ipairs(layer.sublayers) do
      M.registerLayer(wk, sublayer, mode, opts)
    end
  end
end

return M
