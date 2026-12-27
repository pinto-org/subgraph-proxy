const EndpointError = require('./endpoint-error');

class EndpointConnectionError extends EndpointError {
  constructor(message = 'The subgraph could not be reached. Please try again later.', statusCode = 502) {
    super(message, statusCode);
  }
}

module.exports = EndpointConnectionError;
