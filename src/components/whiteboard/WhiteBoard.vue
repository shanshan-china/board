<template>
  <div class="whiteboard-container">
    <canvas
      ref="canvasRef"
      class="whiteboard-canvas"
      :class="{
        'eraser-mode': store.currentTool === 'eraser',
        'select-mode': store.currentTool === 'select',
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
import { isPointNearPath, isPointInRect, getPathBounds, rectIntersect } from '@/types'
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

// 绘制所有已保存的元素
const drawElements = () => {
  if (!ctx) return

  ctx.clearRect(0, 0, width.value, height.value)

  // 绘制所有笔元素
  store.elements.forEach((element) => {
    if (element.type === 'pen' && element.points) {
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
    if (selectedElements.value.has(element.id) && element.type === 'pen' && element.points) {
      const bounds = getPathBounds(element.points)
      ctx.strokeRect(bounds.x - 5, bounds.y - 5, bounds.width + 10, bounds.height + 10)
    }
  })

  ctx.restore()
}

// 查找点击点下的元素
const findElementAtPoint = (x: number, y: number): string | null => {
  for (let i = store.elements.length - 1; i >= 0; i--) {
    const element = store.elements[i]
    if (element.type === 'pen' && element.points) {
      const bounds = getPathBounds(element.points)
      bounds.x -= 10
      bounds.y -= 10
      bounds.width += 20
      bounds.height += 20

      if (isPointInRect({ x, y }, bounds)) {
        return element.id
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
      const bounds = getPathBounds(element.points)
      if (rectIntersect(rect, bounds)) {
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
    if (element.type === 'pen' && element.points && !erasedElementIds.value.has(element.id)) {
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
      for (const p of points) {
        if (p.length >= 2 && isPointNearPath({ x: p[0], y: p[1] }, element.points, threshold)) {
          erasedIds.add(element.id)
          break
        }
      }
    }
  })

  return Array.from(erasedIds)
}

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
          if (element && element.type === 'pen' && element.points) {
            originalElementPositions.value.set(id, {
              points: element.points.map((p) => [...p]),
            })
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

  // 画笔或橡皮擦
  if (store.currentTool === 'pen' || store.currentTool === 'eraser') {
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

        if (element && element.type === 'pen' && original) {
          element.points = original.points.map((p) => [p[0] + dx, p[1] + dy, p[2]])
        }
      })

      drawElements()
      return
    }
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

  // 选择工具
  if (store.currentTool === 'select') {
    if (isDraggingSelected.value) {
      // 完成拖动，批量更新到store
      const updates = Array.from(selectedElements.value).map((id) => {
        const element = store.elements.find((el) => el.id === id)
        return { id, points: element?.points || [] }
      })

      // 本地批量更新
      store.batchUpdateElements(updates)

      // ✨ 优化：使用批量发送替代循环发送
      if (updates.length > 0) {
        collaborationStore.sendBatchUpdate(updates)
      }
    } else if (isSelecting.value && selectionStart.value && selectionEnd.value) {
      // 框选完成，选中元素已经在mousemove中处理
      // 这里不需要额外操作，只需要重置状态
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
        createdBy: collaborationStore.currentUserId || 'local-user', // 使用真实的用户ID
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

  if (isSelecting.value) {
    isSelecting.value = false
    selectionStart.value = null
    selectionEnd.value = null
    drawElements()
  }
}

// 键盘事件
const handleKeyDown = (e: KeyboardEvent) => {
  // 删除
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

  // 撤销
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
    // 本地执行撤销
    store.undo()

    // 发送撤销操作到协作服务
    collaborationStore.sendOperation({
      type: 'undo',
    })

    nextTick(() => drawElements())
    e.preventDefault()
  }

  // 重做
  if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
    // 本地执行重做
    store.redo()

    // 发送重做操作到协作服务
    collaborationStore.sendOperation({
      type: 'redo',
    })

    nextTick(() => drawElements())
    e.preventDefault()
  }

  // 全选
  if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
    e.preventDefault()
    const allElementIds = store.elements.map((el) => el.id)
    selectedElements.value = new Set(allElementIds)
    drawElements()
  }

  // Esc取消选择
  if (e.key === 'Escape') {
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

    window.addEventListener('resize', handleResize)
    window.addEventListener('keydown', handleKeyDown)

    // ✨ 使用 setOnRemoteOperation 替代 $onAction
    collaborationStore.setOnRemoteOperation(() => {
      nextTick(() => drawElements())
    })

    drawElements()

    onUnmounted(() => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('keydown', handleKeyDown)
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
</style>
