// 在首屏渲染前恢复主题，避免暗色模式下先闪一下白底
;(function () {
  try {
    var mode = localStorage.getItem('themeMode')
    var dark
    if (mode === 'dark') dark = true
    else if (mode === 'light') dark = false
    else if (localStorage.getItem('theme') === 'dark') dark = true
    else if (localStorage.getItem('theme') === 'light') dark = false
    else dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    if (dark) document.documentElement.classList.add('dark')
  } catch (e) {
    /* localStorage 不可用时按亮色处理 */
  }
})()
