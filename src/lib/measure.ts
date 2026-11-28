// 画布文本度量工具：预览越界判断和「自适应宽度」共用

export function measureTextWithSpacing(
  ctx: CanvasRenderingContext2D,
  textStr: string,
  letterSpacing: number
) {
  if (letterSpacing === 0) return ctx.measureText(textStr).width
  const chars = [...textStr]
  let totalWidth = 0
  for (const ch of chars) totalWidth += ctx.measureText(ch).width
  totalWidth += letterSpacing * Math.max(0, chars.length - 1)
  return totalWidth
}

export function measureTextMultiline(
  ctx: CanvasRenderingContext2D,
  textStr: string,
  letterSpacing: number
) {
  const ls = letterSpacing || 0
  const lines = textStr.split('\n')
  let maxWidth = 0
  for (const line of lines) {
    const w = measureTextWithSpacing(ctx, line, ls)
    if (w > maxWidth) maxWidth = w
  }
  return maxWidth
}
