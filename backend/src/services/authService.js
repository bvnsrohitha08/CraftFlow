import User from '../models/User.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { generateToken } from '../utils/jwt.js';

/**
 * Register a new OWNER user.
 * @param {Object} userData - { name, email, password }
 * @returns {Promise<Object>} { user, token }
 */
export const registerUser = async ({ name, email, password }) => {
  // Input validation
  if (!name || typeof name !== 'string' || !name.trim()) {
    const error = new Error('Name is required');
    error.statusCode = 400;
    throw error;
  }

  if (!email || typeof email !== 'string' || !email.trim()) {
    const error = new Error('Email is required');
    error.statusCode = 400;
    throw error;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email.trim())) {
    const error = new Error('Please provide a valid email address');
    error.statusCode = 400;
    throw error;
  }

  if (!password || typeof password !== 'string' || password.length < 6) {
    const error = new Error('Password must be at least 6 characters long');
    error.statusCode = 400;
    throw error;
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Check if user already exists
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    const error = new Error('An account with this email already exists');
    error.statusCode = 409;
    throw error;
  }

  // Hash password
  const hashedPassword = await hashPassword(password);

  // Create OWNER user (public registration always creates an artisan OWNER account)
  const newUser = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    password: hashedPassword,
    role: 'OWNER',
    isActive: true,
  });

  // Generate token
  const token = generateToken({ id: newUser._id, role: newUser.role });

  const userJson = newUser.toJSON();

  return {
    user: userJson,
    token,
  };
};

/**
 * Authenticate an OWNER user by email and password.
 * @param {Object} credentials - { email, password }
 * @returns {Promise<Object>} { user, token }
 */
export const loginUser = async ({ email, password }) => {
  if (
    !email ||
    !password ||
    typeof email !== 'string' ||
    typeof password !== 'string'
  ) {
    const error = new Error('Please provide both valid email and password strings');
    error.statusCode = 400;
    throw error;
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Find user by email and explicitly include password field
  const user = await User.findOne({ email: normalizedEmail }).select('+password');

  // Generic authentication error message to prevent user enumeration
  const authError = new Error('Invalid credentials');
  authError.statusCode = 401;

  if (!user) {
    throw authError;
  }

  // Only OWNER accounts are permitted to log in; legacy non-owner accounts are rejected without deletion
  if (user.role !== 'OWNER') {
    throw authError;
  }

  if (!user.isActive) {
    const inactiveError = new Error('Account is inactive. Please contact support.');
    inactiveError.statusCode = 401;
    throw inactiveError;
  }

  // Compare passwords
  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) {
    throw authError;
  }

  // Generate token
  const token = generateToken({ id: user._id, role: user.role });

  const userJson = user.toJSON();

  return {
    user: userJson,
    token,
  };
};

/**
 * Fetch safe user profile by ID.
 * @param {string} userId - User ID
 * @returns {Promise<Object>} Safe user object
 */
export const getUserById = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }

  if (user.role !== 'OWNER') {
    const error = new Error('Access restricted to artisan owner accounts');
    error.statusCode = 401;
    throw error;
  }

  if (!user.isActive) {
    const error = new Error('User account is inactive');
    error.statusCode = 401;
    throw error;
  }

  return user.toJSON();
};

/**
 * Update permitted personal account fields (full name only) for the authenticated OWNER.
 * Email, role, password, and active status are strictly immutable via this endpoint.
 * @param {string} userId - Authenticated OWNER ID
 * @param {Object} payload - { name }
 * @returns {Promise<Object>} Updated safe user JSON
 */
export const updateUserProfile = async (userId, { name } = {}) => {
  if (!name || typeof name !== 'string' || !name.trim()) {
    const error = new Error('Full name is required');
    error.statusCode = 400;
    throw error;
  }

  const trimmedName = name.trim();
  if (trimmedName.length > 100) {
    const error = new Error('Full name must be 100 characters or fewer');
    error.statusCode = 400;
    throw error;
  }

  const user = await User.findById(userId);
  if (!user) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }
  if (user.role !== 'OWNER' || !user.isActive) {
    const error = new Error('Access restricted to active artisan owner accounts');
    error.statusCode = 401;
    throw error;
  }

  user.name = trimmedName;
  await user.save();

  return user.toJSON();
};
