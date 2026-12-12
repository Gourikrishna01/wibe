import type { ErrorRequestHandler } from 'express'
import { handleRouteError } from '../utils/httpError'

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: unknown }).status === 400
  ) {
    res.status(400).json({
      status: 'error',
      message: 'Invalid JSON request body',
    })
    return
  }

  handleRouteError(err, res, 'express:error')
}
