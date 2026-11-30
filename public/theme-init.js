// 在首屏渲染前恢复主题，避免暗色模式下先闪一下白底
;(function () {
  try {
    var mode = localStorage.getItem('themeMode')
    var applied = localStorage.getItem('theme')
    var dark
    if (mode === 'dark') dark = true
    else if (mode === 'light') dark = false
    // 'system' 跟随系统；旧版 'last' 或未保存模式时沿用上次实际主题
    else if (mode === 'system') dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    else if (applied === 'dark') dark = true
    else if (applied === 'light') dark = false
    else dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    if (dark) document.documentElement.classList.add('dark')
  } catch (e) {
    /* localStorage 不可用时按亮色处理 */
  }
})()
