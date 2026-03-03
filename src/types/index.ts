// 白板元素的类型
export type ElementType =
  | 'pen'
  | 'eraser'
  | 'rectangle'
  | 'circle'
  | 'triangle'
  | 'arrow'
  | 'line'
  | 'star'
  | 'diamond'
  | 'text'

// 图形元素的特定属性
export interface ShapeAttributes {
  x: number
  y: number
  width: number
  height: number
  rotation?: number // 旋转角度（可选）
  fill?: string // 填充颜色（可选）
}

// 白板元素的基础接口
export interface WhiteboardElement {
  id: string
  type: ElementType
  color: string
  strokeWidth: number
  createdAt: number
  createdBy: string

  // 笔迹元素特有的属性
  points?: number[][] // 笔迹的点坐标

  // 图形元素特有的属性（使用交叉类型或可选属性）
  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number
  fill?: string

  // 文字元素特有的属性
  text?: string // 文字内容
}

// 为了更好的类型提示，可以创建具体的类型
export interface PenElement extends WhiteboardElement {
  type: 'pen'
  points: number[][]
}

export interface ShapeElement extends WhiteboardElement {
  type: Exclude<ElementType, 'pen' | 'eraser' | 'text'>
  x: number
  y: number
  width: number
  height: number
  rotation?: number
  fill?: string
}

export interface TextElement extends WhiteboardElement {
  type: 'text'
  x: number
  y: number
  text: string
  fontSize?: number
  fontFamily?: string
}

// 类型守卫函数
export function isPenElement(element: WhiteboardElement): element is PenElement {
  return element.type === 'pen'
}

export function isShapeElement(element: WhiteboardElement): element is ShapeElement {
  return ['rectangle', 'circle', 'triangle', 'arrow', 'line', 'star', 'diamond'].includes(
    element.type,
  )
}

export function isTextElement(element: WhiteboardElement): element is TextElement {
  return element.type === 'text'
}

// 用户信息
export interface User {
  id: string
  name: string
  color: string
  cursor?: { x: number; y: number }
}

// 操作类型（用于协同）
export type Operation = {
  type: 'add' | 'update' | 'delete'
  element: WhiteboardElement
  userId: string
  timestamp: number
}

// 判断点是否在路径附近（用于橡皮擦命中检测）
export function isPointNearPath(
  point: { x: number; y: number },
  path: number[][],
  threshold: number = 10,
): boolean {
  for (let i = 0; i < path.length - 1; i++) {
    const p1 = { x: path[i][0], y: path[i][1] }
    const p2 = { x: path[i + 1][0], y: path[i + 1][1] }

    // 计算点到线段的距离
    const distance = distanceToSegment(point, p1, p2)
    if (distance < threshold) {
      return true
    }
  }
  return false
}

// 计算点到线段的距离
function distanceToSegment(
  p: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
): number {
  const x0 = p.x,
    y0 = p.y
  const x1 = p1.x,
    y1 = p1.y
  const x2 = p2.x,
    y2 = p2.y

  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSquared = dx * dx + dy * dy

  if (lengthSquared === 0) {
    // p1和p2是同一个点
    return Math.sqrt((x0 - x1) * (x0 - x1) + (y0 - y1) * (y0 - y1))
  }

  // 计算投影参数t
  let t = ((x0 - x1) * dx + (y0 - y1) * dy) / lengthSquared
  t = Math.max(0, Math.min(1, t))

  // 计算投影点
  const projX = x1 + t * dx
  const projY = y1 + t * dy

  // 返回点到投影点的距离
  return Math.sqrt((x0 - projX) * (x0 - projX) + (y0 - projY) * (y0 - projY))
}

// 判断点是否在矩形内
export function isPointInRect(
  point: { x: number; y: number },
  rect: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  )
}

// 计算路径的边界框
export function getPathBounds(points: number[][]): {
  x: number
  y: number
  width: number
  height: number
} {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  points.forEach((point) => {
    if (typeof point[0] === 'number' && typeof point[1] === 'number') {
      minX = Math.min(minX, point[0])
      minY = Math.min(minY, point[1])
      maxX = Math.max(maxX, point[0])
      maxY = Math.max(maxY, point[1])
    }
  })

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  }
}

// 判断两个矩形是否相交
export function rectIntersect(
  rect1: { x: number; y: number; width: number; height: number },
  rect2: { x: number; y: number; width: number; height: number },
): boolean {
  return !(
    rect2.x > rect1.x + rect1.width ||
    rect2.x + rect2.width < rect1.x ||
    rect2.y > rect1.y + rect1.height ||
    rect2.y + rect2.height < rect1.y
  )
}
