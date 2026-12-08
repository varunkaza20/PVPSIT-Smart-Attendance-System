import axios from 'axios';
import { io, Socket } from 'socket.io-client';

/** Live updates connection, signed in with the same token as the rest of the app. */
export const connectLive = (): Socket => {
  const socket = io({ auth: (send) => send({ token: localStorage.getItem('token') }) });
  socket.on('disconnect', (reason) => {
    // The server closes connections when an account changes. Check who we are now:
    // a removed account is signed out by the request, anyone else reconnects.
    if (reason === 'io server disconnect') {
      axios.get('/api/auth/me').then(() => socket.connect()).catch(() => undefined);
    }
  });
  return socket;
};
