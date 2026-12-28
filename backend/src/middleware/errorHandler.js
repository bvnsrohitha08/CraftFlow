// Middleware for handling non-existent (404) routes
export const notFoundHandler = (req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Route not found - ${req.originalUrl}`,
  });
};

// Centralized error handling middleware supporting HTTP body, Mongoose, and production redaction
export const errorHandler = (err, req, res, next) => {
  const isDev = process.env.NODE_ENV === 'development';

  if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
    return res.status(413).json({
      success: false,
      message: 'Request payload exceeds allowed size limit',
    });
  }

  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        success: false,
        message: 'Uploaded reference image exceeds the maximum file size limit of 5 MB',
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message || 'Invalid file upload request',
    });
  }

  if (err instanceof SyntaxError && (err.status === 400 || 'body' in err)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON request payload',
    });
  }

  let statusCode =
    err.statusCode || err.status || (res.statusCode >= 400 ? res.statusCode : 500);
  let message = err.message || 'Internal Server Error';

  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'resource'} identifier`;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    const firstMsg = Object.values(err.errors || {})[0]?.message;
    message = firstMsg || 'Validation failed';
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'Duplicate resource conflict';
  }

  if (statusCode >= 500 && !isDev) {
    message = 'Internal Server Error';
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(isDev && { stack: err.stack }),
  });
};
