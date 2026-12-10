
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
      validate: {
        validator: value =>
          typeof value === "string" &&
          (
            /^bcrypt-sha256:\$2[aby]\$\d\d\$/.test(value) ||
            /^\$2[aby]\$\d\d\$/.test(value) ||
            /^scrypt\$/.test(value)
          ),
        message: "Password must be stored as a supported password hash."
      }
    },

    role: {
      type: String,
      enum: [
        "admin",
        "analyst",
        "forest_officer",
        "viewer",
        "super_admin",
        "field_staff",
        "public_user"
      ],
      required: true
    },

    isActive: {
      type: Boolean,
      default: true,
      required: true
    },

    authVersion: {
      type: Number,
      default: 0,
      required: true,
      select: false
    },

    isBootstrapAdmin: {
      type: Boolean,
      default: false,
      select: false
    }
  },
  {
    collection: "users",
    timestamps: true
  }
);

// Only one bootstrap administrator can exist.
userSchema.index(
  { isBootstrapAdmin: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isBootstrapAdmin: true
    }
  }
);

// Role-based user filtering.
userSchema.index({ role: 1, isActive: 1 });

module.exports =
  mongoose.models.User ||
  mongoose.model("User", userSchema);
