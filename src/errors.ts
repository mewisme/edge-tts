export class EdgeTTSException extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EdgeTTSException";
    Object.setPrototypeOf(this, EdgeTTSException.prototype);
  }
}

export class UnknownResponse extends EdgeTTSException {
  constructor(message: string) {
    super(message);
    this.name = "UnknownResponse";
    Object.setPrototypeOf(this, UnknownResponse.prototype);
  }
}

export class UnexpectedResponse extends EdgeTTSException {
  constructor(message: string) {
    super(message);
    this.name = "UnexpectedResponse";
    Object.setPrototypeOf(this, UnexpectedResponse.prototype);
  }
}

export class NoAudioReceived extends EdgeTTSException {
  constructor(message: string) {
    super(message);
    this.name = "NoAudioReceived";
    Object.setPrototypeOf(this, NoAudioReceived.prototype);
  }
}

export class WebSocketError extends EdgeTTSException {
  constructor(message: string) {
    super(message);
    this.name = "WebSocketError";
    Object.setPrototypeOf(this, WebSocketError.prototype);
  }
}

export class SkewAdjustmentError extends EdgeTTSException {
  constructor(message: string) {
    super(message);
    this.name = "SkewAdjustmentError";
    Object.setPrototypeOf(this, SkewAdjustmentError.prototype);
  }
}
