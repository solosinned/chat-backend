import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET","POST"] },
  transports: ['websocket', 'polling']
});

const messages = { general: [], random: [], tech: [] };
const onlineUsers = { general: new Map(), random: new Map(), tech: new Map() };
const userChannels = new Map();

io.on('connection', (socket) => {
  socket.on('user-join', ({ username, channel }) => {
    socket.data.username = username;
    socket.data.channel = channel;
    userChannels.set(socket.id, channel);
    socket.join(channel);
    onlineUsers[channel].set(socket.id, { username, socketId: socket.id });
    socket.emit('load-messages', messages[channel]);
    io.to(channel).emit('update-users', Array.from(onlineUsers[channel].values()));
    io.to(channel).emit('new-message', { id: Date.now(), text: `${username} joined`, user: 'System', timestamp: new Date().toISOString(), system: true });
  });

  socket.on('send-message', ({ text, channel }) => {
    const username = socket.data.username;
    if (!username || !text.trim()) return;
    const msg = { id: Date.now(), text: text.trim(), user: username, timestamp: new Date().toISOString(), system: false };
    messages[channel].push(msg);
    io.to(channel).emit('new-message', msg);
  });

  socket.on('typing', ({ channel, isTyping }) => {
    const username = socket.data.username;
    if (username) socket.to(channel).emit('user-typing', { username, isTyping });
  });

  socket.on('switch-channel', ({ newChannel }) => {
    const oldChannel = userChannels.get(socket.id);
    const username = socket.data.username;
    if (oldChannel === newChannel) return;
    socket.leave(oldChannel);
    onlineUsers[oldChannel].delete(socket.id);
    io.to(oldChannel).emit('update-users', Array.from(onlineUsers[oldChannel].values()));
    io.to(oldChannel).emit('new-message', { id: Date.now(), text: `${username} left`, user: 'System', timestamp: new Date().toISOString(), system: true });
    socket.join(newChannel);
    userChannels.set(socket.id, newChannel);
    socket.data.channel = newChannel;
    onlineUsers[newChannel].set(socket.id, { username, socketId: socket.id });
    io.to(newChannel).emit('update-users', Array.from(onlineUsers[newChannel].values()));
    io.to(newChannel).emit('new-message', { id: Date.now(), text: `${username} joined`, user: 'System', timestamp: new Date().toISOString(), system: true });
    socket.emit('load-messages', messages[newChannel]);
  });

  socket.on('disconnect', () => {
    const channel = userChannels.get(socket.id);
    const username = socket.data.username;
    if (channel && username) {
      onlineUsers[channel].delete(socket.id);
      io.to(channel).emit('update-users', Array.from(onlineUsers[channel].values()));
    }
    userChannels.delete(socket.id);
  });
});

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => console.log(`Server on port ${PORT}`));
