// src/stores/collaboration.ts
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { io, Socket } from 'socket.io-client'
import { useWhiteboardStore } from './whiteboard'

interface RemoteUser {
  socketId: string
  userId: string
  userName: string
  color: string
  cursor?: { x: number; y: number }
}

// 本地用户信息接口
interface LocalUserInfo {
  userName: string
  color: string
}

// 操作类型定义
interface WhiteboardOperation {
  type: 'add' | 'update' | 'delete' | 'batchDelete' | 'batchUpdate' | 'undo' | 'redo'
  element?: any
  elements?: any[]
  id?: string
  ids?: string[]
  updates?: any
  batchUpdates?: Array<{ id: string; points: number[][] }>
}

export const useCollaborationStore = defineStore('collaboration', () => {
  const socket = ref<Socket | null>(null)
  const isConnected = ref(false)
  const roomId = ref('default-room')
  const users = ref<RemoteUser[]>([])
  const currentUserId = ref('')

  // 添加本地用户信息
  const localUser = ref<LocalUserInfo>({
    userName: '',
    color: '',
  })

  // 添加重绘回调函数
  const onRemoteOperationCallback = ref<(() => void) | null>(null)

  const whiteboardStore = useWhiteboardStore()

  // ===== 生成标签页唯一ID =====
  const generateTabId = (): string => {
    let tabId = sessionStorage.getItem('tabId')
    if (!tabId) {
      tabId = Math.random().toString(36).substring(2, 9)
      sessionStorage.setItem('tabId', tabId)
    }
    return tabId
  }

  // ===== 生成随机用户名（基于标签页ID确保唯一）=====
  const generateRandomName = (tabId: string): string => {
    const names = ['小画家', '设计师', '创意者', '艺术家', '梦想家', '思考者']

    // 使用标签页ID作为种子
    let hash = 0
    for (let i = 0; i < tabId.length; i++) {
      hash = (hash << 5) - hash + tabId.charCodeAt(i)
      hash |= 0
    }

    const adjIndex = Math.abs(hash) % names.length
    const num = Math.abs(hash >> 4) % 1000

    const adj = names[adjIndex]
    return `${adj}${num}`
  }

  // ===== 生成随机颜色（基于标签页ID）=====
  const generateRandomColor = (tabId: string): string => {
    const colors = [
      '#FF6B6B',
      '#4ECDC4',
      '#45B7D1',
      '#96CEB4',
      '#FFE194',
      '#B19CD9',
      '#FF9F1C',
      '#2EC4B6',
    ]

    let hash = 0
    for (let i = 0; i < tabId.length; i++) {
      hash = (hash << 5) - hash + tabId.charCodeAt(i)
      hash |= 0
    }

    const colorIndex = Math.abs(hash) % colors.length
    return colors[colorIndex]
  }

  // ===== 初始化本地用户信息 =====
  const initLocalUser = () => {
    // 为每个标签页生成唯一ID（存储在 sessionStorage，标签页关闭就消失）
    const tabId = generateTabId()

    // 使用 tabId 作为 key 的一部分，这样不同标签页可以有不同的用户名
    const storageKey = `userInfo_${tabId}`

    // 尝试从 localStorage 读取（用 tabId 区分）
    const savedUserInfo = localStorage.getItem(storageKey)

    if (savedUserInfo) {
      // 如果这个标签页之前保存过信息，就使用它
      const parsed = JSON.parse(savedUserInfo)
      localUser.value = {
        userName: parsed.userName,
        color: parsed.color,
      }
    } else {
      // 新标签页，生成新的用户信息
      localUser.value = {
        userName: generateRandomName(tabId),
        color: generateRandomColor(tabId),
      }

      // 保存到 localStorage（用 tabId 作为 key）
      localStorage.setItem(storageKey, JSON.stringify(localUser.value))
    }

    console.log('✅ 初始化本地用户:', localUser.value, 'tabId:', tabId)
  }
  // 立即执行初始化（在 store 创建时就执行，确保组件拿到数据）
  initLocalUser()

  // ===== 获取当前用户信息的计算属性 =====
  const currentUser = computed(() => {
    // 优先返回本地用户信息（确保显示的是自己设置的名字）
    if (localUser.value.userName) {
      return {
        socketId: currentUserId.value,
        userId: currentUserId.value,
        userName: localUser.value.userName,
        color: localUser.value.color,
        cursor: undefined,
      }
    }

    // 如果本地没有，再从用户列表中找自己
    const userInList = users.value.find((u) => u.socketId === currentUserId.value)
    if (userInList) return userInList

    return null
  })

  // ===== 连接服务器 =====
  const connect = (serverUrl: string = 'http://localhost:3001') => {
    if (socket.value?.connected) return

    console.log('正在连接协作服务器...')
    socket.value = io(serverUrl, {
      withCredentials: true,
      transports: ['websocket'],
    })

    socket.value.on('connect', () => {
      console.log('✅ 已连接到协作服务器')
      isConnected.value = true
      currentUserId.value = socket.value!.id || ''

      // 发送本地用户信息到服务器
      socket.value?.emit('register-user', {
        userName: localUser.value.userName,
        color: localUser.value.color,
      })

      // 加入默认房间
      joinRoom(roomId.value)
    })

    socket.value.on('disconnect', () => {
      console.log('❌ 与服务器断开连接')
      isConnected.value = false
    })

    // 接收房间用户列表
    socket.value.on('room-users', (roomUsers: RemoteUser[]) => {
      console.log('👥 房间用户列表:', roomUsers)
      users.value = roomUsers
    })

    // 新用户加入
    socket.value.on('user-joined', (user: RemoteUser) => {
      console.log('➕ 新用户加入:', user)
      users.value.push(user)
    })

    // 用户离开
    socket.value.on('user-left', (socketId: string) => {
      console.log('➖ 用户离开:', socketId)
      users.value = users.value.filter((u) => u.socketId !== socketId)
    })

    // 接收远程操作
    socket.value.on(
      'remote-operation',
      (data: { operation: WhiteboardOperation; userId: string }) => {
        console.log('📦 收到远程操作:', data.operation.type, '来自:', data.userId)
        applyRemoteOperation(data.operation)
      },
    )

    // 接收远程光标
    socket.value.on(
      'remote-cursor',
      (data: { userId: string; position: { x: number; y: number }; color: string }) => {
        const user = users.value.find((u) => u.socketId === data.userId)
        if (user) {
          user.cursor = data.position
        }
      },
    )
  }

  // ===== 加入房间 =====
  const joinRoom = (newRoomId: string) => {
    if (!socket.value) return
    roomId.value = newRoomId
    socket.value.emit('join-room', newRoomId)
  }

  // ===== 发送白板操作 =====
  const sendOperation = (operation: WhiteboardOperation) => {
    if (!socket.value || !isConnected.value) return

    console.log('📤 发送操作:', operation.type)
    socket.value.emit('whiteboard-operation', {
      roomId: roomId.value,
      operation,
    })
  }

  // ===== 批量发送更新操作（用于拖动多个元素）=====
  const sendBatchUpdate = (updates: Array<{ id: string; points: number[][] }>) => {
    if (!socket.value || !isConnected.value || updates.length === 0) return

    console.log('📤 发送批量更新:', updates.length, '个元素')
    sendOperation({
      type: 'batchUpdate',
      batchUpdates: updates,
    })
  }

  // ===== 发送光标位置 =====
  const sendCursor = (position: { x: number; y: number }) => {
    if (!socket.value || !isConnected.value) return

    socket.value.emit('cursor-move', {
      roomId: roomId.value,
      position,
    })
  }

  // ===== 应用远程操作 =====
  const applyRemoteOperation = (operation: WhiteboardOperation) => {
    console.log('🔄 应用远程操作:', operation.type)

    switch (operation.type) {
      case 'add':
        if (operation.element) {
          whiteboardStore.addElement(operation.element)
        }
        break
      case 'update':
        if (operation.id && operation.updates) {
          whiteboardStore.updateElement(operation.id, operation.updates)
        }
        break
      case 'delete':
        if (operation.id) {
          whiteboardStore.deleteElement(operation.id)
        }
        break
      case 'batchDelete':
        if (operation.ids) {
          whiteboardStore.batchDeleteElements(operation.ids)
        }
        break
      case 'batchUpdate':
        if (operation.batchUpdates) {
          operation.batchUpdates.forEach((update) => {
            whiteboardStore.updateElement(update.id, { points: update.points })
          })
        }
        break
      case 'undo':
        whiteboardStore.undo()
        break
      case 'redo':
        whiteboardStore.redo()
        break
      default:
        console.warn('未知操作类型:', operation.type)
    }

    // 触发重绘回调
    if (onRemoteOperationCallback.value) {
      onRemoteOperationCallback.value()
    }
  }

  // ===== 设置远程操作回调 =====
  const setOnRemoteOperation = (callback: () => void) => {
    onRemoteOperationCallback.value = callback
  }

  // ===== 断开连接 =====
  const disconnect = () => {
    socket.value?.disconnect()
    socket.value = null
    isConnected.value = false
    users.value = []
    onRemoteOperationCallback.value = null
  }

  // ===== 更新用户名 =====
  const updateUserName = (newName: string) => {
    localUser.value.userName = newName
    localStorage.setItem('userName', newName)
    if (socket.value && isConnected.value) {
      socket.value.emit('update-user-name', newName)
    }
  }

  return {
    isConnected,
    roomId,
    users,
    currentUserId,
    currentUser,
    connect,
    joinRoom,
    sendOperation,
    sendBatchUpdate,
    sendCursor,
    disconnect,
    setOnRemoteOperation,
    updateUserName,
    localUser,
  }
})
