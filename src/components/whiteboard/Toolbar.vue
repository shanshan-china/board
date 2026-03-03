<template>
  <div class="toolbar">
    <div class="tool-group">
      <button
        class="tool-btn"
        :class="{ active: store.currentTool === 'pen' }"
        @click="store.currentTool = 'pen'"
        title="画笔 (P)"
      >
        ✏️
      </button>
      <button
        class="tool-btn"
        :class="{ active: store.currentTool === 'eraser' }"
        @click="store.currentTool = 'eraser'"
        title="橡皮擦 (E)"
      >
        🧽
      </button>
      <button
        class="tool-btn"
        :class="{ active: store.currentTool === 'select' }"
        @click="store.currentTool = 'select'"
        title="选择 (V / Esc)"
      >
        👆
      </button>
    </div>

    <div class="tool-group shapes-group">
      <button
        class="tool-btn shapes-btn"
        @click="toggleShapesMenu"
        :class="{ active: showShapesMenu }"
        title="插入图形"
      >
        🔶 图形
        <span class="arrow">▼</span>
      </button>

      <!-- 下拉面板 -->
      <div v-if="showShapesMenu" class="shapes-panel">
        <div class="shapes-grid">
          <button
            v-for="shape in shapes"
            :key="shape.type"
            class="shape-btn"
            @click="insertShape(shape.type)"
            :title="shape.name"
          >
            <span v-html="shape.icon"></span>
          </button>
        </div>
      </div>
    </div>

    <!-- 点击外部关闭下拉菜单 -->
    <div v-if="showShapesMenu" class="overlay" @click="showShapesMenu = false"></div>

    <div class="tool-group">
      <input
        type="color"
        :value="store.currentColor"
        @input="store.currentColor = ($event.target as HTMLInputElement).value"
        title="颜色"
      />
    </div>

    <div class="tool-group">
      <input
        type="range"
        min="1"
        max="20"
        :value="store.strokeWidth"
        @input="store.strokeWidth = Number(($event.target as HTMLInputElement).value)"
        title="画笔粗细"
      />
      <span class="stroke-value">{{ store.strokeWidth }}px</span>
    </div>

    <div class="tool-group">
      <button class="tool-btn" @click="handleClear" title="清空白板 (Ctrl+Shift+Del)">🗑️</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useWhiteboardStore } from '@/stores/whiteboard'
import { storeToRefs } from 'pinia'
// 导入 ElementType 而不是 ShapeType
import type { ElementType } from '@/types'

const store = useWhiteboardStore()
const { currentTool, currentColor, strokeWidth } = storeToRefs(store)

// 图形库菜单状态
const showShapesMenu = ref(false)

// 图形列表 - 使用 ElementType 中定义的图形类型
const shapes = [
  { type: 'rectangle' as ElementType, name: '矩形', icon: '□' },
  { type: 'circle' as ElementType, name: '圆形', icon: '○' },
  { type: 'triangle' as ElementType, name: '三角形', icon: '△' },
  { type: 'arrow' as ElementType, name: '箭头', icon: '➡' },
  { type: 'line' as ElementType, name: '直线', icon: '📏' },
  { type: 'star' as ElementType, name: '星形', icon: '⭐' },
  { type: 'diamond' as ElementType, name: '菱形', icon: '◇' },
]

const toggleShapesMenu = () => {
  showShapesMenu.value = !showShapesMenu.value
}

// 插入图形
const insertShape = (type: ElementType) => {
  console.log('插入图形:', type)

  // 触发自定义事件，让父组件处理图形插入
  // 方式1：通过事件总线（需要安装 mitt 或类似库）
  // 方式2：通过 store 方法
  // 方式3：通过 ref 调用子组件方法（需要 WhiteBoard 暴露方法）

  // 这里我们先通过 store 设置当前工具为选择模式
  // 实际的图形插入逻辑由 WhiteBoard 组件通过事件监听处理
  store.currentTool = 'select'

  // 触发一个自定义事件（需要在 App.vue 或父组件监听）
  const event = new CustomEvent('insert-shape', { detail: { type } })
  window.dispatchEvent(event)

  showShapesMenu.value = false
}

const handleClear = () => {
  if (confirm('确定要清空白板吗？')) {
    store.clearBoard()
  }
}
</script>

<style scoped>
.toolbar {
  display: flex;
  gap: 12px;
  padding: 12px 16px;
  background: white;
  border-bottom: 1px solid #eee;
  flex-wrap: wrap;
  position: relative;
  z-index: 100;
}

.tool-group {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 0 8px;
  border-right: 1px solid #eee;
}

.tool-group:last-child {
  border-right: none;
}

.tool-btn {
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 8px;
  background: transparent;
  font-size: 18px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.tool-btn:hover {
  background: #f0f0f0;
}

.tool-btn.active {
  background: #e3f2fd;
  color: #1976d2;
}

input[type='color'] {
  width: 36px;
  height: 36px;
  border: 1px solid #ddd;
  border-radius: 8px;
  cursor: pointer;
  padding: 2px;
}

input[type='range'] {
  width: 100px;
  cursor: pointer;
}

.stroke-value {
  font-size: 12px;
  color: #666;
  min-width: 40px;
}

/* 图形库相关样式 */
.shapes-group {
  position: relative;
}

.shapes-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  width: auto;
  padding: 0 12px;
}

.arrow {
  font-size: 10px;
  opacity: 0.7;
}

.shapes-panel {
  position: absolute;
  top: 100%;
  left: 0;
  margin-top: 8px;
  background: white;
  border-radius: 8px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  padding: 12px;
  z-index: 1001;
  min-width: 200px;
}

.shapes-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.shape-btn {
  width: 40px;
  height: 40px;
  border: 1px solid #eee;
  border-radius: 6px;
  background: white;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.shape-btn:hover {
  background: #f0f0f0;
  border-color: #2196f3;
  transform: scale(1.05);
}

.overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: transparent;
  z-index: 1000;
}
</style>
