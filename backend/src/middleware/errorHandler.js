
function errorHandler(error, req, res, next) {
  console.error(error);

  if (res.headersSent) return next(error);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : error.name === "ValidationError" || error.name === "CastError"
      ? 400
      : 500;

  res.status(status).json({
    success: false,
    message: status === 500
      ? "An unexpected server error occurred."
      : error.message || "The request could not be completed."
  });
}

module.exports = errorHandler;
