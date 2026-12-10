require('dotenv').config();
const connectDatabase = require('../config/db');
const User = require('../models/User');

const run = async () => {
  await connectDatabase();
  if (await User.countDocuments()) {
    console.log('An admin cannot be seeded because users already exist.');
    process.exit(0);
  }

  const { ADMIN_NAME: name, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (!name || !email || !password || password.length < 12) {
    throw new Error('Set strong ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD environment values');
  }
  await User.create({ name, email, password, role: 'Admin', isActive: true });
  console.log(`Seeded admin ${email}`);
  process.exit(0);
};

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
