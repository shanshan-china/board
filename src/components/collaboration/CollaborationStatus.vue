<template>
  <div class="collaboration-status">
    <!-- 连接状态 -->
    <div class="connection-status" :class="{ connected: isConnected }">
      <span class="status-dot"></span>
      <span>{{ isConnected ? '已连接' : '未连接' }}</span>
    </div>

    <!-- 房间信息 -->
    <div class="room-info" v-if="isConnected">
      <span class="room-label">房间:</span>
      <input
        v-model="roomIdInput"
        @keyup.enter="changeRoom"
        class="room-input"
        placeholder="房间号"
      />
      <button @click="changeRoom" class="room-btn">切换</button>
    </div>

    <!-- 在线用户 -->
    <div class="online-users" v-if="users.length > 0">
      <span class="users-label">在线 ({{ users.length }})：</span>
      <div class="user-avatars">
        <div
          v-for="user in users"
          :key="user.socketId"
          class="user-avatar"
          :style="{ backgroundColor: user.color }"
          :title="`${user.userName}${user.socketId === currentUserId ? ' (我)' : ''}`"
        >
          {{ user.userName.charAt(0) }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useCollaborationStore } from '@/stores/collaboration'

const collaborationStore = useCollaborationStore()
const { isConnected, users, currentUserId, roomId } = storeToRefs(collaborationStore)
const roomIdInput = ref(roomId.value)

const changeRoom = () => {
  if (roomIdInput.value.trim()) {
    collaborationStore.joinRoom(roomIdInput.value.trim())
  }
}
</script>

<style scoped>
.collaboration-status {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 8px 16px;
  background: white;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  font-size: 14px;
  margin-left: 20px;
}

.connection-status {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #999;
}

.connection-status.connected {
  color: #4caf50;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.room-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.room-label {
  color: #666;
}

.room-input {
  width: 100px;
  padding: 4px 8px;
  border: 1px solid #ddd;
  border-radius: 4px;
  font-size: 13px;
}

.room-input:focus {
  outline: none;
  border-color: #2196f3;
}

.room-btn {
  padding: 4px 12px;
  background: #2196f3;
  color: white;
  border: none;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
}

.room-btn:hover {
  background: #1976d2;
}

.online-users {
  display: flex;
  align-items: center;
  gap: 8px;
}

.users-label {
  color: #666;
}

.user-avatars {
  display: flex;
  gap: 4px;
}

.user-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  font-size: 14px;
  font-weight: bold;
  cursor: help;
}
</style>
