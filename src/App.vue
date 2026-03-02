<template>
  <div class="app-container">
    <header class="app-header">
      <div class="header-left">
        <h1 class="app-title">
          <span class="title-icon">🎨</span>
          AI 在线白板
        </h1>
        <!-- 添加协作状态组件 -->
        <CollaborationStatus />
      </div>
      <div class="header-right">
        <div class="user-info">
          <span class="user-avatar">👤</span>
          <span class="user-name">{{ currentUserName }}</span>
        </div>
      </div>
    </header>

    <Toolbar />
    <!-- 白板主区域 -->
    <main class="app-main">
      <WhiteBoard />
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, computed, watch } from 'vue'
import WhiteBoard from '@/components/whiteboard/WhiteBoard.vue'
import Toolbar from '@/components/whiteboard/Toolbar.vue'
import CollaborationStatus from '@/components/collaboration/CollaborationStatus.vue'
import { useCollaborationStore } from '@/stores/collaboration'

const collaborationStore = useCollaborationStore()

const currentUserName = computed(() => {
  console.log('计算 currentUserName:', {
    localUser: collaborationStore.localUser,
    currentUser: collaborationStore.currentUser,
    users: collaborationStore.users.map((u) => ({ id: u.socketId, name: u.userName })),
  })
  return collaborationStore.currentUser?.userName || '访客'
})

// 监听 store 变化
watch(
  () => collaborationStore.localUser,
  (newVal) => {
    console.log('localUser 变化:', newVal)
  },
  { deep: true, immediate: true },
)

watch(
  () => collaborationStore.currentUser,
  (newVal) => {
    console.log('currentUser 变化:', newVal)
  },
  { deep: true, immediate: true },
)

watch(
  () => collaborationStore.users,
  (newVal) => {
    console.log(
      'users 列表变化:',
      newVal.map((u) => ({ id: u.socketId, name: u.userName })),
    )
  },
  { deep: true },
)

onMounted(() => {
  console.log('App mounted, 开始连接服务器')
  collaborationStore.connect()
})
</script>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body {
  width: 100%;
  height: 100%;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

#app {
  width: 100%;
  height: 100%;
}

.app-container {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(10px);
}

.app-header {
  height: 64px;
  padding: 0 24px;
  background: white;
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.header-left {
  display: flex;
  align-items: center;
}

.app-title {
  font-size: 20px;
  font-weight: 600;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  display: flex;
  align-items: center;
  gap: 8px;
}

.title-icon {
  font-size: 24px;
  -webkit-text-fill-color: initial;
  background: none;
}

.header-right {
  display: flex;
  align-items: center;
}

.user-info {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: #f5f5f5;
  border-radius: 20px;
  cursor: pointer;
  transition: background 0.3s;
}

.user-info:hover {
  background: #eeeeee;
}

.user-avatar {
  font-size: 18px;
}

.user-name {
  font-size: 14px;
  color: #333;
}

.app-main {
  flex: 1;
  padding: 20px;
  background: #f8f9fa;
  overflow: hidden;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 20px;
}
</style>
