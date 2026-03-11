const config = require('./config');

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }
  const token = header.slice(7);
  if (token !== config.authToken) {
    return res.status(403).json({ error: 'Invalid token' });
  }
  next();
}

function socketAuth(socket, next) {
  const token = socket.handshake.auth.token;
  if (token === config.authToken) {
    return next();
  }
  next(new Error('Authentication failed'));
}

module.exports = { authMiddleware, socketAuth };
