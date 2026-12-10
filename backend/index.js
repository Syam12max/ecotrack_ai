require('dotenv').config();

const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const connectDatabase = require('./config/db');
const authRoutes = require('./routes/auth');
const forestRoutes = require('./routes/forests');
const wildlifeRoutes = require('./routes/wildlife');
const inspectionRoutes = require('./routes/inspections');
const gisRoutes = require('./routes/gis');
const dashboardRoutes = require('./routes/dashboard');

const app = express();
const port = process.env.PORT || 5000;

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  console.error('JWT_SECRET must contain at least 32 characters in production');
  process.exit(1);
}

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error('Origin is not allowed by CORS');
    error.status = 403;
    callback(error);
  },
  credentials: true,
}));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/forests', forestRoutes);
app.use('/api/wildlife', wildlifeRoutes);
app.use('/api/inspections', inspectionRoutes);
app.use('/api/gis', gisRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
app.use((error, req, res, next) => {
  const status = error.statusCode
    || error.status
    || (error.name === 'ValidationError' || error.name === 'CastError' ? 400 : 0)
    || (error.code === 11000 ? 409 : 0)
    || (error.name === 'MulterError' && error.code === 'LIMIT_FILE_SIZE' ? 413 : 0)
    || 500;
  const message = status === 400 && error.name === 'ValidationError'
    ? 'Request validation failed'
    : status === 500
      ? 'Internal server error'
      : error.message;
  console.error('API request failed:', error.name || 'Error', error.code || '');
  res.status(status).json({ message });
});

connectDatabase()
  .then(() => app.listen(port, () => console.log(`API server running on port ${port}`)))
  .catch((error) => {
    console.error('Database connection failed:', error.name || 'Error');
    process.exit(1);
  });
