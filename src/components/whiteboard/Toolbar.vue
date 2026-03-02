<template>
  <div class="toolbar">
    <div class="tool-group">
      <button
        class="tool-btn"
        :class="{ active: store.currentTool === 'pen' }"
        @click="store.currentTool = 'pen'"
        title="画笔"
      >
        ✏️
      </button>
      <button
        class="tool-btn"
        :class="{ active: store.currentTool === 'eraser' }"
        @click="store.currentTool = 'eraser'"
        title="橡皮擦"
      >
        🧽
      </button>
      <button
        class="tool-btn"
        :class="{ active: store.currentTool === 'select' }"
        @click="store.currentTool = 'select'"
        title="选择"
      >
        👆
      </button>
    </div>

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
      <button class="tool-btn" @click="handleClear" title="清空白板">🗑️</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useWhiteboardStore } from '@/stores/whiteboard'

const store = useWhiteboardStore()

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
</style>
