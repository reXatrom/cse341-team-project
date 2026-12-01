
import bcrypt from 'bcryptjs';
import User from './schemas/users.js';
import { getRoleByName } from './roles.js';

// Create a user with a securely hashed password.
export async function createUser(userData) {
  const passwordHash = await bcrypt.hash(userData.password, 12);

  const user = await User.create({
    displayName: userData.displayName,
    username: userData.username,
    email: userData.email,
    passwordHash,
    role: userData.role
  });

  // Never expose the password hash.
  const safeUser = user.toObject();
  delete safeUser.passwordHash;

  return safeUser;
}

// Find a user by username or email for login.
export async function getUserForLogin(identifier) {
  return User.findOne({
    $or: [
      { username: identifier.toLowerCase() },
      { email: identifier.toLowerCase() }
    ]
  })
    .select('+passwordHash')
    .populate('role', 'name')
    .lean();
}

// Find a user by their database ID.
export async function getUserById(id) {
  return User.findById(id)
    .populate('role', 'name')
    .lean();
}

// Verify a submitted password against its stored hash.
export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

// Get all users without exposing their password hashes.
export async function getAllUsers() {
  return User.find({})
    .select('-passwordHash')
    .populate('role', 'name')
    .lean();
}

// Escape special regular-expression characters in search input.
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Get a paginated list of users with optional role filtering
 * and keyword searching.
 */
export async function getPaginatedUsers({
  page,
  limit,
  sort = 'username',
  order = 'asc',
  role = null,
  q = null
}) {
  const sortDirection = order === 'desc' ? -1 : 1;

  const sortOptions = {
    [sort]: sortDirection
  };

  const skip = (page - 1) * limit;
  const filter = {};

  // Filter by role name.
  if (role) {
    const roleRecord = await getRoleByName(role);

    // Return an empty page if the role does not exist.
    if (!roleRecord) {
      return {
        data: [],
        meta: {
          page,
          limit,
          totalItems: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: page > 1
        }
      };
    }

    filter.role = roleRecord._id;
  }

  // Search display name, username, and email.
  if (q) {
    const searchPattern = new RegExp(escapeRegex(q), 'i');

    filter.$or = [
      { displayName: searchPattern },
      { username: searchPattern },
      { email: searchPattern }
    ];
  }

  const [users, totalItems] = await Promise.all([
    User.find(filter)
      .select('-passwordHash')
      .populate('role', 'name')
      .sort({ ...sortOptions, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    User.countDocuments(filter)
  ]);

  const totalPages = Math.ceil(totalItems / limit);

  return {
    data: users,
    meta: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1
    }
  };
}

// Update a user's information.
export async function updateUser(id, userData) {
  const updateData = {};

  if (userData.displayName !== undefined) {
    updateData.displayName = userData.displayName;
  }

  if (userData.username !== undefined) {
    updateData.username = userData.username;
  }

  if (userData.email !== undefined) {
    updateData.email = userData.email;
  }

  // Validate and hash a new password before saving it.
  if (userData.password !== undefined && userData.password !== '') {
    if (
      typeof userData.password !== 'string' ||
      userData.password.length < 8
    ) {
      throw new Error('Password must be at least 8 characters long.');
    }

    updateData.passwordHash = await bcrypt.hash(userData.password, 12);
  }

  const user = await User.findByIdAndUpdate(
    id,
    { $set: updateData },
    { returnDocument: 'after', runValidators: true }
  )
    .select('-passwordHash')
    .populate('role', 'name')
    .lean();

  return user;
}

// Delete a user by their database ID.
export async function deleteUser(id) {
  return User.findByIdAndDelete(id)
    .select('-passwordHash')
    .populate('role', 'name')
    .lean();
}
