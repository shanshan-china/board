// server.js - 完整修复版（支持客户端自定义用户名）
import { Server } from 'socket.io'
import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// 获取 __dirname 的替代方法
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// 创建 HTTP 服务器
const server = http.createServer((req, res) => {
  // 返回一个简单的状态页面
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>白板协作服务器</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 40px; background: #f5f5f5; }
        .container { max-width: 600px; margin: 0 auto; background: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        h1 { color: #2196f3; }
        .status { color: #4caf50; font-weight: bold; }
        .info { background: #e3f2fd; padding: 15px; border-radius: 5px; margin-top: 20px; }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>🎨 AI 白板协作服务器</h1>
        <p class="status">✅ 服务器运行正常</p>
        <div class="info">
          <p><strong>WebSocket 端口:</strong> 3001</p>
          <p><strong>WebSocket 服务:</strong> ws://localhost:3001</p>
          <p><strong>HTTP 服务:</strong> http://localhost:3001</p>
          <p><strong>状态:</strong> 正在运行中...</p>
        </div>
        <p>这是白板协作服务器的状态页面。WebSocket 服务正在后台运行，等待客户端连接。</p>
      </div>
    </body>
    </html>
  `)
})

// 创建 Socket.IO 服务器
const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173', // Vue 开发服务器地址
    methods: ['GET', 'POST'],
    credentials: true,
  },
})

// 存储房间和用户信息
const rooms = new Map() // roomId -> Set of socket ids
const userInfo = new Map() // socketId -> { userId, userName, color }

// 生成唯一用户名（使用 socketId 作为随机种子，确保每个用户不同）
const getRandomName = (socketId) => {
  const names = ['小画家', '设计师', '创意者', '艺术家', '梦想家', '思考者']

  // 使用 socketId 生成一个哈希值作为种子
  let hash = 0
  for (let i = 0; i < socketId.length; i++) {
    hash = (hash << 5) - hash + socketId.charCodeAt(i)
    hash |= 0 // 转换为32位整数
  }

  // 使用哈希值的不同部分生成不同的随机数
  const nameIndex = Math.abs(hash) % names.length
  const numIndex = Math.abs(hash >> 4) % 100 // 右移4位

  const adj = names[nameIndex]
  const num = numIndex.toString().padStart(2, '0')
  const suffix = socketId.slice(-4)

  return `${adj}${num}-${suffix}`
}

// 生成随机颜色（基于 socketId）
const getRandomColor = (socketId) => {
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
  for (let i = 0; i < socketId.length; i++) {
    hash = (hash << 5) - hash + socketId.charCodeAt(i)
    hash |= 0
  }

  const colorIndex = Math.abs(hash) % colors.length
  return colors[colorIndex]
}

io.on('connection', (socket) => {
  console.log('✅ 用户连接:', socket.id)

  // 先设置一个临时用户信息（防止后续操作出错）
  let userRegistered = false

  // ===== 重点修复：接收客户端注册信息 =====
  socket.on('register-user', (userData) => {
    console.log('📝 收到用户注册:', socket.id, userData)

    // 使用客户端发送的用户信息覆盖默认生成
    userInfo.set(socket.id, {
      userId: socket.id,
      userName: userData.userName,
      color: userData.color,
    })

    userRegistered = true
    console.log(`✅ 用户 ${socket.id} 注册为: ${userData.userName}, 颜色: ${userData.color}`)

    // 发送注册确认（可选）
    socket.emit('register-confirm', {
      success: true,
      userName: userData.userName,
      color: userData.color,
    })
  })

  // 加入房间
  socket.on('join-room', (roomId) => {
    console.log(`📦 用户 ${socket.id} 加入房间: ${roomId}`)

    // 如果用户还没注册，使用默认生成（兜底策略）
    if (!userInfo.has(socket.id)) {
      console.log(`⚠️ 用户 ${socket.id} 未注册，使用默认名称`)
      userInfo.set(socket.id, {
        userId: socket.id,
        userName: getRandomName(socket.id),
        color: getRandomColor(socket.id),
      })
    }

    // 离开之前的房间
    const previousRooms = Array.from(socket.rooms).filter((r) => r !== socket.id)
    previousRooms.forEach((room) => {
      socket.leave(room)
      if (rooms.has(room)) {
        rooms.get(room).delete(socket.id)
        // 如果房间空了，删除房间记录
        if (rooms.get(room).size === 0) {
          rooms.delete(room)
        }
      }
    })

    // 加入新房间
    socket.join(roomId)
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set())
    }
    rooms.get(roomId).add(socket.id)

    // 获取房间内现有用户（排除自己，避免重复）
    const roomUsers = Array.from(rooms.get(roomId))
      .filter((id) => id !== socket.id) // 排除自己
      .map((id) => ({
        socketId: id,
        ...userInfo.get(id),
      }))

    console.log(
      `📋 发送房间用户列表给 ${socket.id}:`,
      roomUsers.map((u) => u.userName),
    )

    // 只告诉新用户当前房间有哪些人（不包括自己）
    socket.emit('room-users', roomUsers)

    // 广播新用户加入给房间内其他用户
    socket.to(roomId).emit('user-joined', {
      socketId: socket.id,
      ...userInfo.get(socket.id),
    })

    // 可选：确认加入成功
    socket.emit('join-success', { roomId })
  })

  // 处理白板操作
  socket.on('whiteboard-operation', (data) => {
    const { roomId, operation } = data
    console.log('🖌️ 收到操作:', operation.type, '来自:', socket.id)

    // 广播给房间内其他用户
    socket.to(roomId).emit('remote-operation', {
      operation,
      userId: socket.id,
    })
  })

  // 处理光标移动
  socket.on('cursor-move', (data) => {
    const { roomId, position } = data

    socket.to(roomId).emit('remote-cursor', {
      userId: socket.id,
      position,
      color: userInfo.get(socket.id)?.color,
    })
  })

  // 处理断开连接
  socket.on('disconnect', () => {
    console.log('❌ 用户断开:', socket.id)

    // 从所有房间移除
    rooms.forEach((users, roomId) => {
      if (users.has(socket.id)) {
        users.delete(socket.id)
        io.to(roomId).emit('user-left', socket.id)

        // 如果房间空了，删除房间记录
        if (users.size === 0) {
          rooms.delete(roomId)
        }
      }
    })

    userInfo.delete(socket.id)
  })
})

const PORT = 3001
server.listen(PORT, () => {
  console.log(`\n🚀 WebSocket 服务器启动成功！`)
  console.log(`📡 地址: http://localhost:${PORT}`)
  console.log(`🔗 WebSocket: ws://localhost:${PORT}`)
  console.log(`🎯 等待 Vue 客户端连接...\n`)
})
