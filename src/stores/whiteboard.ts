import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { WhiteboardElement } from '@/types'

// 改进的深拷贝工具函数（支持更多类型）
const deepClone = <T>(data: T): T => {
  if (data === null || typeof data !== 'object') {
    return data
  }

  if (data instanceof Array) {
    return data.map((item) => deepClone(item)) as unknown as T
  }

  if (data instanceof Object) {
    const clonedObj = {} as Record<string, any>
    for (const key in data) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        clonedObj[key] = deepClone((data as Record<string, any>)[key])
      }
    }
    return clonedObj as T
  }

  return data
}

// 最大历史记录条数
const MAX_HISTORY_LENGTH = 50

export const useWhiteboardStore = defineStore('whiteboard', () => {
  // 存储所有白板元素
  const elements = ref<WhiteboardElement[]>([])

  // 当前选中的工具
  const currentTool = ref<'pen' | 'eraser' | 'select' | 'shape'>('pen')

  // 当前颜色
  const currentColor = ref('#000000')

  // 画笔粗细
  const strokeWidth = ref(4)

  // 历史记录（初始为空）
  const history = ref<WhiteboardElement[][]>([])

  // 当前历史位置（-1表示没有历史记录）
  const historyIndex = ref(-1)

  // 是否可撤销
  const canUndo = computed(() => historyIndex.value > 0)

  // 是否可重做
  const canRedo = computed(() => historyIndex.value < history.value.length - 1)

  // 保存历史记录的通用方法
  const addHistoryRecord = (state: WhiteboardElement[]) => {
    if (!state) return

    // 删除当前位置之后的历史
    history.value = history.value.slice(0, historyIndex.value + 1)
    // 添加新记录（深拷贝）
    history.value.push(deepClone(state))
    // 限制最大长度
    if (history.value.length > MAX_HISTORY_LENGTH) {
      history.value.shift()
    }
    // 更新当前索引
    historyIndex.value = history.value.length - 1

    // 调试用（可选）
    console.log('历史记录长度:', history.value.length, '当前索引:', historyIndex.value)
  }

  // 初始化历史记录（首次添加元素时）
  const initHistory = () => {
    if (history.value.length === 0) {
      history.value.push(deepClone(elements.value))
      historyIndex.value = 0
    }
  }

  // 添加元素
  const addElement = (element: WhiteboardElement) => {
    initHistory()
    elements.value.push(element)
    addHistoryRecord(elements.value)
  }

  // 撤销
  const undo = () => {
    if (canUndo.value) {
      historyIndex.value--
      // 深拷贝恢复状态
      elements.value = deepClone(history.value[historyIndex.value])
      console.log('撤销到索引:', historyIndex.value)
    }
  }

  // 重做
  const redo = () => {
    if (canRedo.value) {
      historyIndex.value++
      // 深拷贝恢复状态
      elements.value = deepClone(history.value[historyIndex.value])
      console.log('重做到索引:', historyIndex.value)
    }
  }

  // 更新单个元素（生成历史记录）
  const updateElement = (id: string, updates: Partial<WhiteboardElement>) => {
    const index = elements.value.findIndex((el) => el.id === id)
    if (index !== -1) {
      // 保存更新前的状态
      addHistoryRecord(elements.value)
      elements.value[index] = { ...elements.value[index], ...updates }
    }
  }

  // 批量更新元素（用于拖动完成后的最终更新，生成一次历史记录）
  const batchUpdateElements = (updates: Array<{ id: string; points: number[][] }>) => {
    if (updates.length === 0) return

    // 保存更新前的状态到历史记录（只保存一次）
    addHistoryRecord(elements.value)

    updates.forEach(({ id, points }) => {
      const index = elements.value.findIndex((el) => el.id === id)
      if (index !== -1) {
        elements.value[index].points = points
      }
    })
  }

  // 删除单个元素
  const deleteElement = (id: string) => {
    // 保存删除前的状态
    addHistoryRecord(elements.value)
    elements.value = elements.value.filter((el) => el.id !== id)
  }

  // 批量删除元素
  const batchDeleteElements = (ids: string[]) => {
    if (ids.length === 0) return
    // 保存删除前的状态
    addHistoryRecord(elements.value)
    elements.value = elements.value.filter((el) => !ids.includes(el.id))
  }

  // 清空白板
  const clearBoard = () => {
    // 保存清空前的状态
    addHistoryRecord(elements.value)
    elements.value = []
  }

  // 重置工具状态
  const resetToolState = () => {
    currentTool.value = 'pen'
    // 清空临时状态
  }

  return {
    elements,
    currentTool,
    currentColor,
    strokeWidth,
    addElement,
    updateElement,
    batchUpdateElements,
    deleteElement,
    batchDeleteElements,
    clearBoard,
    undo,
    redo,
    canUndo,
    canRedo,
    resetToolState,
    historyIndex,
  }
})
