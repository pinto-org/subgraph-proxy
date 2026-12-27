const EndpointError = require('./endpoint-error');

class EndpointTimeoutError extends EndpointError {
  constructor(message = 'The subgraph did not respond in time. Please try again later.', statusCode = 504) {
    super(message, statusCode);
  }
}

module.exports = EndpointTimeoutError;
