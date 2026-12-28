import jwt from 'jsonwebtoken';

/**
 * Generates a signed JWT token containing user id and role.
 * @param {Object} payload - Object containing id and role
 * @param {string} payload.id - User ID
 * @param {string} payload.role - User role
 * @returns {string} Signed JWT token
 */
export const generateToken = ({ id, role }) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not defined in environment variables');
  }

  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';

  return jwt.sign({ id, role }, secret, { expiresIn });
};

/**
 * Verifies a JWT token.
 * @param {string} token - JWT token string
 * @returns {Object} Decoded payload if valid
 */
export const verifyToken = (token) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not defined in environment variables');
  }

  return jwt.verify(token, secret);
};
