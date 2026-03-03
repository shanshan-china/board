<template>
  <div class="whiteboard-container">
    <canvas
      ref="canvasRef"
      class="whiteboard-canvas"
      :class="{
        'eraser-mode': store.currentTool === 'eraser',
        'select-mode': store.currentTool === 'select',
        'shape-mode': store.currentTool === 'shape',
      }"
      :width="width"
      :height="height"
      @mousedown="handleMouseDown"
      @mousemove="handleMouseMove"
      @mouseup="handleMouseUp($event)"
      @mouseleave="handleMouseLeave"
    ></canvas>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useWhiteboardStore } from '@/stores/whiteboard'
import { getStroke } from 'perfect-freehand'
import { v4 as uuidv4 } from 'uuid'
import { isPointNearPath, isPointInRect, getPathBounds, rectIntersect, ShapeType } from '@/types'
import { useCollaborationStore } from '@/stores/collaboration'

// 获取协作状态
const collaborationStore = useCollaborationStore()

// Props定义
const props = defineProps<{
  width?: number
  height?: number
}>()

// 获取状态管理
const store = useWhiteboardStore()

// 画布引用
const canvasRef = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null

// 画布尺寸
const width = ref(props.width || window.innerWidth - 48)
const height = ref(props.height || window.innerHeight - 120)

// 绘图状态
const isDrawing = ref(false)
const currentPoints = ref<number[][]>([])
const currentPathId = ref<string>('')

// 图形绘制状态
const isDrawingShape = ref(false)
const shapeStartPos = ref<{ x: number; y: number } | null>(null)
const currentShapeType = ref<ShapeType | null>(null)

// 橡皮擦状态
const erasedElementIds = ref<Set<string>>(new Set())

// 选择功能的状态
const selectedElements = ref<Set<string>>(new Set())
const isSelecting = ref(false)
const selectionStart = ref<{ x: number; y: number } | null>(null)
const selectionEnd = ref<{ x: number; y: number } | null>(null)
const isDraggingSelected = ref(false)
const dragStartPos = ref<{ x: number; y: number } | null>(null)
const originalElementPositions = ref<Map<string, { points: number[][] }>>(new Map())

// 剪贴板状态
const clipboard = ref<any[]>([])

// 记录粘贴偏移
declare global {
  interface Window {
    __lastPasteOffset: { x: number; y: number }
  }
}

// 图形类型列表
const shapeTypes = ['rectangle', 'circle', 'triangle', 'arrow', 'line', 'star', 'diamond']

// 绘制当前笔迹
const drawCurrentStroke = () => {
  if (!ctx || currentPoints.value.length < 2) return

  const stroke = getStroke(currentPoints.value, {
    size: store.strokeWidth,
    thinning: 0.5,
    smoothing: 0.5,
    streamline: 0.5,
    easing: (t) => t,
    start: {
      taper: 0,
      easing: (t) => t,
      cap: true,
    },
    end: {
      taper: 0,
      easing: (t) => t,
      cap: true,
    },
  })

  if (stroke.length < 3) return

  ctx.beginPath()
  ctx.fillStyle = store.currentColor

  if (stroke.length === 2) {
    ctx.fillRect(stroke[0][0] - 2, stroke[0][1] - 2, 4, 4)
  } else {
    ctx.beginPath()
    ctx.moveTo(stroke[0][0], stroke[0][1])

    for (let i = 1; i < stroke.length - 1; i++) {
      const xc = (stroke[i][0] + stroke[i + 1][0]) / 2
      const yc = (stroke[i][1] + stroke[i + 1][1]) / 2
      ctx.quadraticCurveTo(stroke[i][0], stroke[i][1], xc, yc)
    }

    ctx.fill()
  }
}

// 绘制图形
const drawShape = (element: any) => {
  if (!ctx) return

  ctx.save()
  ctx.strokeStyle = element.color
  ctx.lineWidth = element.strokeWidth
  ctx.fillStyle = element.fill || 'transparent'

  // 如果有旋转，需要将角度转换为弧度
  if (element.rotation) {
    ctx.translate(element.x + element.width / 2, element.y + element.height / 2)
    ctx.rotate((element.rotation * Math.PI) / 180) // 角度转弧度
    ctx.translate(-(element.x + element.width / 2), -(element.y + element.height / 2))
  }

  ctx.beginPath()

  switch (element.type) {
    case 'rectangle':
      ctx.rect(element.x, element.y, element.width, element.height)
      break
    case 'circle':
      ctx.ellipse(
        element.x + element.width / 2,
        element.y + element.height / 2,
        element.width / 2,
        element.height / 2,
        0,
        0,
        Math.PI * 2,
      )
      break
    case 'triangle':
      // 注意：不要在这里重复旋转，因为外层已经有旋转了
      // 始终画朝上的三角形
      ctx.moveTo(element.x + element.width / 2, element.y)
      ctx.lineTo(element.x + element.width, element.y + element.height)
      ctx.lineTo(element.x, element.y + element.height)
      ctx.closePath()
      break
    case 'arrow':
      // 使用起点和终点绘制箭头
      if (
        element.x1 !== undefined &&
        element.y1 !== undefined &&
        element.x2 !== undefined &&
        element.y2 !== undefined
      ) {
        const angle = Math.atan2(element.y2 - element.y1, element.x2 - element.x1)
        const arrowSize = 15

        // 主线
        ctx.moveTo(element.x1, element.y1)
        ctx.lineTo(element.x2, element.y2)
        ctx.stroke()

        // 箭头左翼
        ctx.beginPath()
        const leftX = element.x2 - arrowSize * Math.cos(angle - 0.3)
        const leftY = element.y2 - arrowSize * Math.sin(angle - 0.3)
        ctx.moveTo(element.x2, element.y2)
        ctx.lineTo(leftX, leftY)
        ctx.stroke()

        // 箭头右翼
        ctx.beginPath()
        const rightX = element.x2 - arrowSize * Math.cos(angle + 0.3)
        const rightY = element.y2 - arrowSize * Math.sin(angle + 0.3)
        ctx.moveTo(element.x2, element.y2)
        ctx.lineTo(rightX, rightY)
        ctx.stroke()
      } else {
        // 兼容旧格式（用矩形表示的箭头）
        const arrowSize = Math.min(element.width, element.height) / 3
        ctx.moveTo(element.x, element.y + element.height / 2)
        ctx.lineTo(element.x + element.width - arrowSize, element.y + element.height / 2)
        ctx.moveTo(
          element.x + element.width - arrowSize,
          element.y + element.height / 2 - arrowSize / 2,
        )
        ctx.lineTo(element.x + element.width, element.y + element.height / 2)
        ctx.lineTo(
          element.x + element.width - arrowSize,
          element.y + element.height / 2 + arrowSize / 2,
        )
      }
      break
    case 'line':
      // 使用起点和终点绘制直线
      if (
        element.x1 !== undefined &&
        element.y1 !== undefined &&
        element.x2 !== undefined &&
        element.y2 !== undefined
      ) {
        ctx.moveTo(element.x1, element.y1)
        ctx.lineTo(element.x2, element.y2)
      } else {
        // 兼容旧格式
        ctx.moveTo(element.x, element.y + element.height / 2)
        ctx.lineTo(element.x + element.width, element.y + element.height / 2)
      }
      break
    case 'star':
      // 五角星
      const outerR = Math.min(element.width, element.height) / 2
      const innerR = outerR * 0.4
      const centerX = element.x + element.width / 2
      const centerY = element.y + element.height / 2

      for (let i = 0; i < 5; i++) {
        const angle = ((i * 72 - 90) * Math.PI) / 180
        const nextAngle = (((i + 1) * 72 - 90) * Math.PI) / 180

        const x1 = centerX + outerR * Math.cos(angle)
        const y1 = centerY + outerR * Math.sin(angle)
        const x2 = centerX + innerR * Math.cos(angle + (36 * Math.PI) / 180)
        const y2 = centerY + innerR * Math.sin(angle + (36 * Math.PI) / 180)
        const x3 = centerX + outerR * Math.cos(nextAngle)
        const y3 = centerY + outerR * Math.sin(nextAngle)

        if (i === 0) {
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
          ctx.lineTo(x3, y3)
        } else {
          ctx.lineTo(x2, y2)
          ctx.lineTo(x3, y3)
        }
      }
      ctx.closePath()
      break
    case 'diamond':
      ctx.moveTo(element.x + element.width / 2, element.y)
      ctx.lineTo(element.x + element.width, element.y + element.height / 2)
      ctx.lineTo(element.x + element.width / 2, element.y + element.height)
      ctx.lineTo(element.x, element.y + element.height / 2)
      ctx.closePath()
      break
    default:
      ctx.rect(element.x, element.y, element.width, element.height)
  }

  if (element.fill && element.fill !== 'transparent') {
    ctx.fill()
  }
  ctx.stroke()

  ctx.restore()
}

// 绘制所有已保存的元素
const drawElements = () => {
  if (!ctx) return

  ctx.clearRect(0, 0, width.value, height.value)

  store.elements.forEach((element) => {
    if (element.type === 'pen' && element.points) {
      // 绘制笔迹
      const stroke = getStroke(element.points, {
        size: element.strokeWidth,
        thinning: 0.5,
        smoothing: 0.5,
        streamline: 0.5,
      })

      if (stroke.length < 2) return

      ctx.beginPath()
      ctx.fillStyle = element.color
      ctx.moveTo(stroke[0][0], stroke[0][1])

      for (let i = 1; i < stroke.length - 1; i++) {
        const xc = (stroke[i][0] + stroke[i + 1][0]) / 2
        const yc = (stroke[i][1] + stroke[i + 1][1]) / 2
        ctx.quadraticCurveTo(stroke[i][0], stroke[i][1], xc, yc)
      }

      ctx.fill()
    } else if (shapeTypes.includes(element.type)) {
      // 绘制图形
      drawShape(element)
    }
  })

  // 绘制选中高亮
  drawSelectedHighlight()

  // 如果是框选状态，绘制选择框
  if (isSelecting.value && selectionStart.value && selectionEnd.value) {
    drawSelectionRect()
  }
}

// 绘制选择框
const drawSelectionRect = () => {
  if (!ctx || !selectionStart.value || !selectionEnd.value) return

  ctx.save()
  ctx.strokeStyle = '#2196f3'
  ctx.lineWidth = 2
  ctx.setLineDash([5, 5])

  const x = Math.min(selectionStart.value.x, selectionEnd.value.x)
  const y = Math.min(selectionStart.value.y, selectionEnd.value.y)
  const w = Math.abs(selectionEnd.value.x - selectionStart.value.x)
  const h = Math.abs(selectionEnd.value.y - selectionStart.value.y)

  ctx.strokeRect(x, y, w, h)
  ctx.restore()
}

// 绘制选中元素的高亮框
const drawSelectedHighlight = () => {
  if (!ctx || selectedElements.value.size === 0) return

  ctx.save()
  ctx.strokeStyle = '#2196f3'
  ctx.lineWidth = 2
  ctx.setLineDash([5, 5])

  store.elements.forEach((element) => {
    if (selectedElements.value.has(element.id)) {
      if (element.type === 'pen' && element.points) {
        // 笔迹元素的高亮框
        const bounds = getPathBounds(element.points)
        ctx.strokeRect(bounds.x - 5, bounds.y - 5, bounds.width + 10, bounds.height + 10)
      } else if (element.type === 'line' || element.type === 'arrow') {
        // 线条和箭头的高亮框
        if (
          element.x1 !== undefined &&
          element.y1 !== undefined &&
          element.x2 !== undefined &&
          element.y2 !== undefined
        ) {
          // 计算线段的边界框
          const minX = Math.min(element.x1, element.x2)
          const minY = Math.min(element.y1, element.y2)
          const maxX = Math.max(element.x1, element.x2)
          const maxY = Math.max(element.y1, element.y2)

          // 绘制高亮框（外扩5像素）
          ctx.strokeRect(minX - 5, minY - 5, maxX - minX + 10, maxY - minY + 10)
        }
      } else if (shapeTypes.includes(element.type)) {
        // 其他图形元素的高亮框
        ctx.strokeRect(element.x - 5, element.y - 5, element.width + 10, element.height + 10)
      }
    }
  })

  ctx.restore()
}

// 计算点到线段的距离
const distanceToSegment = (
  p: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
): number => {
  const x0 = p.x,
    y0 = p.y
  const x1 = p1.x,
    y1 = p1.y
  const x2 = p2.x,
    y2 = p2.y

  // 计算线段长度的平方
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSquared = dx * dx + dy * dy

  // 如果线段是一个点（理论上不会发生，但以防万一）
  if (lengthSquared === 0) {
    return Math.sqrt((x0 - x1) * (x0 - x1) + (y0 - y1) * (y0 - y1))
  }

  // 计算投影参数 t
  let t = ((x0 - x1) * dx + (y0 - y1) * dy) / lengthSquared
  t = Math.max(0, Math.min(1, t)) // 限制在线段范围内

  // 计算投影点
  const projX = x1 + t * dx
  const projY = y1 + t * dy

  // 返回点到投影点的距离
  return Math.sqrt((x0 - projX) * (x0 - projX) + (y0 - projY) * (y0 - projY))
}

// 查找点击点下的元素
const findElementAtPoint = (x: number, y: number): string | null => {
  for (let i = store.elements.length - 1; i >= 0; i--) {
    const element = store.elements[i]

    if (element.type === 'pen' && element.points) {
      // 笔迹元素的选择（使用边界框）
      const bounds = getPathBounds(element.points)
      bounds.x -= 10
      bounds.y -= 10
      bounds.width += 20
      bounds.height += 20

      if (isPointInRect({ x, y }, bounds)) {
        return element.id
      }
    } else if (shapeTypes.includes(element.type)) {
      if (element.type === 'line' || element.type === 'arrow') {
        // 线条和箭头的精确点击检测
        if (
          element.x1 !== undefined &&
          element.y1 !== undefined &&
          element.x2 !== undefined &&
          element.y2 !== undefined
        ) {
          // 计算点到线段的距离
          const distance = distanceToSegment(
            { x, y },
            { x: element.x1, y: element.y1 },
            { x: element.x2, y: element.y2 },
          )

          // 如果距离小于阈值（10像素），则认为选中
          if (distance < 10) {
            return element.id
          }
        }
      } else {
        // 其他图形的点击检测（矩形区域）
        if (
          x >= element.x - 10 &&
          x <= element.x + element.width + 10 &&
          y >= element.y - 10 &&
          y <= element.y + element.height + 10
        ) {
          return element.id
        }
      }
    }
  }
  return null
}

// 查找框选区域内的元素
const findElementsInRect = (
  start: { x: number; y: number },
  end: { x: number; y: number },
): string[] => {
  const rect = {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }

  const selected: string[] = []

  store.elements.forEach((element) => {
    if (element.type === 'pen' && element.points) {
      // 笔迹元素
      const bounds = getPathBounds(element.points)
      if (rectIntersect(rect, bounds)) {
        selected.push(element.id)
      }
    } else if (element.type === 'line' || element.type === 'arrow') {
      // 线条和箭头的框选检测
      if (
        element.x1 !== undefined &&
        element.y1 !== undefined &&
        element.x2 !== undefined &&
        element.y2 !== undefined
      ) {
        // 计算线段的精确边界框
        const lineBounds = {
          x: Math.min(element.x1, element.x2),
          y: Math.min(element.y1, element.y2),
          width: Math.abs(element.x2 - element.x1),
          height: Math.abs(element.y2 - element.y1),
        }

        // 只有当线段与框选区域有交集时才选中
        // 检查线段的端点是否在框选区域内，或者线段穿过区域
        const p1InRect = isPointInRect({ x: element.x1, y: element.y1 }, rect)
        const p2InRect = isPointInRect({ x: element.x2, y: element.y2 }, rect)

        // 如果任意端点在框选区域内，或者线段与矩形相交
        if (p1InRect || p2InRect || rectIntersect(rect, lineBounds)) {
          selected.push(element.id)
        }
      }
    } else if (shapeTypes.includes(element.type)) {
      // 其他图形元素
      const elementRect = {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      }
      if (rectIntersect(rect, elementRect)) {
        selected.push(element.id)
      }
    }
  })

  return selected
}

// 检查橡皮擦是否擦除了元素
const checkEraserHit = (x: number, y: number) => {
  const threshold = store.strokeWidth * 3

  store.elements.forEach((element) => {
    // 如果已经标记为删除，跳过
    if (erasedElementIds.value.has(element.id)) return

    if (element.type === 'pen' && element.points) {
      // 笔迹元素的擦除检测
      const bounds = getPathBounds(element.points)
      bounds.x -= threshold
      bounds.y -= threshold
      bounds.width += threshold * 2
      bounds.height += threshold * 2

      if (isPointInRect({ x, y }, bounds)) {
        if (isPointNearPath({ x, y }, element.points, threshold)) {
          erasedElementIds.value.add(element.id)
        }
      }
    } else if (element.type === 'line' || element.type === 'arrow') {
      // ===== 新增：线条和箭头的擦除检测 =====
      if (
        element.x1 !== undefined &&
        element.y1 !== undefined &&
        element.x2 !== undefined &&
        element.y2 !== undefined
      ) {
        // 计算点到线段的距离
        const distance = distanceToSegment(
          { x, y },
          { x: element.x1, y: element.y1 },
          { x: element.x2, y: element.y2 },
        )

        if (distance < threshold) {
          erasedElementIds.value.add(element.id)
        }
      }
    } else if (shapeTypes.includes(element.type)) {
      // ===== 新增：其他图形的擦除检测 =====
      // 简单的矩形碰撞检测
      const expandedBounds = {
        x: element.x - threshold,
        y: element.y - threshold,
        width: element.width + threshold * 2,
        height: element.height + threshold * 2,
      }

      if (isPointInRect({ x, y }, expandedBounds)) {
        erasedElementIds.value.add(element.id)
      }
    }
  })
}

// 查找橡皮擦路径擦除的元素
const findElementsInEraserPath = (points: number[][]): string[] => {
  if (points.length < 2) return []

  const erasedIds: Set<string> = new Set()
  const threshold = store.strokeWidth * 3

  store.elements.forEach((element) => {
    if (element.type === 'pen' && element.points) {
      // 笔迹元素的擦除检测
      for (const p of points) {
        if (p.length >= 2 && isPointNearPath({ x: p[0], y: p[1] }, element.points, threshold)) {
          erasedIds.add(element.id)
          break
        }
      }
    } else if (element.type === 'line' || element.type === 'arrow') {
      // ===== 新增：线条和箭头的擦除检测 =====
      if (
        element.x1 !== undefined &&
        element.y1 !== undefined &&
        element.x2 !== undefined &&
        element.y2 !== undefined
      ) {
        for (const p of points) {
          if (p.length >= 2) {
            const distance = distanceToSegment(
              { x: p[0], y: p[1] },
              { x: element.x1, y: element.y1 },
              { x: element.x2, y: element.y2 },
            )
            if (distance < threshold) {
              erasedIds.add(element.id)
              break
            }
          }
        }
      }
    } else if (shapeTypes.includes(element.type)) {
      // ===== 新增：其他图形的擦除检测 =====
      for (const p of points) {
        if (p.length >= 2) {
          const expandedBounds = {
            x: element.x - threshold,
            y: element.y - threshold,
            width: element.width + threshold * 2,
            height: element.height + threshold * 2,
          }

          if (isPointInRect({ x: p[0], y: p[1] }, expandedBounds)) {
            erasedIds.add(element.id)
            break
          }
        }
      }
    }
  })

  return Array.from(erasedIds)
}

// 插入图形（激活图形绘制模式）
const insertShape = (type: ShapeType) => {
  // 进入图形绘制模式
  currentShapeType.value = type
  store.currentTool = 'shape'

  console.log(`请在画布上点击并拖拽绘制${type}`)
}

// 暴露方法给父组件
defineExpose({
  insertShape,
})

// 鼠标按下
const handleMouseDown = (e: MouseEvent) => {
  const rect = canvasRef.value!.getBoundingClientRect()
  const x = e.clientX - rect.left
  const y = e.clientY - rect.top

  // 选择工具
  if (store.currentTool === 'select') {
    const clickedElementId = findElementAtPoint(x, y)

    if (clickedElementId) {
      if (e.ctrlKey) {
        // Ctrl+点击：切换选中状态
        if (selectedElements.value.has(clickedElementId)) {
          selectedElements.value.delete(clickedElementId)
        } else {
          selectedElements.value.add(clickedElementId)
        }
        dragStartPos.value = null
        isDraggingSelected.value = false
      } else {
        // 普通点击：准备拖动（但还不开始）
        if (!selectedElements.value.has(clickedElementId)) {
          selectedElements.value.clear()
          selectedElements.value.add(clickedElementId)
        }

        dragStartPos.value = { x, y }
        isDraggingSelected.value = false

        // 保存原始位置
        originalElementPositions.value.clear()
        selectedElements.value.forEach((id) => {
          const element = store.elements.find((el) => el.id === id)
          if (element) {
            if (element.type === 'pen' && element.points) {
              originalElementPositions.value.set(id, {
                points: element.points.map((p) => [...p]),
              })
            } else if (element.type === 'line' || element.type === 'arrow') {
              // 保存线条和箭头的起点终点信息
              originalElementPositions.value.set(id, {
                points: [[element.x1, element.y1, element.x2, element.y2]],
              })
            } else if (shapeTypes.includes(element.type)) {
              // 对于图形元素，保存位置信息
              originalElementPositions.value.set(id, {
                points: [[element.x, element.y, 0]],
              })
            }
          }
        })
      }
      drawElements()
      return
    } else {
      // 点击空白处，开始框选
      if (!e.ctrlKey) {
        selectedElements.value.clear()
      }
      isSelecting.value = true
      selectionStart.value = { x, y }
      selectionEnd.value = { x, y }
      dragStartPos.value = null
      isDraggingSelected.value = false
      drawElements()
      return
    }
  }

  // 图形绘制模式
  else if (store.currentTool === 'shape' && currentShapeType.value) {
    isDrawingShape.value = true
    shapeStartPos.value = { x, y }
    return
  }

  // 画笔或橡皮擦
  else if (store.currentTool === 'pen' || store.currentTool === 'eraser') {
    isDrawing.value = true
    currentPoints.value = [[x, y, e.pressure || 0.5]]
    currentPathId.value = uuidv4()

    if (store.currentTool === 'eraser' && ctx) {
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.lineWidth = store.strokeWidth * 3
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      erasedElementIds.value.clear()
    }
  }
}

// 鼠标移动
const handleMouseMove = (e: MouseEvent) => {
  const rect = canvasRef.value!.getBoundingClientRect()
  const x = e.clientX - rect.left
  const y = e.clientY - rect.top

  // 选择工具
  if (store.currentTool === 'select') {
    if (isSelecting.value && selectionStart.value) {
      selectionEnd.value = { x, y }
      const selected = findElementsInRect(selectionStart.value, selectionEnd.value)
      selectedElements.value = new Set(selected)
      drawElements()
      drawSelectionRect()
      return
    }

    // 检查是否开始拖动
    if (dragStartPos.value && !isDraggingSelected.value) {
      const dx = x - dragStartPos.value.x
      const dy = y - dragStartPos.value.y
      const distance = Math.sqrt(dx * dx + dy * dy)

      if (distance > 5) {
        isDraggingSelected.value = true
      }
    }

    // 拖动选中元素
    if (isDraggingSelected.value && dragStartPos.value) {
      const dx = x - dragStartPos.value.x
      const dy = y - dragStartPos.value.y

      selectedElements.value.forEach((id) => {
        const element = store.elements.find((el) => el.id === id)
        const original = originalElementPositions.value.get(id)

        if (element && original) {
          if (element.type === 'pen' && element.points) {
            element.points = original.points.map((p) => [p[0] + dx, p[1] + dy, p[2]])
          } else if (element.type === 'line' || element.type === 'arrow') {
            // 移动线条和箭头的起点终点信息
            element.x1 = original.points[0][0] + dx
            element.y1 = original.points[0][1] + dy
            element.x2 = original.points[0][2] + dx
            element.y2 = original.points[0][3] + dy
          } else if (shapeTypes.includes(element.type)) {
            // 移动图形元素
            element.x = original.points[0][0] + dx
            element.y = original.points[0][1] + dy
          }
        }
      })

      drawElements()
      return
    }
  }

  // 图形绘制模式 - 预览
  else if (store.currentTool === 'shape' && isDrawingShape.value && shapeStartPos.value) {
    drawElements() // 先清空画布重绘所有元素

    // 绘制预览图形（虚线）
    if (ctx) {
      ctx.save()
      ctx.strokeStyle = store.currentColor
      ctx.lineWidth = store.strokeWidth
      ctx.setLineDash([5, 5])

      const width = x - shapeStartPos.value.x
      const height = y - shapeStartPos.value.y

      ctx.beginPath()

      switch (currentShapeType.value) {
        case 'rectangle':
          ctx.strokeRect(shapeStartPos.value.x, shapeStartPos.value.y, width, height)
          break

        case 'circle':
          ctx.ellipse(
            shapeStartPos.value.x + width / 2,
            shapeStartPos.value.y + height / 2,
            Math.abs(width) / 2,
            Math.abs(height) / 2,
            0,
            0,
            Math.PI * 2,
          )
          ctx.stroke()
          break

        case 'triangle':
          // 预览时也考虑旋转
          const previewWidth = Math.abs(width)
          const previewHeight = Math.abs(height)
          const centerX = shapeStartPos.value.x + previewWidth / 2
          const centerY = shapeStartPos.value.y + previewHeight / 2

          ctx.save()
          // 根据拖拽方向决定是否旋转预览
          if (height < 0) {
            // 从下往上拖拽：旋转180度
            ctx.translate(centerX, centerY)
            ctx.rotate(Math.PI) // 180度
            ctx.translate(-centerX, -centerY)
          }

          // 始终画朝上的三角形
          ctx.moveTo(shapeStartPos.value.x + previewWidth / 2, shapeStartPos.value.y)
          ctx.lineTo(shapeStartPos.value.x + previewWidth, shapeStartPos.value.y + previewHeight)
          ctx.lineTo(shapeStartPos.value.x, shapeStartPos.value.y + previewHeight)
          ctx.closePath()
          ctx.stroke()
          ctx.restore()
          break

        case 'arrow':
          // 箭头预览（根据拖拽方向）
          const arrowSize = Math.min(Math.abs(width), Math.abs(height)) / 3
          const endX = shapeStartPos.value.x + width
          const endY = shapeStartPos.value.y + height

          // 主轴线
          ctx.moveTo(shapeStartPos.value.x, shapeStartPos.value.y)
          ctx.lineTo(endX, endY)

          // 计算箭头方向
          const angle = Math.atan2(height, width)
          const arrowAngle = 0.5 // 约30度

          // 箭头左翼
          const leftX = endX - arrowSize * Math.cos(angle - arrowAngle)
          const leftY = endY - arrowSize * Math.sin(angle - arrowAngle)
          ctx.moveTo(endX, endY)
          ctx.lineTo(leftX, leftY)

          // 箭头右翼
          const rightX = endX - arrowSize * Math.cos(angle + arrowAngle)
          const rightY = endY - arrowSize * Math.sin(angle + arrowAngle)
          ctx.moveTo(endX, endY)
          ctx.lineTo(rightX, rightY)

          ctx.stroke()
          break

        case 'line':
          // 直线预览
          ctx.moveTo(shapeStartPos.value.x, shapeStartPos.value.y)
          ctx.lineTo(x, y)
          ctx.stroke()
          break

        case 'star':
          // 星形预览
          const outerR = Math.abs(width) / 2
          const innerR = outerR * 0.4
          const previewCenterX = shapeStartPos.value.x + width / 2
          const previewCenterY = shapeStartPos.value.y + height / 2

          for (let i = 0; i < 5; i++) {
            const angle = ((i * 72 - 90) * Math.PI) / 180
            const nextAngle = (((i + 1) * 72 - 90) * Math.PI) / 180

            const x1 = previewCenterX + outerR * Math.cos(angle)
            const y1 = previewCenterY + outerR * Math.sin(angle)
            const x2 = previewCenterX + innerR * Math.cos(angle + (36 * Math.PI) / 180)
            const y2 = previewCenterY + innerR * Math.sin(angle + (36 * Math.PI) / 180)
            const x3 = previewCenterX + outerR * Math.cos(nextAngle)
            const y3 = previewCenterY + outerR * Math.sin(nextAngle)

            if (i === 0) {
              ctx.moveTo(x1, y1)
              ctx.lineTo(x2, y2)
              ctx.lineTo(x3, y3)
            } else {
              ctx.lineTo(x2, y2)
              ctx.lineTo(x3, y3)
            }
          }
          ctx.closePath()
          ctx.stroke()
          break

        case 'diamond':
          // 菱形预览
          ctx.moveTo(shapeStartPos.value.x + width / 2, shapeStartPos.value.y)
          ctx.lineTo(shapeStartPos.value.x + width, shapeStartPos.value.y + height / 2)
          ctx.lineTo(shapeStartPos.value.x + width / 2, shapeStartPos.value.y + height)
          ctx.lineTo(shapeStartPos.value.x, shapeStartPos.value.y + height / 2)
          ctx.closePath()
          ctx.stroke()
          break

        default:
          ctx.strokeRect(shapeStartPos.value.x, shapeStartPos.value.y, width, height)
      }

      ctx.restore()
    }
    return
  }

  // 画笔和橡皮擦
  if (isDrawing.value) {
    currentPoints.value.push([x, y, e.pressure || 0.5])

    if (store.currentTool === 'pen') {
      drawElements()
      drawCurrentStroke()
    } else if (store.currentTool === 'eraser' && ctx) {
      // 橡皮擦实时效果
      ctx.globalCompositeOperation = 'destination-out'
      ctx.beginPath()
      ctx.lineWidth = store.strokeWidth * 3
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      if (currentPoints.value.length === 1) {
        ctx.arc(x, y, store.strokeWidth * 1.5, 0, Math.PI * 2)
        ctx.fill()
      } else {
        const prevPoint = currentPoints.value[currentPoints.value.length - 2]
        ctx.moveTo(prevPoint[0], prevPoint[1])
        ctx.lineTo(x, y)
        ctx.stroke()
      }

      checkEraserHit(x, y)
    }
  }
}

// 鼠标松开
const handleMouseUp = (e?: MouseEvent) => {
  const isCtrlPressed = e?.ctrlKey || false
  const x = e?.clientX ? e.clientX - canvasRef.value!.getBoundingClientRect().left : 0
  const y = e?.clientY ? e.clientY - canvasRef.value!.getBoundingClientRect().top : 0

  // 选择工具
  if (store.currentTool === 'select') {
    if (isDraggingSelected.value) {
      // 完成拖动，批量更新到store
      const updates = Array.from(selectedElements.value).map((id) => {
        const element = store.elements.find((el) => el.id === id)
        if (element?.type === 'pen' && element.points) {
          return { id, points: element.points }
        } else if (element && shapeTypes.includes(element.type)) {
          // 对于图形元素，返回位置信息
          return {
            id,
            points: [[element.x, element.y, 0]],
          }
        }
        return { id, points: [] }
      })

      // 本地批量更新
      store.batchUpdateElements(updates)

      // 使用批量发送替代循环发送
      if (updates.length > 0) {
        collaborationStore.sendBatchUpdate(updates)
      }
    } else if (isSelecting.value && selectionStart.value && selectionEnd.value) {
      // 框选完成，选中元素已经在mousemove中处理
      console.log('框选完成，选中了', selectedElements.value.size, '个元素')
    } else if (!isCtrlPressed) {
      // 点击空白处取消选择
      selectedElements.value.clear()
    }

    // 重置状态
    isSelecting.value = false
    isDraggingSelected.value = false
    selectionStart.value = null
    selectionEnd.value = null
    dragStartPos.value = null
    originalElementPositions.value.clear()
    drawElements()
    return
  }

  // 完成图形绘制
  else if (
    store.currentTool === 'shape' &&
    isDrawingShape.value &&
    shapeStartPos.value &&
    currentShapeType.value &&
    e
  ) {
    const width = x - shapeStartPos.value.x
    const height = y - shapeStartPos.value.y

    // 防止点击误触（如果拖拽距离太小，就生成固定大小的图形）
    const minSize = 20
    const isClick = Math.abs(width) < minSize && Math.abs(height) < minSize

    let shape

    // 线条和箭头
    if (currentShapeType.value === 'line' || currentShapeType.value === 'arrow') {
      if (isClick) {
        // 如果是点击，生成一个默认长度的线条
        shape = {
          id: uuidv4(),
          type: currentShapeType.value,
          x1: shapeStartPos.value.x,
          y1: shapeStartPos.value.y,
          x2: shapeStartPos.value.x + 100,
          y2: shapeStartPos.value.y,
          color: store.currentColor,
          strokeWidth: store.strokeWidth,
          createdAt: Date.now(),
          createdBy: collaborationStore.currentUserId || 'local-user',
        }
      } else {
        shape = {
          id: uuidv4(),
          type: currentShapeType.value,
          x1: shapeStartPos.value.x,
          y1: shapeStartPos.value.y,
          x2: x,
          y2: y,
          color: store.currentColor,
          strokeWidth: store.strokeWidth,
          createdAt: Date.now(),
          createdBy: collaborationStore.currentUserId || 'local-user',
        }
      }
    }
    // 三角形特殊处理
    else if (currentShapeType.value === 'triangle') {
      if (isClick) {
        // 点击：在点击位置生成一个默认大小的正三角形（朝上）
        shape = {
          id: uuidv4(),
          type: 'triangle',
          x: shapeStartPos.value.x - 50,
          y: shapeStartPos.value.y - 40,
          width: 100,
          height: 80,
          rotation: 0,
          color: store.currentColor,
          strokeWidth: store.strokeWidth,
          fill: 'transparent',
          createdAt: Date.now(),
          createdBy: collaborationStore.currentUserId || 'local-user',
        }
      } else {
        // 拖拽：宽度和高度都取绝对值，根据方向设置旋转
        shape = {
          id: uuidv4(),
          type: 'triangle',
          x: shapeStartPos.value.x,
          y: shapeStartPos.value.y,
          width: Math.abs(width),
          height: Math.abs(height),
          rotation: height < 0 ? 180 : 0, // 从下往上就旋转180度
          color: store.currentColor,
          strokeWidth: store.strokeWidth,
          fill: 'transparent',
          createdAt: Date.now(),
          createdBy: collaborationStore.currentUserId || 'local-user',
        }
      }
    }
    // 其他图形（矩形、圆形、星形、菱形等）
    else {
      const finalWidth = isClick ? 100 : Math.abs(width)
      const finalHeight = isClick
        ? currentShapeType.value === 'circle'
          ? 100
          : 80
        : Math.abs(height)
      const finalX = width < 0 ? x : shapeStartPos.value.x
      const finalY = height < 0 ? y : shapeStartPos.value.y

      shape = {
        id: uuidv4(),
        type: currentShapeType.value,
        x: finalX,
        y: finalY,
        width: finalWidth,
        height: finalHeight,
        color: store.currentColor,
        strokeWidth: store.strokeWidth,
        fill: 'transparent',
        rotation: 0,
        createdAt: Date.now(),
        createdBy: collaborationStore.currentUserId || 'local-user',
      }
    }

    // 添加到本地
    store.addElement(shape)

    // 同步到其他用户
    collaborationStore.sendOperation({
      type: 'add',
      element: shape,
    })

    // 重置图形绘制状态
    isDrawingShape.value = false
    shapeStartPos.value = null
    currentShapeType.value = null

    // 切换回选择工具
    store.currentTool = 'select'

    drawElements()
    return
  }

  // 画笔和橡皮擦
  if (isDrawing.value) {
    if (store.currentTool === 'pen' && currentPoints.value.length > 1) {
      const newElement = {
        id: currentPathId.value,
        type: 'pen' as const,
        points: [...currentPoints.value],
        color: store.currentColor,
        strokeWidth: store.strokeWidth,
        createdAt: Date.now(),
        createdBy: collaborationStore.currentUserId || 'local-user',
      }

      // 添加到本地 store
      store.addElement(newElement)

      // 发送到其他用户
      collaborationStore.sendOperation({
        type: 'add',
        element: newElement,
      })
    } else if (store.currentTool === 'eraser' && currentPoints.value.length > 1) {
      const elementsToDelete = findElementsInEraserPath(currentPoints.value)
      if (elementsToDelete.length > 0) {
        // 本地删除
        store.batchDeleteElements(elementsToDelete)

        // 发送到其他用户
        collaborationStore.sendOperation({
          type: 'batchDelete',
          ids: elementsToDelete,
        })

        // 同时从选中状态中移除
        elementsToDelete.forEach((id) => selectedElements.value.delete(id))
      }
    }

    // 重置绘图状态
    isDrawing.value = false
    currentPoints.value = []
    currentPathId.value = ''
    erasedElementIds.value.clear()

    // 恢复画布状态（包括合成模式）
    if (ctx) {
      ctx.restore()
    }

    nextTick(() => {
      drawElements()
    })
  }
}

// 鼠标离开
const handleMouseLeave = () => {
  if (isDrawing.value) {
    handleMouseUp()
  }

  if (isDrawingShape.value) {
    // 取消图形绘制
    isDrawingShape.value = false
    shapeStartPos.value = null
    currentShapeType.value = null
    store.currentTool = 'select'
    drawElements()
  }

  if (isSelecting.value) {
    isSelecting.value = false
    selectionStart.value = null
    selectionEnd.value = null
    drawElements()
  }
}

// 键盘事件 - 快捷键
const handleKeyDown = (e: KeyboardEvent) => {
  // 删除 Delete / Backspace
  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElements.value.size > 0) {
    const idsToDelete = Array.from(selectedElements.value)

    // 本地删除
    store.batchDeleteElements(idsToDelete)

    // 发送到其他用户
    collaborationStore.sendOperation({
      type: 'batchDelete',
      ids: idsToDelete,
    })

    selectedElements.value.clear()
    drawElements()
    e.preventDefault()
  }

  // 复制 Ctrl+C
  if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
    if (selectedElements.value.size > 0) {
      // 获取选中的元素
      const selected = Array.from(selectedElements.value)
        .map((id) => store.elements.find((el) => el.id === id))
        .filter((el) => el !== undefined)

      // 深拷贝到剪贴板
      clipboard.value = JSON.parse(JSON.stringify(selected))
      console.log('📋 复制了', clipboard.value.length, '个元素')
    }
    e.preventDefault()
  }

  // 剪切 Ctrl+X
  if ((e.ctrlKey || e.metaKey) && e.key === 'x') {
    if (selectedElements.value.size > 0) {
      // 先复制
      const selected = Array.from(selectedElements.value)
        .map((id) => store.elements.find((el) => el.id === id))
        .filter((el) => el !== undefined)
      clipboard.value = JSON.parse(JSON.stringify(selected))

      // 再删除
      const idsToDelete = Array.from(selectedElements.value)
      store.batchDeleteElements(idsToDelete)

      // 同步到其他用户
      collaborationStore.sendOperation({
        type: 'batchDelete',
        ids: idsToDelete,
      })

      selectedElements.value.clear()
      drawElements()
      console.log('✂️ 剪切了', clipboard.value.length, '个元素')
    }
    e.preventDefault()
  }

  // 粘贴 Ctrl+V
  if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
    if (clipboard.value.length > 0) {
      // 获取鼠标位置或画布中心
      const rect = canvasRef.value!.getBoundingClientRect()
      const mouseX = e.clientX ? e.clientX - rect.left : width.value / 2
      const mouseY = e.clientY ? e.clientY - rect.top : height.value / 2

      // 计算剪贴板中元素的中心点
      const elements = clipboard.value
      if (elements.length === 0) return

      // 计算整体中心
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
      elements.forEach((el: any) => {
        if (el.type === 'pen' && el.points) {
          // 笔迹元素
          el.points.forEach((p: number[]) => {
            minX = Math.min(minX, p[0])
            minY = Math.min(minY, p[1])
            maxX = Math.max(maxX, p[0])
            maxY = Math.max(maxY, p[1])
          })
        } else {
          // 图形元素
          minX = Math.min(minX, el.x)
          minY = Math.min(minY, el.y)
          maxX = Math.max(maxX, el.x + (el.width || 0))
          maxY = Math.max(maxY, el.y + (el.height || 0))
        }
      })

      const centerX = (minX + maxX) / 2
      const centerY = (minY + maxY) / 2

      // ===== 新增：记录上一次粘贴的位置偏移 =====
      if (!window.__lastPasteOffset) {
        window.__lastPasteOffset = { x: 0, y: 0 }
      }

      // 计算本次粘贴的偏移量
      // 如果有鼠标位置，以鼠标为中心；否则在上一次粘贴的基础上继续偏移
      let offsetX, offsetY

      if (e.clientX) {
        // 有鼠标位置，以鼠标为中心
        offsetX = mouseX - centerX
        offsetY = mouseY - centerY
        // 重置累计偏移
        window.__lastPasteOffset = { x: 0, y: 0 }
      } else {
        // 无鼠标位置（快捷键触发），在上一次粘贴的基础上继续偏移
        window.__lastPasteOffset.x += 30
        window.__lastPasteOffset.y += 30
        offsetX = window.__lastPasteOffset.x
        offsetY = window.__lastPasteOffset.y
      }

      // 创建新元素（深拷贝并偏移位置）
      const newElements = clipboard.value.map((el: any) => {
        const newEl = JSON.parse(JSON.stringify(el))
        newEl.id = uuidv4()
        newEl.createdAt = Date.now()

        if (newEl.type === 'pen' && newEl.points) {
          // 偏移笔迹点
          newEl.points = newEl.points.map((p: number[]) => [p[0] + offsetX, p[1] + offsetY, p[2]])
        } else {
          // 偏移图形
          newEl.x += offsetX
          newEl.y += offsetY
        }
        return newEl
      })

      // 批量添加到 store
      newElements.forEach((el: any) => {
        store.addElement(el)
        collaborationStore.sendOperation({ type: 'add', element: el })
      })

      // 选中新粘贴的元素
      selectedElements.value = new Set(newElements.map((el: any) => el.id))

      drawElements()
      console.log('📌 粘贴了', newElements.length, '个元素', '偏移:', offsetX, offsetY)
    }
    e.preventDefault()
  }

  // 快速复制 Ctrl+D
  if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
    if (selectedElements.value.size > 0) {
      // 获取选中的元素
      const selected = Array.from(selectedElements.value)
        .map((id) => store.elements.find((el) => el.id === id))
        .filter((el) => el !== undefined)

      // 创建偏移副本（向右下偏移20像素）
      const newElements = selected.map((el: any) => {
        const newEl = JSON.parse(JSON.stringify(el))
        newEl.id = uuidv4()
        newEl.createdAt = Date.now()

        if (newEl.type === 'pen' && newEl.points) {
          newEl.points = newEl.points.map((p: number[]) => [p[0] + 20, p[1] + 20, p[2]])
        } else {
          newEl.x += 20
          newEl.y += 20
        }
        return newEl
      })

      // 批量添加到 store
      newElements.forEach((el: any) => {
        store.addElement(el)
        collaborationStore.sendOperation({ type: 'add', element: el })
      })

      // 选中新复制的元素
      selectedElements.value = new Set(newElements.map((el: any) => el.id))

      drawElements()
      console.log('🔁 快速复制了', newElements.length, '个元素')
    }
    e.preventDefault()
  }

  // 撤销 Ctrl+Z
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
    store.undo()
    collaborationStore.sendOperation({ type: 'undo' })
    nextTick(() => drawElements())
    e.preventDefault()
  }

  // 重做 Ctrl+Y
  if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
    store.redo()
    collaborationStore.sendOperation({ type: 'redo' })
    nextTick(() => drawElements())
    e.preventDefault()
  }

  // 全选 Ctrl+A
  if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
    e.preventDefault()
    const allElementIds = store.elements.map((el) => el.id)
    selectedElements.value = new Set(allElementIds)
    drawElements()
  }

  // Esc取消选择/取消图形绘制
  if (e.key === 'Escape') {
    if (isDrawingShape.value) {
      isDrawingShape.value = false
      shapeStartPos.value = null
      currentShapeType.value = null
      store.currentTool = 'select'
    }
    isSelecting.value = false
    selectionStart.value = null
    selectionEnd.value = null
    isDraggingSelected.value = false
    selectedElements.value.clear()
    drawElements()
    e.preventDefault()
  }
}

// 监听store变化
watch(
  () => store.elements,
  () => {
    nextTick(() => drawElements())
  },
  { deep: true },
)

// 监听工具变化
watch(
  () => store.currentTool,
  (newTool) => {
    if (isDrawing.value) {
      handleMouseUp()
    }
    if (isDrawingShape.value && newTool !== 'shape') {
      isDrawingShape.value = false
      shapeStartPos.value = null
      currentShapeType.value = null
    }
    if (newTool !== 'select') {
      selectedElements.value.clear()
      isSelecting.value = false
      selectionStart.value = null
      selectionEnd.value = null
      drawElements()
    }
  },
)

// 生命周期
onMounted(() => {
  if (canvasRef.value) {
    ctx = canvasRef.value.getContext('2d')
    if (ctx) {
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }

    const handleResize = () => {
      if (!props.width) {
        width.value = window.innerWidth - 48
      }
      if (!props.height) {
        height.value = window.innerHeight - 120
      }
      nextTick(() => drawElements())
    }

    // 监听来自 Toolbar 的图形插入事件
    const handleInsertShape = (event: CustomEvent) => {
      const { type } = event.detail
      insertShape(type)
    }

    window.addEventListener('resize', handleResize)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('insert-shape', handleInsertShape as EventListener)

    collaborationStore.setOnRemoteOperation(() => {
      nextTick(() => drawElements())
    })

    drawElements()

    onUnmounted(() => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('insert-shape', handleInsertShape as EventListener)
    })
  }
})
</script>

<style scoped>
.whiteboard-container {
  position: relative;
  width: 100%;
  height: 100%;
  background: white;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.whiteboard-canvas {
  display: block;
  width: 100%;
  height: 100%;
  background: white;
  cursor: crosshair;
  touch-action: none;
}

.whiteboard-canvas.eraser-mode {
  cursor:
    url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="%23666" opacity="0.5"/></svg>')
      12 12,
    auto;
}

.whiteboard-canvas.select-mode {
  cursor: default;
}

.whiteboard-canvas.select-mode:active {
  cursor: grabbing;
}

.whiteboard-canvas.shape-mode {
  cursor: crosshair;
}
</style>
